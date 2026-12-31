using FriendsQuiz;
using Azure.Data.Tables;
using Azure.Identity;
using Azure.Storage.Blobs;

const int Ok = 0, Failed = 1, Usage = 2;
const string Help = """
    Gebruik: dotnet run --project tools/restore-tables -- [opties]

    Herstelt de tabellen uit een Roundmates-back-up (zie docs/ops/restore.md). Er wordt niets getoond van de inhoud van rijen, alleen aantallen.

      --source <bron>      Map met een uitgepakte back-up, de blob-URL van het opslagaccount (https://<account>.blob.core.windows.net)
                           of een connection string. Verplicht.
      --container <naam>   Blob-container bij een URL of connection string. Standaard: backups.
      --manifest <naam>    Pad van het manifest in de bron (jjjj/MM/dd/manifest-<run>.json) of "latest". Standaard: latest.
      --target <doel>      Table-endpoint (https://<account>.table.core.windows.net) of connection string.
                           Standaard: UseDevelopmentStorage=true (Azurite).
      --table <naam>       Herstel alleen deze tabel. Mag vaker voorkomen.
      --dry-run            Controleer de back-up en de doeltabellen, schrijf niets.
      --force              Herstel ook in een tabel die al rijen heeft (rijen met dezelfde sleutel worden vervangen).
      --yes                Bevestigt het schrijven naar een https-doel.
      --list               Toon de manifesten in de bron en stop.

    Afsluitcode: 0 gelukt, 1 mislukt, 2 verkeerd gebruik. Een https-bron of -doel gebruikt de aangemelde Azure-identiteit (az login).
    """;

string? source = null, manifest = "latest", target = "UseDevelopmentStorage=true", container = "backups";
var tables = new List<string>();
bool dryRun = false, force = false, yes = false, list = false;

try
{
    for (var i = 0; i < args.Length; i++)
    {
        string Next() => ++i < args.Length ? args[i] : throw new ArgumentException($"{args[i - 1]} heeft een waarde nodig.");
        switch (args[i])
        {
            case "--source": source = Next(); break;
            case "--container": container = Next(); break;
            case "--manifest": manifest = Next(); break;
            case "--target": target = Next(); break;
            case "--table": tables.Add(Next()); break;
            case "--dry-run": dryRun = true; break;
            case "--force": force = true; break;
            case "--yes": yes = true; break;
            case "--list": list = true; break;
            case "-h" or "--help": Console.WriteLine(Help); return Ok;
            default: throw new ArgumentException($"Onbekende optie {args[i]}.");
        }
    }
    if (string.IsNullOrWhiteSpace(source)) throw new ArgumentException("--source is verplicht.");
    if (tables.Any(table => !BackupNames.IsAppTable(table))) throw new ArgumentException("--table moet een tabel van de app zijn (begint met FriendsQuiz).");
    if (!list && !dryRun && IsRemote(target) && !yes) throw new ArgumentException("Schrijven naar een https-doel vraagt om --yes. Controleer eerst met --dry-run.");
}
catch (ArgumentException error)
{
    Console.Error.WriteLine(error.Message);
    Console.Error.WriteLine("Zie --help.");
    return Usage;
}

using var cancel = new CancellationTokenSource();
Console.CancelKeyPress += (_, e) =>
{
    e.Cancel = true;
    cancel.Cancel();
};

try
{
    var blobs = OpenSource(source!, container);
    if (list)
    {
        foreach (var (name, blob) in BackupCatalog.Manifests(await blobs.List(cancel.Token)))
        {
            try
            {
                var read = await BackupCatalog.Read(blobs, blob.Name, cancel.Token);
                Console.WriteLine($"{blob.Name}  {read.StartedUtc:u}  {read.Tables.Length} tabellen  {read.TotalRows} rijen");
            }
            catch (Exception error) when (error is InvalidDataException or FileNotFoundException or System.Text.Json.JsonException)
            {
                Console.WriteLine($"{blob.Name}  ongeldig manifest");
            }
        }
        return Ok;
    }

    var tableClient = new AzureBackupTables(OpenTarget(target));
    Console.WriteLine($"Doel: {Describe(target)}{(dryRun ? " (dry-run)" : "")}");
    var report = await BackupRestore.Run(blobs, tableClient, new(manifest, tables, dryRun, force), Console.WriteLine, cancel.Token);
    Console.WriteLine(report.DryRun
        ? $"Dry-run klaar: {report.Tables.Sum(table => table.Rows)} rijen in {report.Tables.Count} tabellen zouden worden hersteld."
        : $"Klaar: {report.Tables.Sum(table => table.Written)} rijen in {report.Tables.Count} tabellen hersteld uit {report.Manifest}.");
    return Ok;
}
catch (BackupRestoreException error)
{
    Console.Error.WriteLine(error.Message);
    return Failed;
}
catch (OperationCanceledException)
{
    Console.Error.WriteLine("Afgebroken.");
    return Failed;
}
catch (Exception error) when (error is Azure.RequestFailedException or AuthenticationFailedException or CredentialUnavailableException or IOException or ArgumentException or UriFormatException or FormatException)
{
    // Azure and IO messages describe the failed request, never a row, but the type is enough to act on.
    Console.Error.WriteLine($"Mislukt: {error.GetType().Name}.");
    return Failed;
}

static bool IsRemote(string value) => value.StartsWith("https://", StringComparison.OrdinalIgnoreCase);

static string Describe(string value) =>
    IsRemote(value) && Uri.TryCreate(value, UriKind.Absolute, out var uri) ? uri.Host : value.Contains("UseDevelopmentStorage", StringComparison.OrdinalIgnoreCase) ? "Azurite (lokaal)" : "connection string";

static TableServiceClient OpenTarget(string value) =>
    IsRemote(value) ? new(new Uri(value), new DefaultAzureCredential()) : new(value);

static IBackupBlobs OpenSource(string value, string container)
{
    if (Directory.Exists(value)) return new DirectoryBackupBlobs(Path.GetFullPath(value));
    if (IsRemote(value)) return new AzureBackupBlobs(new BlobContainerClient(new Uri(new Uri(value.TrimEnd('/') + "/"), container), new DefaultAzureCredential()));
    if (value.Contains('=')) return new AzureBackupBlobs(new BlobContainerClient(value, container));
    throw new ArgumentException("De bron is geen map, https-URL of connection string.");
}

// A folder with the files of a backup, for a copy that was downloaded or exported from the container. Read only.
internal sealed class DirectoryBackupBlobs(string root) : IBackupBlobs
{
    public Task<IReadOnlyList<BackupBlob>> List(CancellationToken ct)
    {
        var blobs = Directory.EnumerateFiles(root, "*", SearchOption.AllDirectories)
            .Select(path => new FileInfo(path))
            .Select(file => new BackupBlob(Path.GetRelativePath(root, file.FullName).Replace('\\', '/'), file.Length, file.LastWriteTimeUtc))
            .ToList();
        return Task.FromResult<IReadOnlyList<BackupBlob>>(blobs);
    }

    public Task<Stream> OpenRead(string name, CancellationToken ct)
    {
        if (BackupNames.Parse(name) is null) throw new FileNotFoundException("Not a backup file.");
        var path = Path.GetFullPath(Path.Combine(root, name));
        if (!path.StartsWith(root, StringComparison.OrdinalIgnoreCase) || !File.Exists(path)) throw new FileNotFoundException("The backup file does not exist.");
        return Task.FromResult<Stream>(new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.Read, 81_920, useAsync: true));
    }

    public Task<Stream> OpenWrite(string name, CancellationToken ct) => throw new NotSupportedException();

    public Task Delete(string name, CancellationToken ct) => throw new NotSupportedException();

    public Task<IBackupLease?> TryLease(string name, TimeSpan duration, CancellationToken ct) => throw new NotSupportedException();
}

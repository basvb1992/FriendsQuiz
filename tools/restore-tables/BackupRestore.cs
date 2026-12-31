using System.IO.Compression;
using System.Runtime.CompilerServices;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Azure.Data.Tables;

namespace FriendsQuiz;

internal sealed class BackupRestoreException(string message) : Exception(message);

internal sealed record RestoreOptions(string Manifest, IReadOnlyCollection<string> Tables, bool DryRun, bool Force);

internal sealed record RestoreTable(string Table, long Rows, long Written);

internal sealed record RestoreReport(string Manifest, bool DryRun, IReadOnlyList<RestoreTable> Tables);

// Puts the tables of one backup run back. Everything is checked before the first row is written: the manifest, the SHA-256 and the
// length of every file, that every line reads, and that the row count is the one in the manifest. A table that already has rows is not
// touched unless Force is set, and then the rows of the backup replace the rows with the same keys. Only counts are ever reported.
// The service sets Timestamp and ETag itself, so the restored rows keep their data but get new values for those two.
internal static class BackupRestore
{
    public const int BatchRows = 100;
    public const int BatchBytes = 1_500_000;

    public static async Task<RestoreReport> Run(IBackupBlobs blobs, IBackupTables target, RestoreOptions options, Action<string> say, CancellationToken ct)
    {
        var name = await Resolve(blobs, options.Manifest, ct);
        var manifest = await Read(blobs, name, ct);
        var files = Select(manifest, options.Tables);
        say($"Manifest {name}: {files.Count} van {manifest.Tables.Length} tabellen.");

        foreach (var file in files) await Verify(blobs, file, ct);
        say("Controle gelukt: van alle bestanden kloppen SHA-256, grootte en aantal rijen.");

        var occupied = new HashSet<string>(StringComparer.Ordinal);
        foreach (var file in files)
        {
            if (!await target.HasRows(file.Table, ct)) continue;
            if (!options.Force) throw new BackupRestoreException($"Tabel {file.Table} bevat al rijen. Herstel naar een lege tabel of gebruik --force.");
            occupied.Add(file.Table);
        }
        if (options.DryRun) return new(name, true, [.. files.Select(file => new RestoreTable(file.Table, file.Rows, 0))]);

        var report = new List<RestoreTable>();
        foreach (var file in files)
        {
            await target.Create(file.Table, ct);
            var written = await Import(blobs, target, file, ct);
            if (!occupied.Contains(file.Table) && await target.Count(file.Table, ct) != file.Rows)
                throw new BackupRestoreException($"Tabel {file.Table} heeft na het herstel een ander aantal rijen dan het manifest.");
            report.Add(new(file.Table, file.Rows, written));
            say($"{file.Table}: {written} rijen hersteld.");
        }
        return new(name, false, report);
    }

    private static async Task<string> Resolve(IBackupBlobs blobs, string manifest, CancellationToken ct)
    {
        if (!string.Equals(manifest, "latest", StringComparison.OrdinalIgnoreCase)) return manifest;
        var newest = BackupCatalog.Manifests(await blobs.List(ct));
        return newest.Count > 0 ? newest[0].Blob.Name : throw new BackupRestoreException("Er is geen manifest gevonden in de bron.");
    }

    private static async Task<BackupManifest> Read(IBackupBlobs blobs, string name, CancellationToken ct)
    {
        try
        {
            return await BackupCatalog.Read(blobs, name, ct);
        }
        catch (Exception error) when (error is FileNotFoundException or InvalidDataException or JsonException)
        {
            throw new BackupRestoreException("Het manifest ontbreekt of is ongeldig.");
        }
    }

    private static List<BackupFile> Select(BackupManifest manifest, IReadOnlyCollection<string> tables)
    {
        if (tables.Count == 0) return [.. manifest.Tables];
        var missing = tables.FirstOrDefault(table => manifest.Tables.All(file => !file.Table.Equals(table, StringComparison.OrdinalIgnoreCase)));
        if (missing is not null)
            throw new BackupRestoreException($"Tabel {(BackupNames.IsAppTable(missing) ? missing : "?")} staat niet in het manifest.");
        return [.. manifest.Tables.Where(file => tables.Contains(file.Table, StringComparer.OrdinalIgnoreCase))];
    }

    private static async Task Verify(IBackupBlobs blobs, BackupFile file, CancellationToken ct)
    {
        string sha;
        long bytes;
        try
        {
            await using var raw = await blobs.OpenRead(file.Blob, ct);
            (sha, bytes) = await Hash(raw, ct);
        }
        catch (FileNotFoundException)
        {
            throw new BackupRestoreException($"Het bestand van tabel {file.Table} ontbreekt in de bron.");
        }
        if (bytes != file.Bytes || !string.Equals(sha, file.Sha256, StringComparison.OrdinalIgnoreCase))
            throw new BackupRestoreException($"Het bestand van tabel {file.Table} is gewijzigd of beschadigd: SHA-256 of grootte klopt niet met het manifest.");

        long rows = 0;
        try
        {
            await foreach (var _ in Lines(blobs, file, ct)) rows++;
        }
        catch (Exception error) when (error is InvalidDataException or JsonException or FormatException or NotSupportedException or OverflowException)
        {
            throw new BackupRestoreException($"Het bestand van tabel {file.Table} is niet te lezen.");
        }
        if (rows != file.Rows) throw new BackupRestoreException($"Het bestand van tabel {file.Table} heeft een ander aantal rijen dan het manifest.");
    }

    private static async Task<(string Sha256, long Bytes)> Hash(Stream stream, CancellationToken ct)
    {
        using var hash = IncrementalHash.CreateHash(HashAlgorithmName.SHA256);
        var buffer = new byte[81_920];
        long length = 0;
        int read;
        while ((read = await stream.ReadAsync(buffer, ct)) > 0)
        {
            hash.AppendData(buffer, 0, read);
            length += read;
        }
        return (Convert.ToHexString(hash.GetHashAndReset()).ToLowerInvariant(), length);
    }

    private static async IAsyncEnumerable<TableEntity> Lines(IBackupBlobs blobs, BackupFile file, [EnumeratorCancellation] CancellationToken ct)
    {
        await using var raw = await blobs.OpenRead(file.Blob, ct);
        await using var gzip = new GZipStream(raw, CompressionMode.Decompress);
        using var reader = new StreamReader(gzip, new UTF8Encoding(false));
        while (await reader.ReadLineAsync(ct) is { } line)
            if (line.Length > 0) yield return BackupLines.Parse(line);
    }

    private static async Task<long> Import(IBackupBlobs blobs, IBackupTables target, BackupFile file, CancellationToken ct)
    {
        var batch = new List<TableEntity>();
        long size = 0, written = 0;
        await foreach (var entity in Lines(blobs, file, ct))
        {
            var length = BackupLines.Line(entity, withSystem: false).Length;
            if (batch.Count > 0 && (batch.Count >= BatchRows || size + length > BatchBytes || entity.PartitionKey != batch[0].PartitionKey))
                written += await Flush();
            batch.Add(entity);
            size += length;
        }
        written += await Flush();
        return written;

        async Task<int> Flush()
        {
            if (batch.Count == 0) return 0;
            await target.Upsert(file.Table, batch, ct);
            var count = batch.Count;
            batch.Clear();
            size = 0;
            return count;
        }
    }
}

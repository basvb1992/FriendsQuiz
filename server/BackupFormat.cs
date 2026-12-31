using System.Buffers;
using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using Azure.Data.Tables;

namespace FriendsQuiz;

internal sealed record BackupFile(string Table, string Blob, long Rows, long Bytes, string Sha256);

// Written last and only when every table was exported, so a manifest always describes a complete run.
internal sealed record BackupManifest(int Version, string RunId, DateTimeOffset StartedUtc, DateTimeOffset FinishedUtc, long TotalRows, BackupFile[] Tables);

internal enum BackupKind
{
    Data,
    Manifest,
}

internal sealed record BackupName(BackupKind Kind, string RunId, DateTimeOffset RunUtc, string? Table);

internal static partial class BackupNames
{
    // Every table of the app starts with this word; tables of anything else that shares the account are left alone.
    public const string TablePrefix = "FriendsQuiz";
    public const string LockBlob = "locks/backup.lock";

    private const string StampFormat = "yyyyMMdd'T'HHmmss'Z'";
    private const string DayFormat = "yyyy'/'MM'/'dd";

    [GeneratedRegex(@"^(?<day>\d{4}/\d{2}/\d{2})/(?:manifest-(?<manifest>\d{8}T\d{6}Z)\.json|(?<table>[A-Za-z0-9]{3,63})-(?<data>\d{8}T\d{6}Z)\.jsonl\.gz)\z")]
    private static partial Regex Pattern();

    [GeneratedRegex(@"^FriendsQuiz[A-Za-z0-9]{0,48}\z")]
    private static partial Regex TablePattern();

    public static bool IsAppTable(string? name) => name is not null && TablePattern().IsMatch(name);

    public static string RunId(DateTimeOffset runUtc) => runUtc.UtcDateTime.ToString(StampFormat, CultureInfo.InvariantCulture);

    public static string Day(DateTimeOffset runUtc) => runUtc.UtcDateTime.ToString(DayFormat, CultureInfo.InvariantCulture);

    public static string Data(string table, DateTimeOffset runUtc) => $"{Day(runUtc)}/{table}-{RunId(runUtc)}.jsonl.gz";

    public static string Manifest(DateTimeOffset runUtc) => $"{Day(runUtc)}/manifest-{RunId(runUtc)}.json";

    // Anything that does not have exactly the shape of a backup file (the lease blob, a file somebody put there) is not ours and gives null.
    public static BackupName? Parse(string? blob)
    {
        if (blob is null || Pattern().Match(blob) is not { Success: true } match) return null;
        var manifest = match.Groups["manifest"].Success;
        var stamp = (manifest ? match.Groups["manifest"] : match.Groups["data"]).Value;
        if (!DateTimeOffset.TryParseExact(stamp, StampFormat, CultureInfo.InvariantCulture,
                DateTimeStyles.AssumeUniversal | DateTimeStyles.AdjustToUniversal, out var runUtc) || Day(runUtc) != match.Groups["day"].Value)
            return null;
        return new(manifest ? BackupKind.Manifest : BackupKind.Data, stamp, runUtc, manifest ? null : match.Groups["table"].Value);
    }
}

// One JSON object per row, in the form the table service itself uses: strings, booleans and 32-bit integers as plain JSON, every other
// type as a string with an "@odata.type" annotation next to it. The system columns PartitionKey, RowKey, Timestamp and odata.etag are
// kept. Columns without a value are left out, as they are in the table.
internal static class BackupLines
{
    public const string PartitionKey = "PartitionKey";
    public const string RowKey = "RowKey";
    public const string Timestamp = "Timestamp";
    public const string ETag = "odata.etag";

    private const string TypeSuffix = "@odata.type";
    private const string DateFormat = "yyyy-MM-dd'T'HH:mm:ss.fffffff'Z'";

    private static bool IsSystem(string name) => name is PartitionKey or RowKey or Timestamp or ETag;

    // Utf8 bytes of one line including the newline. Columns are sorted so that equal rows give equal bytes.
    public static byte[] Line(TableEntity entity, bool withSystem = true)
    {
        var buffer = new ArrayBufferWriter<byte>(256);
        using (var json = new Utf8JsonWriter(buffer))
        {
            json.WriteStartObject();
            json.WriteString(PartitionKey, entity.PartitionKey ?? "");
            json.WriteString(RowKey, entity.RowKey ?? "");
            if (withSystem)
            {
                if (entity.TryGetValue(Timestamp, out var stamp) && stamp is DateTimeOffset or DateTime)
                    Typed(json, Timestamp, Date(stamp!), "Edm.DateTime");
                if (entity.TryGetValue(ETag, out var tag) && tag is string { Length: > 0 } text) json.WriteString(ETag, text);
            }
            foreach (var name in entity.Keys.Where(key => !IsSystem(key)).Order(StringComparer.Ordinal))
                Column(json, name, entity[name]);
            json.WriteEndObject();
        }
        return [.. buffer.WrittenSpan, (byte)'\n'];
    }

    public static TableEntity Parse(string line, bool withSystem = false)
    {
        using var document = JsonDocument.Parse(line);
        var root = document.RootElement;
        if (root.ValueKind != JsonValueKind.Object) throw new FormatException("A backup line is not an object.");
        var types = new Dictionary<string, string>(StringComparer.Ordinal);
        foreach (var property in root.EnumerateObject())
            if (property.Name.EndsWith(TypeSuffix, StringComparison.Ordinal))
                types[property.Name[..^TypeSuffix.Length]] = property.Value.GetString() ?? throw new FormatException("A type annotation is not text.");
        var entity = new TableEntity(Key(root, PartitionKey), Key(root, RowKey));
        foreach (var property in root.EnumerateObject())
        {
            var name = property.Name;
            if (name.EndsWith(TypeSuffix, StringComparison.Ordinal) || name is PartitionKey or RowKey) continue;
            if (name is Timestamp or ETag)
            {
                if (withSystem) entity[name] = name == ETag ? property.Value.GetString() : ReadDate(property.Value.GetString());
                continue;
            }
            if (property.Value.ValueKind != JsonValueKind.Null) entity[name] = Read(property.Value, types.GetValueOrDefault(name));
        }
        return entity;
    }

    private static string Key(JsonElement root, string name) =>
        root.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.String ? value.GetString()! : throw new FormatException("A backup line has no " + name + ".");

    private static void Column(Utf8JsonWriter json, string name, object? value)
    {
        switch (value)
        {
            case null: break;
            case string text: json.WriteString(name, text); break;
            case bool flag: json.WriteBoolean(name, flag); break;
            case int number: json.WriteNumber(name, number); break;
            case long number: Typed(json, name, number.ToString(CultureInfo.InvariantCulture), "Edm.Int64"); break;
            case double number: Typed(json, name, number.ToString("R", CultureInfo.InvariantCulture), "Edm.Double"); break;
            case DateTimeOffset or DateTime: Typed(json, name, Date(value), "Edm.DateTime"); break;
            case Guid id: Typed(json, name, id.ToString("D"), "Edm.Guid"); break;
            case byte[] bytes: Typed(json, name, Convert.ToBase64String(bytes), "Edm.Binary"); break;
            default: throw new NotSupportedException("A column has the unsupported type " + value.GetType().Name + ".");
        }
    }

    private static void Typed(Utf8JsonWriter json, string name, string text, string type)
    {
        json.WriteString(name, text);
        json.WriteString(name + TypeSuffix, type);
    }

    private static string Date(object value) => value switch
    {
        DateTimeOffset moment => moment.UtcDateTime.ToString(DateFormat, CultureInfo.InvariantCulture),
        DateTime { Kind: DateTimeKind.Unspecified } moment => DateTime.SpecifyKind(moment, DateTimeKind.Utc).ToString(DateFormat, CultureInfo.InvariantCulture),
        DateTime moment => moment.ToUniversalTime().ToString(DateFormat, CultureInfo.InvariantCulture),
        _ => throw new NotSupportedException("Not a date."),
    };

    private static DateTimeOffset ReadDate(string? text) =>
        DateTimeOffset.Parse(text ?? throw new FormatException("A date is empty."), CultureInfo.InvariantCulture, DateTimeStyles.AssumeUniversal | DateTimeStyles.AdjustToUniversal);

    private static object Read(JsonElement value, string? type)
    {
        if (type is null or "Edm.String" or "Edm.Boolean" or "Edm.Int32")
            return value.ValueKind switch
            {
                JsonValueKind.String => value.GetString()!,
                JsonValueKind.True => true,
                JsonValueKind.False => false,
                JsonValueKind.Number when value.TryGetInt32(out var number) => number,
                _ => throw new FormatException("A column holds a value that is not text, a flag or a 32-bit number."),
            };
        var text = value.ValueKind == JsonValueKind.String ? value.GetString()! : throw new FormatException("A typed column is not text.");
        return type switch
        {
            "Edm.Int64" => long.Parse(text, NumberStyles.AllowLeadingSign, CultureInfo.InvariantCulture),
            "Edm.Double" => double.Parse(text, NumberStyles.Float, CultureInfo.InvariantCulture),
            "Edm.DateTime" => ReadDate(text),
            "Edm.Guid" => Guid.Parse(text),
            "Edm.Binary" => Convert.FromBase64String(text),
            _ => throw new FormatException("A column has an unknown type annotation."),
        };
    }
}

// Passes everything on and keeps the SHA-256 and the length of what went through, so a file is hashed while it is written.
internal sealed class HashingWriteStream(Stream inner) : Stream
{
    private readonly IncrementalHash _hash = IncrementalHash.CreateHash(HashAlgorithmName.SHA256);
    private long _length;

    public override bool CanRead => false;
    public override bool CanSeek => false;
    public override bool CanWrite => true;
    public override long Length => _length;
    public override long Position { get => _length; set => throw new NotSupportedException(); }

    public (string Sha256, long Bytes) Finish() => (Convert.ToHexString(_hash.GetHashAndReset()).ToLowerInvariant(), _length);

    public override void Write(byte[] buffer, int offset, int count) => Write(buffer.AsSpan(offset, count));

    public override void Write(ReadOnlySpan<byte> buffer)
    {
        _hash.AppendData(buffer);
        _length += buffer.Length;
        inner.Write(buffer);
    }

    public override async ValueTask WriteAsync(ReadOnlyMemory<byte> buffer, CancellationToken cancellationToken = default)
    {
        _hash.AppendData(buffer.Span);
        _length += buffer.Length;
        await inner.WriteAsync(buffer, cancellationToken);
    }

    public override Task WriteAsync(byte[] buffer, int offset, int count, CancellationToken cancellationToken) =>
        WriteAsync(buffer.AsMemory(offset, count), cancellationToken).AsTask();

    public override void Flush() => inner.Flush();
    public override Task FlushAsync(CancellationToken cancellationToken) => inner.FlushAsync(cancellationToken);
    public override int Read(byte[] buffer, int offset, int count) => throw new NotSupportedException();
    public override long Seek(long offset, SeekOrigin origin) => throw new NotSupportedException();
    public override void SetLength(long value) => throw new NotSupportedException();

    protected override void Dispose(bool disposing)
    {
        if (disposing) _hash.Dispose();
        base.Dispose(disposing);
    }
}

internal static class BackupCatalog
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web) { WriteIndented = true };

    public static List<(BackupName Name, BackupBlob Blob)> Parse(IEnumerable<BackupBlob> blobs) =>
        [.. blobs.Select(blob => (Name: BackupNames.Parse(blob.Name)!, Blob: blob)).Where(item => item.Name is not null)];

    // Manifests, newest run first.
    public static List<(BackupName Name, BackupBlob Blob)> Manifests(IEnumerable<BackupBlob> blobs) =>
        [.. Parse(blobs).Where(item => item.Name.Kind == BackupKind.Manifest).OrderByDescending(item => item.Name.RunUtc)];

    public static byte[] Write(BackupManifest manifest) => JsonSerializer.SerializeToUtf8Bytes(manifest, Json);

    // The manifest is the only thing in the container that is trusted before it is checked, so its shape is checked first: the version,
    // the table names, and that every file belongs to this run.
    public static async Task<BackupManifest> Read(IBackupBlobs blobs, string name, CancellationToken ct)
    {
        if (BackupNames.Parse(name) is not { Kind: BackupKind.Manifest } parsed) throw new InvalidDataException("Dat is geen back-upmanifest.");
        await using var stream = await blobs.OpenRead(name, ct);
        var manifest = await JsonSerializer.DeserializeAsync<BackupManifest>(stream, Json, ct)
            ?? throw new InvalidDataException("Het manifest is leeg.");
        if (manifest.Version != 1 || manifest.RunId != parsed.RunId || manifest.Tables is null || manifest.Tables.Length > 256 ||
            manifest.Tables.Where(file => file is not null).Select(file => file.Table).Distinct(StringComparer.OrdinalIgnoreCase).Count() != manifest.Tables.Length ||
            manifest.Tables.Any(file => file is null || !BackupNames.IsAppTable(file.Table) || file.Rows < 0 || file.Bytes < 0 ||
                !Regex.IsMatch(file.Sha256 ?? "", "^[0-9a-f]{64}$") ||
                BackupNames.Parse(file.Blob) is not { Kind: BackupKind.Data } data || data.RunId != parsed.RunId || data.Table != file.Table))
            throw new InvalidDataException("Het manifest is ongeldig.");
        return manifest;
    }
}

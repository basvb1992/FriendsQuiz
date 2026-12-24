using System.IO.Compression;
using System.Text.Json;
using Azure.Data.Tables;

namespace FriendsQuiz;

internal static class TablePayload
{
    private const int ChunkSize = 30_000;

    public static void Write<T>(TableEntity entity, T value)
    {
        var json = JsonSerializer.SerializeToUtf8Bytes(value);
        foreach (var key in entity.Keys.Where(key => key.StartsWith("Payload", StringComparison.Ordinal)).ToArray())
            entity.Remove(key);
        using var buffer = new MemoryStream();
        using (var compressed = new GZipStream(buffer, CompressionLevel.Fastest, leaveOpen: true))
            compressed.Write(json);
        var data = Convert.ToBase64String(buffer.ToArray());
        if (data.Length > 420_000) throw new GameError(409, "Deze quiz bevat te veel gegevens.");
        var chunks = (data.Length + ChunkSize - 1) / ChunkSize;
        entity["PayloadChunks"] = chunks;
        for (var index = 0; index < chunks; index++)
            entity[$"Payload{index}"] = data.Substring(index * ChunkSize, Math.Min(ChunkSize, data.Length - index * ChunkSize));
    }

    public static T Read<T>(TableEntity entity)
    {
        if (entity.GetInt32("PayloadChunks") is not { } chunks)
            return JsonSerializer.Deserialize<T>(entity.GetString("Payload") ?? throw new InvalidDataException("Missing payload."))
                ?? throw new InvalidDataException("Empty payload.");
        var data = string.Concat(Enumerable.Range(0, chunks).Select(index => entity.GetString($"Payload{index}")));
        using var buffer = new MemoryStream(Convert.FromBase64String(data));
        using var compressed = new GZipStream(buffer, CompressionMode.Decompress);
        return JsonSerializer.Deserialize<T>(compressed) ?? throw new InvalidDataException("Empty payload.");
    }
}

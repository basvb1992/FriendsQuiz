using Azure.Data.Tables;

namespace FriendsQuiz;

internal sealed record BackupBlob(string Name, long Length, DateTimeOffset? LastModified);

// The table side of a backup or a restore. The Azure implementation is in BackupAzure.cs; the engine checks use an in-memory fake.
internal interface IBackupTables
{
    Task<IReadOnlyList<string>> List(CancellationToken ct);

    // Every entity of the table with all columns, including PartitionKey, RowKey, Timestamp and odata.etag.
    IAsyncEnumerable<TableEntity> Read(string table, CancellationToken ct);

    Task<long> Count(string table, CancellationToken ct);

    // False for a table that does not exist.
    Task<bool> HasRows(string table, CancellationToken ct);

    Task Create(string table, CancellationToken ct);

    // One partition, at most 100 entities, written as one transaction that replaces existing rows.
    Task Upsert(string table, IReadOnlyList<TableEntity> batch, CancellationToken ct);
}

// The blob side: one private container. A missing blob is reported as a FileNotFoundException.
internal interface IBackupBlobs
{
    Task<IReadOnlyList<BackupBlob>> List(CancellationToken ct);

    // The blob is committed when the stream is disposed. An existing blob is replaced.
    Task<Stream> OpenWrite(string name, CancellationToken ct);

    Task<Stream> OpenRead(string name, CancellationToken ct);

    Task Delete(string name, CancellationToken ct);

    // Null when somebody else holds the lease. The lease has to be renewed before the duration is over.
    Task<IBackupLease?> TryLease(string name, TimeSpan duration, CancellationToken ct);
}

internal interface IBackupLease : IAsyncDisposable
{
    Task Renew(CancellationToken ct);
}

using System.Runtime.CompilerServices;
using Azure;
using Azure.Data.Tables;
using Azure.Storage.Blobs;
using Azure.Storage.Blobs.Models;
using Azure.Storage.Blobs.Specialized;

namespace FriendsQuiz;

internal sealed class AzureBackupTables(TableServiceClient service) : IBackupTables
{
    public async Task<IReadOnlyList<string>> List(CancellationToken ct)
    {
        var names = new List<string>();
        await foreach (var table in service.QueryAsync(cancellationToken: ct)) names.Add(table.Name);
        return names;
    }

    public async IAsyncEnumerable<TableEntity> Read(string table, [EnumeratorCancellation] CancellationToken ct)
    {
        await foreach (var entity in service.GetTableClient(table).QueryAsync<TableEntity>(cancellationToken: ct)) yield return entity;
    }

    public async Task<long> Count(string table, CancellationToken ct)
    {
        long count = 0;
        await foreach (var _ in service.GetTableClient(table).QueryAsync<TableEntity>(select: [BackupLines.PartitionKey], cancellationToken: ct)) count++;
        return count;
    }

    public async Task<bool> HasRows(string table, CancellationToken ct)
    {
        try
        {
            var query = service.GetTableClient(table).QueryAsync<TableEntity>(select: [BackupLines.PartitionKey], maxPerPage: 1, cancellationToken: ct);
            await foreach (var _ in query) return true;
            return false;
        }
        catch (RequestFailedException error) when (error.Status == 404)
        {
            return false;
        }
    }

    public Task Create(string table, CancellationToken ct) => service.GetTableClient(table).CreateIfNotExistsAsync(ct);

    public Task Upsert(string table, IReadOnlyList<TableEntity> batch, CancellationToken ct) =>
        service.GetTableClient(table).SubmitTransactionAsync(batch.Select(entity => new TableTransactionAction(TableTransactionActionType.UpsertReplace, entity)), ct);
}

// With createContainer the container is made on first use; that is for development storage only. In production the container comes from the
// Bicep template and the identity is allowed to use it, not to create it.
internal sealed class AzureBackupBlobs(BlobContainerClient container, bool createContainer = false) : IBackupBlobs
{
    private bool _ready;

    private async Task Ready(CancellationToken ct)
    {
        if (!createContainer || _ready) return;
        await container.CreateIfNotExistsAsync(cancellationToken: ct);
        _ready = true;
    }

    public async Task<IReadOnlyList<BackupBlob>> List(CancellationToken ct)
    {
        await Ready(ct);
        var blobs = new List<BackupBlob>();
        await foreach (var item in container.GetBlobsAsync(cancellationToken: ct))
            blobs.Add(new(item.Name, item.Properties.ContentLength ?? 0, item.Properties.LastModified));
        return blobs;
    }

    public async Task<Stream> OpenWrite(string name, CancellationToken ct) =>
        await container.GetBlockBlobClient(name).OpenWriteAsync(overwrite: true, cancellationToken: ct);

    public async Task<Stream> OpenRead(string name, CancellationToken ct)
    {
        try
        {
            return await container.GetBlobClient(name).OpenReadAsync(cancellationToken: ct);
        }
        catch (RequestFailedException error) when (error.Status == 404)
        {
            throw new FileNotFoundException("The backup file does not exist.");
        }
    }

    public async Task Delete(string name, CancellationToken ct) =>
        await container.GetBlobClient(name).DeleteIfExistsAsync(DeleteSnapshotsOption.IncludeSnapshots, cancellationToken: ct);

    public async Task<IBackupLease?> TryLease(string name, TimeSpan duration, CancellationToken ct)
    {
        await Ready(ct);
        var blob = container.GetBlobClient(name);
        try
        {
            await blob.UploadAsync(BinaryData.FromBytes([]), overwrite: false, ct);
        }
        catch (RequestFailedException error) when (error.Status is 409 or 412)
        {
        }
        var lease = blob.GetBlobLeaseClient();
        try
        {
            await lease.AcquireAsync(duration, cancellationToken: ct);
        }
        catch (RequestFailedException error) when (error.Status == 409)
        {
            return null;
        }
        return new Lease(lease);
    }

    private sealed class Lease(BlobLeaseClient client) : IBackupLease
    {
        public async Task Renew(CancellationToken ct) => await client.RenewAsync(cancellationToken: ct);

        public async ValueTask DisposeAsync()
        {
            try
            {
                await client.ReleaseAsync();
            }
            catch (Exception error) when (error is RequestFailedException or HttpRequestException or IOException)
            {
            }
        }
    }
}

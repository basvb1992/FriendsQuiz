using Azure.Data.Tables;

namespace FriendsQuiz;

internal sealed class AccessSettings(TableClient table)
{
    public async Task<bool> RequestsOpen(CancellationToken ct)
    {
        var candidate = await table.GetEntityIfExistsAsync<TableEntity>("site", "access", cancellationToken: ct);
        return !candidate.HasValue || candidate.Value?.GetBoolean("RequestsOpen") != false;
    }

    public Task SetRequestsOpen(bool open, CancellationToken ct) =>
        table.UpsertEntityAsync(new TableEntity("site", "access") { ["RequestsOpen"] = open }, TableUpdateMode.Replace, ct);
}

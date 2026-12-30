using Azure;
using Azure.Data.Tables;

namespace FriendsQuiz;

// Remembers when mail last went out and when it last failed, so the administrator can see it across restarts and for
// contact mail, which leaves no trace in its own rows. One row in the settings table; it holds times and a fixed reason code.
// Recording is best effort: a storage hiccup here must never get in the way of sending.
internal sealed class MailHealthLog(TableClient table)
{
    private const string Partition = "site";
    private const string Row = "mail-health";

    public async Task<MailMarks> Read(CancellationToken ct)
    {
        var found = await table.GetEntityIfExistsAsync<TableEntity>(Partition, Row, cancellationToken: ct);
        if (!found.HasValue || found.Value is not { } entity) return new(null, null, null);
        return new(entity.GetDateTimeOffset("LastSentUtc"), entity.GetDateTimeOffset("LastFailedUtc"),
            MailFailure.Known(entity.GetString("LastFailureReason")));
    }

    public Task Sent(DateTimeOffset now, ILogger logger, CancellationToken ct) =>
        Mark(new TableEntity(Partition, Row) { ["LastSentUtc"] = now }, logger, ct);

    public Task Failed(DateTimeOffset now, Exception error, ILogger logger, CancellationToken ct) =>
        Mark(new TableEntity(Partition, Row) { ["LastFailedUtc"] = now, ["LastFailureReason"] = MailFailure.Reason(error) }, logger, ct);

    // Merge keeps the other mark: a success never erases the last failure and the other way round.
    private async Task Mark(TableEntity entity, ILogger logger, CancellationToken ct)
    {
        try
        {
            await table.UpsertEntityAsync(entity, TableUpdateMode.Merge, ct);
        }
        catch (Exception error) when (error is RequestFailedException or TimeoutException)
        {
            logger.LogWarning("Mail health could not be recorded: {Error}.", error.GetType().Name);
        }
    }
}

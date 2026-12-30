using Azure;
using Azure.Data.Tables;

namespace FriendsQuiz;

// The assistant's budget ledger in Azure Table storage (table FriendsQuizAssistantBudget). One row per UTC month
// (PartitionKey "month", RowKey yyyyMM) and one settings row (PartitionKey "settings", RowKey "budget"). Only numbers are stored.
internal sealed class TableAssistantBudgetStorage(TableClient table) : IAssistantBudgetStorage
{
    private const int Attempts = 8;
    private const string MonthPartition = "month";
    private const string SettingsPartition = "settings";
    private const string SettingsRow = "budget";

    public async Task<AssistantBudgetSwitches> Switches(CancellationToken ct)
    {
        var found = await table.GetEntityIfExistsAsync<TableEntity>(SettingsPartition, SettingsRow, cancellationToken: ct);
        return found.HasValue ? ReadSwitches(found.Value!) : new();
    }

    public Task<T> ChangeSwitches<T>(Func<AssistantBudgetSwitches, T> change, CancellationToken ct) =>
        Change(SettingsPartition, SettingsRow, ReadSwitches, WriteSwitches, change, ct);

    public async Task<AssistantBudgetMonth> Month(string month, CancellationToken ct)
    {
        var found = await table.GetEntityIfExistsAsync<TableEntity>(MonthPartition, month, cancellationToken: ct);
        return found.HasValue ? ReadMonth(found.Value!) : new();
    }

    public Task<T> ChangeMonth<T>(string month, Func<AssistantBudgetMonth, T> change, CancellationToken ct) =>
        Change(MonthPartition, month, ReadMonth, row => WriteMonth(month, row), change, ct);

    private async Task<T> Change<TRow, T>(string partition, string row, Func<TableEntity, TRow> read, Func<TRow, TableEntity> write,
        Func<TRow, T> change, CancellationToken ct) where TRow : new()
    {
        for (var attempt = 0; attempt < Attempts; attempt++)
        {
            var found = await table.GetEntityIfExistsAsync<TableEntity>(partition, row, cancellationToken: ct);
            var state = found.HasValue ? read(found.Value!) : new TRow();
            var result = change(state);
            var entity = write(state);
            try
            {
                if (found.HasValue) await table.UpdateEntityAsync(entity, found.Value!.ETag, TableUpdateMode.Replace, ct);
                else await table.AddEntityAsync(entity, ct);
                return result;
            }
            catch (RequestFailedException error) when (error.Status is 409 or 412)
            {
                await Task.Delay(Random.Shared.Next(10, 80), ct);
            }
        }
        throw new InvalidOperationException("The assistant budget ledger is busy.");
    }

    private static AssistantBudgetMonth ReadMonth(TableEntity entity) => new()
    {
        SpentMilli = entity.GetInt64("SpentMilli") ?? 0,
        Calls = entity.GetInt64("Calls") ?? 0,
        PromptTokens = entity.GetInt64("PromptTokens") ?? 0,
        CompletionTokens = entity.GetInt64("CompletionTokens") ?? 0,
        Refusals = entity.GetInt64("Refusals") ?? 0,
        Warned = entity.GetInt32("Warned") ?? 0,
    };

    private static TableEntity WriteMonth(string month, AssistantBudgetMonth row) => new(MonthPartition, month)
    {
        ["SpentMilli"] = row.SpentMilli,
        ["Calls"] = row.Calls,
        ["PromptTokens"] = row.PromptTokens,
        ["CompletionTokens"] = row.CompletionTokens,
        ["Refusals"] = row.Refusals,
        ["Warned"] = row.Warned,
    };

    private static AssistantBudgetSwitches ReadSwitches(TableEntity entity) => new()
    {
        CapCents = entity.GetInt64("CapCents"),
        Paused = entity.GetBoolean("Paused") ?? false,
        ChangedUtc = entity.GetDateTimeOffset("ChangedUtc"),
    };

    private static TableEntity WriteSwitches(AssistantBudgetSwitches switches) => new(SettingsPartition, SettingsRow)
    {
        ["CapCents"] = switches.CapCents,
        ["Paused"] = switches.Paused,
        ["ChangedUtc"] = switches.ChangedUtc,
    };
}

namespace FriendsQuiz;

// GET /health/mail for the uptime monitor: 200 while mail flows, 503 when the outbox is stuck or keeps failing (see
// MailHealthSummary.Outage). It answers nothing else, and one result serves everyone for a minute so that visitors cannot
// run up storage reads.
internal sealed class MailProbe(HostAccountStore accounts, ContactStore contacts, MailHealthLog log, InvitationEmail email,
    MailBudget budget, ILogger<MailProbe> logger)
{
    private static readonly TimeSpan Reuse = TimeSpan.FromMinutes(1);
    private readonly SemaphoreSlim _gate = new(1, 1);
    private (DateTimeOffset Until, int Status) _last;

    public static void Map(WebApplication app) => app.MapGet("/health/mail", async (HttpContext http, MailProbe probe) =>
    {
        http.Response.Headers.CacheControl = "no-store";
        return Results.StatusCode(await probe.Status(http.RequestAborted));
    });

    private async Task<int> Status(CancellationToken ct)
    {
        await _gate.WaitAsync(ct);
        try
        {
            var now = DateTimeOffset.UtcNow;
            if (now < _last.Until) return _last.Status;
            var healthy = false;
            try
            {
                var queue = (await accounts.MailQueue(now, ct)).Concat(await contacts.MailQueue(now, ct)).ToList();
                healthy = !MailHealthSummary.Build(queue, await log.Read(ct), email.Enabled, budget.Used(now), budget.PerHour, now)
                    .Outage(queue);
            }
            catch (Exception error) when (!ct.IsCancellationRequested)
            {
                logger.LogWarning("Mail health could not be read: {Error}.", error.GetType().Name);
            }
            _last = (now + Reuse, healthy ? StatusCodes.Status200OK : StatusCodes.Status503ServiceUnavailable);
            return _last.Status;
        }
        finally
        {
            _gate.Release();
        }
    }
}

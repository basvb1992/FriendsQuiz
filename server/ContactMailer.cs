using Azure;

namespace FriendsQuiz;

// Sends the mails that signups left in the contact table: the opt-in confirmation and the receipt for an address kept for an
// account. A signup never waits for Azure: it only queues a mail, and this worker sends it later within a small hourly budget,
// so a burst of signups is delayed instead of lost.
internal sealed class ContactMailer(ContactStore contacts, HostAccountStore accounts, InvitationEmail email, MailBudget budget,
    MailHealthLog health, ILogger<ContactMailer> logger)
    : BackgroundService
{
    private static readonly TimeSpan Sweep = TimeSpan.FromMinutes(5);
    private static readonly TimeSpan LongestPause = TimeSpan.FromSeconds(30);
    private readonly SemaphoreSlim _wake = new(0, 1);

    // Called after a signup queued a mail, so it goes out within seconds rather than at the next sweep.
    public void Wake()
    {
        try
        {
            _wake.Release();
        }
        catch (SemaphoreFullException)
        {
        }
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        if (!email.Enabled) return;
        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                await Deliver(stoppingToken);
                await _wake.WaitAsync(Sweep, stoppingToken);
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                return;
            }
            catch (Exception error)
            {
                // A failing sweep must never take the site down; the next one tries again.
                logger.LogWarning("Contact mail sweep failed: {Error}.", error.GetType().Name);
                try
                {
                    await Task.Delay(Sweep, stoppingToken);
                }
                catch (OperationCanceledException)
                {
                    return;
                }
            }
        }
    }

    private async Task Deliver(CancellationToken ct)
    {
        int sent = 0, failed = 0;
        foreach (var name in await accounts.DueAccountMail(DateTimeOffset.UtcNow, ct))
        {
            if (!await WaitForBudget(ct)) break;
            if (await accounts.LeaseAccountMail(name, DateTimeOffset.UtcNow, ct) is not { } job) continue;
            try
            {
                await email.SendAccountMail(job, logger, ct);
                await health.Sent(DateTimeOffset.UtcNow, logger, ct);
                await accounts.CompleteAccountMail(job, true, DateTimeOffset.UtcNow, ct);
                sent++;
            }
            catch (Exception error) when (error is GameError or RequestFailedException)
            {
                logger.LogWarning("Quizmaster account mail failed: {Error}.", error.GetType().Name);
                await health.Failed(DateTimeOffset.UtcNow, error, logger, ct);
                await accounts.CompleteAccountMail(job, false, DateTimeOffset.UtcNow, ct);
                failed++;
            }
        }
        foreach (var id in await contacts.Due(DateTimeOffset.UtcNow, 10, ct))
        {
            if (!await WaitForBudget(ct)) break;
            if (await contacts.Lease(id, DateTimeOffset.UtcNow, ct) is not { } job) continue;
            try
            {
                if (!EmailAddresses.IsValid(job.Email)) throw new GameError(400, "Vul één geldig e-mailadres in.");
                var token = ContactRules.MakeToken(job.Id, job.Secret);
                if (job.Confirmation) await email.SendConfirmation(job.Email, job.Language, token, logger, ct);
                else await email.SendReceipt(job.Email, job.Language, token, logger, ct);
                await health.Sent(DateTimeOffset.UtcNow, logger, ct);
                await contacts.Sent(job.Id, DateTimeOffset.UtcNow, job.Confirmation, ct);
                sent++;
            }
            catch (Exception error) when (error is GameError or RequestFailedException)
            {
                await health.Failed(DateTimeOffset.UtcNow, error, logger, ct);
                await contacts.Failed(job.Id, DateTimeOffset.UtcNow, ct);
                failed++;
            }
        }
        if (sent + failed > 0) logger.LogInformation("Contact mail: {Sent} sent, {Failed} failed.", sent, failed);
    }

    private async Task<bool> WaitForBudget(CancellationToken ct)
    {
        var wait = budget.Reserve(DateTimeOffset.UtcNow);
        if (wait <= TimeSpan.Zero) return true;
        if (wait > LongestPause) return false;
        await Task.Delay(wait, ct);
        return budget.Reserve(DateTimeOffset.UtcNow) <= TimeSpan.Zero;
    }
}

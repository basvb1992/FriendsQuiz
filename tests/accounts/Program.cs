using Azure.Data.Tables;
using FriendsQuiz;

if (args is not [var endpoint] || !Uri.TryCreate(endpoint, UriKind.Absolute, out var uri) ||
    uri.Scheme != "http" || uri.Host != "127.0.0.1" || uri.AbsolutePath != "/quiztest")
    throw new InvalidOperationException("Run these checks only against the Playwright loopback Azurite account.");
var key = Environment.GetEnvironmentVariable("FRIENDSQUIZ_E2E_STORAGE_KEY")
    ?? throw new InvalidOperationException("The Playwright storage key is required.");
var credential = new TableSharedKeyCredential("quiztest", key);
var suffix = Guid.NewGuid().ToString("N");
var table = new TableClient(uri, "AccountChecks" + suffix, credential);
var quizTable = new TableClient(uri, "AccountChecksQuizzes" + suffix, credential);
var shareTable = new TableClient(uri, "AccountChecksShares" + suffix, credential);
var supportTable = new TableClient(uri, "AccountChecksSupport" + suffix, credential);
TableClient[] scratchTables = [table, quizTable, shareTable, supportTable];
foreach (var scratch in scratchTables) await scratch.CreateAsync();
var store = new HostAccountStore(table);
var quizzes = new QuizStore(quizTable, shareTable);
var support = new SupportStore(supportTable);
var ct = CancellationToken.None;
var now = DateTimeOffset.UtcNow;
const string password = "test account password with sufficient length";

void Check(bool condition, string message)
{
    if (!condition) throw new InvalidOperationException(message);
}

async Task Reject(int status, Func<Task> action)
{
    try { await action(); }
    catch (GameError error) when (error.Status == status) { return; }
    throw new InvalidOperationException($"Expected account rejection {status}.");
}

Task<string> Request(string name) => store.Request(name, null, password, "I want to host quizzes with my friends.",
    $"{name}@example.test", "en", ct);
async Task<TableEntity> Account(string name) => (await table.GetEntityAsync<TableEntity>("hosts", "u_" + name)).Value;
Task Update(TableEntity entity) => table.UpdateEntityAsync(entity, entity.ETag, TableUpdateMode.Replace);

try
{
    var token = await Request("expired");
    var verification = (await table.GetEntityAsync<TableEntity>("hosts", "v_" + Tokens.Hash(token))).Value;
    verification["ExpiresUtc"] = now.AddMinutes(-1);
    await Update(verification);
    Check(await store.ConfirmEmail(token, ct) == "expired", "Expired links must not confirm email.");
    Check((await Account("expired")).GetDateTimeOffset("EmailConfirmedUtc") is null, "Expiry must preserve unverified state.");
    Check(await store.LeaseAccountMail("expired", now.AddDays(8), ct) is null, "Expired verification mail must not be sent.");
    var expired = await Account("expired");
    Check(expired.GetString("MailStatus") == "failed" && expired.GetString("MailToken") is null &&
        expired.GetDateTimeOffset("MailDueUtc") is null, "Expired mail must leave the outbox and discard its raw token.");
    expired["LastConfirmationUtc"] = now.AddHours(-2);
    await Update(expired);
    var replacement = await store.ResendConfirmation("expired", password, ct);
    Check(replacement != token && await store.ConfirmEmail(token, ct) == "unavailable", "Resend must invalidate the previous token.");
    Check(await store.ConfirmEmail(replacement, ct) == "confirmed", "Replacement links must confirm.");
    Check(await store.ConfirmEmail(replacement, ct) == "already", "Confirmation must be idempotent.");
    await Reject(409, () => store.ResendConfirmation("expired", password, ct));

    await Request("resends");
    for (var attempt = 2; attempt <= 3; attempt++)
    {
        var account = await Account("resends");
        account["LastConfirmationUtc"] = now.AddHours(-2);
        await Update(account);
        await store.ResendConfirmation("resends", password, ct);
        Check((await Account("resends")).GetInt32("ConfirmationCount") == attempt, "Resend counts must persist.");
    }
    await Reject(429, () => store.ResendConfirmation("resends", password, ct));

    var leaseToken = await Request("leases");
    var clock = DateTimeOffset.UtcNow.AddSeconds(1);
    Check((await store.DueAccountMail(clock, ct)).Contains("leases"), "Queued email must be due.");
    var competing = await Task.WhenAll(store.LeaseAccountMail("leases", clock, ct), store.LeaseAccountMail("leases", clock, ct));
    Check(competing.Count(job => job is not null) == 1, "Only one worker may acquire a current mail lease.");
    var original = competing.First(job => job is not null)!;
    Check(await store.LeaseAccountMail("leases", clock.AddMinutes(9), ct) is null, "A live lease cannot be stolen.");
    var reclaimed = await store.LeaseAccountMail("leases", clock.AddMinutes(11), ct)
        ?? throw new InvalidOperationException("An expired lease must be reclaimed.");
    Check(reclaimed.Attempt == 2, "A reclaimed job must have a distinct attempt.");
    await store.CompleteAccountMail(original, true, clock.AddMinutes(11), ct);
    Check((await Account("leases")).GetString("MailStatus") == "sending", "An old worker cannot complete a newer lease.");
    await store.CompleteAccountMail(reclaimed, false, clock.AddMinutes(11), ct);
    var retry = await Account("leases");
    Check(retry.GetString("MailStatus") == "retry" && retry.GetDateTimeOffset("MailDueUtc") == clock.AddMinutes(51),
        "The second attempt must retry after forty minutes.");
    Check(await store.LeaseAccountMail("leases", clock.AddMinutes(50), ct) is null, "Retries cannot run early.");
    Check(await store.ConfirmEmail(leaseToken, ct) == "confirmed", "Confirmation must cancel any outstanding confirmation job.");
    await store.Approve("leases", "test-admin", ct);
    await store.CompleteAccountMail(reclaimed, true, clock.AddMinutes(52), ct);
    Check((await Account("leases")).GetString("MailKind") == "approved" &&
        (await Account("leases")).GetString("MailStatus") == "queued", "Stale confirmation jobs cannot complete approval mail.");

    clock = DateTimeOffset.UtcNow.AddSeconds(1);
    HostAccountMail? lastJob = null;
    for (var attempt = 1; attempt <= 5; attempt++)
    {
        lastJob = await store.LeaseAccountMail("leases", clock, ct)
            ?? throw new InvalidOperationException("Approval notification must be retryable.");
        Check(lastJob.Kind == "approved" && lastJob.Token is null && lastJob.Language == "en" && lastJob.Attempt == attempt,
            "Approval mail must use the stored language and contain no verification token.");
        await store.CompleteAccountMail(lastJob, false, clock, ct);
        clock = clock.AddMinutes(20 * attempt).AddSeconds(1);
    }
    Check((await Account("leases")).GetString("MailStatus") == "failed" &&
        !(await store.DueAccountMail(clock, ct)).Contains("leases"), "Mail must stop retrying after five failures.");
    await store.RetryApprovalMail("leases", ct);
    var manual = await store.LeaseAccountMail("leases", clock, ct)
        ?? throw new InvalidOperationException("An administrator retry must queue a new job.");
    await store.CompleteAccountMail(lastJob!, true, clock, ct);
    Check((await Account("leases")).GetString("MailStatus") == "sending", "A prior generation cannot complete an administrator retry.");
    await store.CompleteAccountMail(manual, true, clock, ct);
    var accepted = await Account("leases");
    Check(accepted.GetString("MailStatus") == "accepted" && accepted.GetDateTimeOffset("MailDueUtc") is null &&
        accepted.GetString("MailToken") is null, "Acceptance must stop delivery and discard sensitive job data.");
    await Reject(409, () => store.RetryApprovalMail("leases", ct));
    Check((await store.Authenticate("leases", password, ct)).Identity?.IsAuthenticated == true, "Approved accounts must sign in.");
    var reset = await store.Reset("leases", "test-admin", ct);
    await store.CompleteAccountMail(manual, false, clock, ct);
    Check((await Account("leases")).GetString("MailStatus") is null, "Reset must cancel account notification jobs.");
    await store.Redeem(reset.Code, password, null, ct);
    Check((await store.Authenticate("leases", password, ct)).Identity?.IsAuthenticated == true, "Email-enabled accounts must retain invitation reset support.");
    await store.Revoke("leases", "test-admin", quizzes, support, ct);
    await store.CompleteAccountMail(manual, false, clock, ct);
    Check((await Account("leases")).GetString("MailStatus") is null, "Revocation must cancel mail.");

    var crashToken = await Request("crashes");
    await store.ConfirmEmail(crashToken, ct);
    await store.Approve("crashes", "test-admin", ct);
    clock = DateTimeOffset.UtcNow.AddSeconds(1);
    for (var attempt = 1; attempt <= 5; attempt++)
    {
        var interrupted = await store.LeaseAccountMail("crashes", clock, ct);
        Check(interrupted?.Attempt == attempt, "A crashed worker must consume an attempt.");
        clock = clock.AddMinutes(11);
    }
    Check(await store.LeaseAccountMail("crashes", clock, ct) is null &&
        (await Account("crashes")).GetString("MailStatus") == "failed" &&
        (await Account("crashes")).GetDateTimeOffset("MailDueUtc") is null,
        "Repeated worker crashes must stop at five attempts instead of sending indefinitely.");

    var invitation = await store.Create("legacy", null, "test-admin", ct);
    await store.Redeem(invitation.Code, password, null, ct);
    Check((await store.Authenticate("legacy", password, ct)).Identity?.IsAuthenticated == true, "Invitations must still work without email.");
    var legacy = await Account("legacy");
    legacy["State"] = "requested";
    legacy["CreatedUtc"] = now.AddDays(-15);
    await Update(legacy);
    var staleToken = await Request("unconfirmed");
    var stale = await Account("unconfirmed");
    stale["CreatedUtc"] = now.AddDays(-15);
    await Update(stale);
    var staleVerification = (await table.GetEntityAsync<TableEntity>("hosts", "v_" + Tokens.Hash(staleToken))).Value;
    staleVerification["ExpiresUtc"] = now.AddDays(-8);
    await Update(staleVerification);
    var verifiedToken = await Request("verified");
    await store.ConfirmEmail(verifiedToken, ct);
    var verified = await Account("verified");
    verified["CreatedUtc"] = now.AddDays(-15);
    await Update(verified);
    await store.PruneVerifications(now, ct);
    var pruned = await Account("unconfirmed");
    Check(pruned.GetString("State") == "declined" && pruned.GetString("Email") is null &&
        pruned.GetString("PasswordHash") is null && pruned.GetString("VerificationHash") is null &&
        pruned.GetString("MailToken") is null, "Old unverified requests must release their slot and remove sensitive data.");
    Check(!(await table.GetEntityIfExistsAsync<TableEntity>("hosts", "v_" + Tokens.Hash(staleToken))).HasValue, "Expired verification rows must be removed.");
    Check((await store.RecentAudit(ct)).Any(entry => entry.Name == "unconfirmed" && entry.Action == "request-expired"),
        "Automatic expiry must be audited.");
    Check((await Account("verified")).GetString("State") == "requested", "Retention must preserve verified requests.");
    Check((await Account("legacy")).GetString("State") == "requested", "Retention must preserve legacy requests.");
    await store.Approve("legacy", "test-admin", ct);
    Check((await store.Authenticate("legacy", password, ct)).Identity?.IsAuthenticated == true &&
        (await Account("legacy")).GetString("MailKind") is null, "Legacy requests must remain approvable without email.");

    var oldToken = await Request("recreated");
    await table.DeleteEntityAsync("hosts", "u_recreated");
    await Request("recreated");
    Check(await store.ConfirmEmail(oldToken, ct) == "unavailable", "Tokens cannot confirm a recreated account owned by someone else.");

    foreach (var (language, confirmationSubject, approvalSubject) in new[]
    {
        ("nl", "Bevestig je Roundmates-quizmasteraanmelding", "Je Roundmates-quizmasteraccount is goedgekeurd"),
        ("en", "Confirm your Roundmates quizmaster sign-up", "Your Roundmates quizmaster account is approved"),
        ("es", "Confirma tu solicitud de anfitrión de Roundmates", "Tu cuenta de anfitrión de Roundmates está aprobada")
    })
    {
        var site = new Uri("https://roundmates.example");
        var confirmation = InvitationEmail.CreateAccountConfirmation(site, token, language);
        var approval = InvitationEmail.CreateAccountApproval(site, "quizmaster", language);
        Check(confirmation.Subject == confirmationSubject && confirmation.PlainText.Contains("/?account=confirm#" + token) &&
            !confirmation.PlainText.Contains("&token="), "Verification email must be localized and keep the token in the fragment.");
        Check(approval.Subject == approvalSubject && approval.PlainText.Contains("/?host=dashboard") &&
            approval.PlainText.Contains("quizmaster") && !approval.PlainText.Contains(token) && !approval.PlainText.Contains(password),
            "Approval notification must be localized and must not contain a password or verification token.");
    }
    Console.WriteLine("Account email checks passed: expiry, resends, concurrent leases, stale jobs, retries, retention, legacy accounts and localized mail.");
}
finally
{
    foreach (var scratch in scratchTables) await scratch.DeleteAsync();
}

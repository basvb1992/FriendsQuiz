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

Task<string> Request(string name) => store.Request(name, null, "I want to host quizzes with my friends.",
    $"{name}@example.test", "en", ct);
string Email(string name) => $"{name}@example.test";
async Task<TableEntity> Account(string name) => (await table.GetEntityAsync<TableEntity>("hosts", "u_" + name)).Value;
Task Update(TableEntity entity) => table.UpdateEntityAsync(entity, entity.ETag, TableUpdateMode.Replace);
async Task<string[]> Actions(string name) => [.. (await store.AccountAudit(name, ct)).Select(entry => entry.Action)];

try
{
    // The motivation is optional; an over-long or control-character one is still refused.
    await store.Request("nomotive", null, null, Email("nomotive"), null, ct);
    var bare0 = await Account("nomotive");
    Check(!bare0.ContainsKey("Message") && bare0.GetString("Language") == "nl" && bare0.GetString("RequestId") is { Length: 12 } &&
        !bare0.ContainsKey("PasswordHash"), "A request needs neither a motivation nor a password.");
    await Reject(400, () => store.Request("longmotive", null, new string('x', 301), Email("longmotive"), null, ct));
    await Reject(400, () => store.Request("ctlmotive", null, "bad\u0007text", Email("ctlmotive"), null, ct));
    await Reject(409, () => store.Request("nomotive", null, null, Email("nomotive"), null, ct));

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
    Check(await store.ResendConfirmation("expired", Email("expired"), ct) is null, "A resend within the hour must be a quiet no-op.");
    expired["LastConfirmationUtc"] = now.AddHours(-2);
    await Update(expired);
    Check(await store.ResendConfirmation("expired", Email("someone-else"), ct) is null &&
        await store.ResendConfirmation("expired", null, ct) is null && await store.ResendConfirmation("nobody-here", Email("expired"), ct) is null &&
        await store.ResendConfirmation("not valid", Email("expired"), ct) is null,
        "A resend must stay silent unless the name and the stored address both match.");
    var replacement = await store.ResendConfirmation("expired", Email("expired").ToUpperInvariant(), ct)
        ?? throw new InvalidOperationException("A matching resend must issue a new link.");
    Check(replacement != token && await store.ConfirmEmail(token, ct) == "unavailable", "Resend must invalidate the previous token.");
    Check(await store.ConfirmEmail(replacement, ct) == "confirmed", "Replacement links must confirm.");
    Check(await store.ConfirmEmail(replacement, ct) == "already", "Confirmation must be idempotent.");
    Check(await store.ResendConfirmation("expired", Email("expired"), ct) is null, "A confirmed request must not be mailed again.");

    await Request("resends");
    for (var attempt = 2; attempt <= 3; attempt++)
    {
        var account = await Account("resends");
        account["LastConfirmationUtc"] = now.AddHours(-2);
        await Update(account);
        Check(await store.ResendConfirmation("resends", Email("resends"), ct) is not null, "A due resend must issue a link.");
        Check((await Account("resends")).GetInt32("ConfirmationCount") == attempt, "Resend counts must persist.");
    }
    var capped = await Account("resends");
    capped["LastConfirmationUtc"] = now.AddHours(-2);
    await Update(capped);
    Check(await store.ResendConfirmation("resends", Email("resends"), ct) is null && (await Account("resends")).GetInt32("ConfirmationCount") == 3,
        "A request must not receive more than three confirmation mails.");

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
    await Reject(409, () => store.Approve("leases", "test-admin", ct));
    Check(await store.ConfirmEmail(leaseToken, ct) == "confirmed", "Confirmation must cancel any outstanding confirmation job.");
    var firstDecision = await store.Approve("leases", "test-admin", ct);
    Check(firstDecision.Mode == "password-link" && firstDecision.Code is { Length: 43 }, "A request without a password must be approved into a password link.");
    var pendingSetup = await Account("leases");
    Check(pendingSetup.GetString("State") == "pending" && pendingSetup.GetString("PasswordHash") is null &&
        pendingSetup.GetString("MailKind") == "setup" && pendingSetup.GetString("MailStatus") == "queued",
        "Approval must wait for the applicant's own password and queue the setup mail.");
    Check(!(await table.GetEntityIfExistsAsync<TableEntity>("hosts", "i_" + firstDecision.Code)).HasValue &&
        (await table.GetEntityAsync<TableEntity>("hosts", "i_" + Tokens.Hash(firstDecision.Code!))).Value.GetString("Account") == "u_leases",
        "Setup links must be stored under their hash, never as the raw token.");
    await Reject(401, () => store.Authenticate("leases", password, ct));
    await store.CompleteAccountMail(reclaimed, true, clock.AddMinutes(52), ct);
    Check((await Account("leases")).GetString("MailKind") == "setup" &&
        (await Account("leases")).GetString("MailStatus") == "queued", "Stale confirmation jobs cannot complete the setup mail.");

    clock = DateTimeOffset.UtcNow.AddSeconds(1);
    HostAccountMail? lastJob = null;
    for (var attempt = 1; attempt <= 5; attempt++)
    {
        lastJob = await store.LeaseAccountMail("leases", clock, ct)
            ?? throw new InvalidOperationException("The setup notification must be retryable.");
        Check(lastJob.Kind == "setup" && lastJob.Token == firstDecision.Code && lastJob.Language == "en" && lastJob.Attempt == attempt,
            "Setup mail must use the stored language and carry the link's own token.");
        await store.CompleteAccountMail(lastJob, false, clock, ct);
        clock = clock.AddMinutes(20 * attempt).AddSeconds(1);
    }
    Check((await Account("leases")).GetString("MailStatus") == "failed" &&
        !(await store.DueAccountMail(clock, ct)).Contains("leases"), "Mail must stop retrying after five failures.");
    Check((await Account("leases")).GetString("MailToken") is null, "A mail that gave up must not keep the raw link.");
    await store.RetryApprovalMail("leases", "test-admin", ct);
    var manual = await store.LeaseAccountMail("leases", clock, ct)
        ?? throw new InvalidOperationException("An administrator retry must queue a new job.");
    Check(manual.Token is { Length: 43 } && manual.Token != firstDecision.Code, "A retry must replace the link that was never delivered.");
    await Reject(400, () => store.Redeem(firstDecision.Code, password, null, ct));
    await store.CompleteAccountMail(lastJob!, true, clock, ct);
    Check((await Account("leases")).GetString("MailStatus") == "sending", "A prior generation cannot complete an administrator retry.");
    await store.CompleteAccountMail(manual, true, clock, ct);
    var accepted = await Account("leases");
    Check(accepted.GetString("MailStatus") == "accepted" && accepted.GetDateTimeOffset("MailDueUtc") is null &&
        accepted.GetString("MailToken") is null, "Acceptance must stop delivery and discard sensitive job data.");
    await Reject(409, () => store.RetryApprovalMail("leases", "test-admin", ct));

    // The link is single-use, needs a proper password and leaves no trace of either in the account.
    await Reject(400, () => store.Redeem(manual.Token, "too short", null, ct));
    await Reject(400, () => store.Redeem(manual.Token![..42], password, null, ct));
    await store.Redeem(manual.Token, password, null, ct);
    await Reject(400, () => store.Redeem(manual.Token, password + " again", null, ct));
    Check((await store.Authenticate("leases", password, ct)).Identity?.IsAuthenticated == true, "The chosen password must sign in.");
    var chosen = await Account("leases");
    Check(chosen.GetString("State") == "active" && chosen.GetString("MailKind") is null && chosen.GetString("MailToken") is null &&
        chosen.GetString("InviteVersion") is null && chosen.GetString("PasswordHash") is { } storedHash && !storedHash.Contains(password),
        "Choosing a password must activate the account and clear the setup state.");
    var rows = new List<TableEntity>();
    await foreach (var row in table.QueryAsync<TableEntity>(cancellationToken: ct)) rows.Add(row);
    Check(rows.All(row => ((IDictionary<string, object>)row).Values.All(value => value as string is not { } text || !text.Contains(password) &&
        !text.Contains(firstDecision.Code!) && !text.Contains(manual.Token!))), "Neither a password nor a raw link may be stored.");
    var trail = await store.AccountAudit("leases", ct);
    Check(trail.Select(entry => entry.Action).SequenceEqual(["password-set", "reissued", "approved", "email-confirmed", "requested"]),
        "Every state change of a request must be audited, newest first.");
    Check(trail.Select(entry => entry.Actor).SequenceEqual(["applicant", "test-admin", "test-admin", "applicant", "applicant"]) &&
        trail.Select(entry => entry.RequestId).Distinct().Count() == 1 && trail[0].RequestId == (await Account("leases")).GetString("RequestId") &&
        trail.Zip(trail.Skip(1)).All(pair => pair.First.OccurredUtc >= pair.Second.OccurredUtc),
        "Audit entries must carry the actor, the request id and an ordered timestamp.");
    Check((await store.AccountAudit("nobody-here", ct)).Length == 0, "An unknown account has no trail.");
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

    var lapsedToken = await Request("lapsed");
    await store.ConfirmEmail(lapsedToken, ct);
    var lapsedDecision = await store.Approve("lapsed", "test-admin", ct);
    var lapsedInvitation = (await table.GetEntityAsync<TableEntity>("hosts", "i_" + Tokens.Hash(lapsedDecision.Code!))).Value;
    lapsedInvitation["ExpiresUtc"] = DateTimeOffset.UtcNow.AddSeconds(1);
    await Update(lapsedInvitation);
    var lapsedAccount = await Account("lapsed");
    lapsedAccount["SetupExpiresUtc"] = DateTimeOffset.UtcNow.AddSeconds(1);
    await Update(lapsedAccount);
    var afterExpiry = DateTimeOffset.UtcNow.AddMinutes(10);
    Check(await store.LeaseAccountMail("lapsed", afterExpiry, ct) is null, "A lapsed setup link must never be mailed.");
    await store.PruneVerifications(afterExpiry, ct);
    await store.PruneVerifications(afterExpiry.AddMinutes(1), ct);
    Check((await Actions("lapsed")).SequenceEqual(["setup-expired", "approved", "email-confirmed", "requested"]),
        "A lapsed link must be recorded once and leave the request approved.");
    Check((await Account("lapsed")).GetString("State") == "pending" && (await store.AccountAudit("lapsed", ct))[0].Actor == "system",
        "A lapsed link must not decline the request; the administrator issues a new one.");
    await Task.Delay(1500);
    await Reject(400, () => store.Redeem(lapsedDecision.Code, password, null, ct));
    var renewed = await store.Reissue("lapsed", "test-admin", ct);
    await store.Redeem(renewed.Code, password, null, ct);
    Check((await store.Authenticate("lapsed", password, ct)).Identity?.IsAuthenticated == true, "An administrator must be able to renew a lapsed link.");

    var declinedToken = await Request("declined");
    await store.ConfirmEmail(declinedToken, ct);
    var withHash = await Account("declined");
    withHash["PasswordHash"] = "held since before passwords were chosen after approval";
    await Update(withHash);
    await store.Decline("declined", "test-admin", ct);
    Check((await Actions("declined")).SequenceEqual(["declined", "email-confirmed", "requested"]), "A declined request must be audited too.");
    Check((await Account("declined")).GetString("Email") is null && !(await Account("declined")).ContainsKey("PasswordHash"),
        "A declined request must release its address and keep no password hash.");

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
    // Unconfirmed requests also go when an older version only marked them declined, or the administrator declined them.
    await Request("oldexpired");
    var oldExpired = await Account("oldexpired");
    oldExpired["State"] = "declined";
    oldExpired["CreatedUtc"] = now.AddDays(-40);
    foreach (var field in new[] { "Email", "VerificationHash", "ConfirmationCount" }) oldExpired.Remove(field);
    await Update(oldExpired);
    var quickToken = await Request("quickdeclined");
    await store.Decline("quickdeclined", "test-admin", ct);
    var quick = await Account("quickdeclined");
    quick["CreatedUtc"] = now.AddDays(-15);
    await Update(quick);
    var confirmedDeclined = await Account("declined");
    confirmedDeclined["CreatedUtc"] = now.AddDays(-15);
    confirmedDeclined["PasswordHash"] = "left behind by an older version";
    await Update(confirmedDeclined);
    var staleId = (await Account("unconfirmed")).GetString("RequestId");
    await store.PruneVerifications(DateTimeOffset.UtcNow, ct);
    foreach (var name in new[] { "unconfirmed", "oldexpired", "quickdeclined" })
        Check(!(await table.GetEntityIfExistsAsync<TableEntity>("hosts", "u_" + name)).HasValue,
            "An unconfirmed request older than 14 days must be removed with its name and motivation.");
    Check(!(await table.GetEntityIfExistsAsync<TableEntity>("hosts", "v_" + Tokens.Hash(staleToken))).HasValue &&
        !(await table.GetEntityIfExistsAsync<TableEntity>("hosts", "v_" + Tokens.Hash(quickToken))).HasValue,
        "Verification rows of removed requests must be removed.");
    var recent = await store.RecentAudit(ct);
    Check(recent.All(entry => entry.Name is not ("unconfirmed" or "oldexpired" or "quickdeclined")) &&
        recent.Where(entry => entry.RequestId == staleId).Select(entry => (entry.Name, entry.Action, entry.Actor))
            .SequenceEqual([("#" + staleId, "request-expired", "system"), ("#" + staleId, "requested", "applicant")]),
        "Automatic expiry must be audited, without the name in any entry of that request.");
    Check((await Account("declined")).GetString("State") == "declined" && !(await Account("declined")).ContainsKey("PasswordHash"),
        "A confirmed, declined request stays until its data is deleted, without a password hash.");
    await Request("unconfirmed");
    Check((await Account("verified")).GetString("State") == "requested", "Retention must preserve verified requests.");
    Check((await Account("legacy")).GetString("State") == "requested", "Retention must preserve legacy requests.");
    var legacyDecision = await store.Approve("legacy", "test-admin", ct);
    Check(legacyDecision.Mode == "existing-password" && legacyDecision.Code is null &&
        (await store.Authenticate("legacy", password, ct)).Identity?.IsAuthenticated == true &&
        (await Account("legacy")).GetString("MailKind") is null, "Legacy requests must remain approvable without email.");
    var legacyTrail = await store.AccountAudit("legacy", ct);
    Check(legacyTrail.Length >= 3 && legacyTrail.All(entry => entry.RequestId is { Length: 12 }) &&
        (await store.AccountAudit("legacy", ct))[0].RequestId == legacyTrail[0].RequestId,
        "Accounts from before request ids must get a stable derived id in the trail.");
    Check((await store.List(ct)).Any(account => account.Name == "legacy"), "Accounts without a request id must still be listed.");

    // A request filed before this change chose its password in the form: it keeps that password and the old approval mail.
    var heldToken = await Request("held");
    await store.ConfirmEmail(heldToken, ct);
    var held = await Account("held");
    held["PasswordHash"] = new Microsoft.AspNetCore.Identity.PasswordHasher<string>().HashPassword("u_held", password);
    held.Remove("RequestId");
    await Update(held);
    var heldDecision = await store.Approve("held", "test-admin", ct);
    Check(heldDecision.Mode == "existing-password" && (await Account("held")).GetString("State") == "active" &&
        (await Account("held")).GetString("MailKind") == "approved" && (await Account("held")).GetString("MailStatus") == "queued" &&
        (await store.Authenticate("held", password, ct)).Identity?.IsAuthenticated == true,
        "A request that already holds a password must still become active at once and receive the approval mail.");
    Check((await store.AccountAudit("held", ct)).All(entry => entry.RequestId is { Length: 12 }), "Entries without a request id must not break the trail.");
    var heldLease = await store.LeaseAccountMail("held", DateTimeOffset.UtcNow.AddSeconds(1), ct);
    Check(heldLease is { Kind: "approved", Token: null }, "The old approval mail must stay free of links and passwords.");

    await store.Create("noaddress", null, "test-admin", ct);
    var bare = await Account("noaddress");
    bare["State"] = "requested";
    bare.Remove("InviteVersion");
    await Update(bare);
    await Reject(409, () => store.Approve("noaddress", "test-admin", ct));

    var oldToken = await Request("recreated");
    await table.DeleteEntityAsync("hosts", "u_recreated");
    await Request("recreated");
    Check(await store.ConfirmEmail(oldToken, ct) == "unavailable", "Tokens cannot confirm a recreated account owned by someone else.");

    foreach (var (language, confirmationSubject, approvalSubject, setupSubject) in new[]
    {
        ("nl", "Bevestig je Roundmates-quizmasteraanmelding", "Je Roundmates-quizmasteraccount is goedgekeurd",
            "Je Roundmates-quizmasteraanvraag is goedgekeurd: kies je wachtwoord"),
        ("en", "Confirm your Roundmates quizmaster sign-up", "Your Roundmates quizmaster account is approved",
            "Your Roundmates quizmaster request is approved: choose your password"),
        ("es", "Confirma tu solicitud de anfitrión de Roundmates", "Tu cuenta de anfitrión de Roundmates está aprobada",
            "Tu solicitud de anfitrión de Roundmates está aprobada: elige tu contraseña")
    })
    {
        var site = new Uri("https://roundmates.example");
        var confirmation = InvitationEmail.CreateAccountConfirmation(site, token, language);
        var approval = InvitationEmail.CreateAccountApproval(site, "quizmaster", language);
        var setup = InvitationEmail.CreateAccountSetup(site, manual.Token!, "quizmaster", language);
        Check(confirmation.Subject == confirmationSubject && confirmation.PlainText.Contains("/?account=confirm#" + token) &&
            !confirmation.PlainText.Contains("&token="), "Verification email must be localized and keep the token in the fragment.");
        Check(approval.Subject == approvalSubject && approval.PlainText.Contains("/?host=dashboard") &&
            approval.PlainText.Contains("quizmaster") && !approval.PlainText.Contains(token) && !approval.PlainText.Contains(password),
            "Approval notification must be localized and must not contain a password or verification token.");
        Check(setup.Subject == setupSubject && setup.PlainText.Contains("/?account=setup#" + manual.Token) && !setup.PlainText.Contains("?account=setup&") &&
            setup.PlainText.Contains("quizmaster") && !setup.PlainText.Contains(token) && !setup.PlainText.Contains(password),
            "Setup mail must be localized and keep the single-use token in the fragment.");
    }
    await LoginChecks();
    Console.WriteLine("Account email checks passed: expiry, resends, concurrent leases, stale jobs, retries, setup links, audit trail, retention, legacy accounts, localized mail, the sign-in oracle, the cool-off and the password denylist.");
}
finally
{
    foreach (var scratch in scratchTables) await scratch.DeleteAsync();
}

async Task Activate(string name)
{
    var invite = await store.Create(name, null, "test-admin", ct);
    await store.Redeem(invite.Code, password, null, ct);
}

async Task<(int Status, string Message)> Refusal(string name, string attempt)
{
    try { await store.Authenticate(name, attempt, ct); }
    catch (GameError error) { return (error.Status, error.Message); }
    return (200, "signed in");
}

async Task LoginChecks()
{
    // An account without a real password answers like an unknown name, whatever password is sent. The public stand-in password of
    // the old code used to give an open or declined request away with a 403.
    var standIn = "not-a-real-account-password";
    await Request("oracleopen");
    await Request("oracledeclined");
    await store.Decline("oracledeclined", "test-admin", ct);
    await store.Create("oracleinvited", null, "test-admin", ct);
    var generic = (401, "Onjuiste quizmasternaam of wachtwoord.");
    foreach (var name in new[] { "oracleopen", "oracledeclined", "oracleinvited", "oraclenobody", "x" })
        foreach (var attempt in new[] { standIn, "not-the-stand-in", password })
            Check(await Refusal(name, attempt) == generic, "A name without a real password must always get the generic 401.");
    Check((await Account("oracledeclined")).GetString("State") == "declined" && !(await Account("oracleopen")).ContainsKey("FailedLogins"),
        "Refused attempts on accounts without a password must not write to them.");

    // A request from before applicants stopped choosing a password holds a real hash; only that password shows its status.
    await Request("oraclelegacy");
    var legacy = await Account("oraclelegacy");
    legacy["PasswordHash"] = new Microsoft.AspNetCore.Identity.PasswordHasher<string>().HashPassword("u_oraclelegacy", password);
    await Update(legacy);
    Check(await Refusal("oraclelegacy", standIn) == generic, "A wrong password for a legacy request is the generic 401.");
    Check(await Refusal("oraclelegacy", password) == (403, "Bevestig eerst je e-mailadres via de link in je e-mail."),
        "The right password of a legacy request still shows its status.");

    // A row that has never failed has none of the new fields and signs in without being written to.
    await Activate("cooler");
    Check(!(await Account("cooler")).ContainsKey("FailedLogins") && (await store.Authenticate("cooler", password, ct)).Identity?.IsAuthenticated == true &&
        !(await Account("cooler")).ContainsKey("FailedLogins") && !(await Account("cooler")).ContainsKey("LockedUntilUtc"),
        "An account without failure fields must sign in and stay without them.");
    for (var failure = 1; failure <= 4; failure++)
        Check(await Refusal("cooler", "wrong " + failure) == generic, "A wrong password is the generic 401.");
    var counting = await Account("cooler");
    Check(counting.GetInt32("FailedLogins") == 4 && !counting.ContainsKey("LockedUntilUtc"), "Four failures are counted and not yet a cool-off.");
    Check(await Refusal("cooler", "wrong 5") == generic, "The fifth failure is the generic 401 too.");
    var cooling = await Account("cooler");
    var until = cooling.GetDateTimeOffset("LockedUntilUtc") ?? throw new InvalidOperationException("The fifth failure must start a cool-off.");
    Check(cooling.GetInt32("FailedLogins") == 5 && until > DateTimeOffset.UtcNow.AddSeconds(30) && until < DateTimeOffset.UtcNow.AddMinutes(1).AddSeconds(5),
        "The first cool-off lasts about a minute.");
    var listed = (await store.List(ct)).Single(account => account.Name == "cooler");
    Check(listed.FailedLogins == 5 && listed.LockedUntilUtc == until && (await store.List(ct)).Single(account => account.Name == "oracleopen") is { FailedLogins: null, LockedUntilUtc: null },
        "The administrator's list shows the count and the end of the cool-off, and only for accounts that have them.");
    var version = cooling.ETag;
    Check(await Refusal("cooler", password) == generic && await Refusal("cooler", "wrong 6") == generic,
        "During the cool-off the right password gets the same generic 401 as a wrong one.");
    Check((await Account("cooler")).ETag == version, "A refused attempt must not change the account.");

    cooling["LockedUntilUtc"] = DateTimeOffset.UtcNow.AddSeconds(-1);
    await Update(cooling);
    Check(await Refusal("cooler", "wrong 6") == generic, "A wrong password after the wait is the generic 401.");
    var second = await Account("cooler");
    Check(second.GetInt32("FailedLogins") == 6 && second.GetDateTimeOffset("LockedUntilUtc") is { } doubled &&
        doubled > DateTimeOffset.UtcNow.AddSeconds(90) && doubled < DateTimeOffset.UtcNow.AddMinutes(2).AddSeconds(5), "The next cool-off doubles.");
    second["LockedUntilUtc"] = DateTimeOffset.UtcNow.AddSeconds(-1);
    await Update(second);
    Check((await store.Authenticate("cooler", password, ct)).Identity?.IsAuthenticated == true, "The right password after the wait signs in.");
    var clean = await Account("cooler");
    Check(!clean.ContainsKey("FailedLogins") && !clean.ContainsKey("LockedUntilUtc") && !clean.ContainsKey("LastFailedLoginUtc"), "A sign-in after the wait starts over.");

    // Failures arriving at the same moment are all counted.
    await Activate("racer");
    var racing = await Task.WhenAll(Enumerable.Range(1, 4).Select(index => Refusal("racer", "wrong " + index)));
    Check(racing.All(answer => answer == generic), "Parallel wrong passwords all get the generic 401.");
    Check((await Account("racer")).GetInt32("FailedLogins") == 4, "Parallel failures must not be lost.");
    var reset = await store.Reset("racer", "test-admin", ct);
    var afterReset = await Account("racer");
    Check(!afterReset.ContainsKey("FailedLogins") && afterReset.GetString("State") == "pending" && reset.Reset, "A password reset clears the failures.");

    // Passwords that are easy to guess are refused where they are chosen, and the link stays usable.
    var invite = await store.Create("weakling", null, "test-admin", ct);
    foreach (var weak in new[] { "Password1234!", "weakling-weakling", "my roundmates quiz night", "qwertyuiop123" })
        await Reject(400, () => store.Redeem(invite.Code, weak, null, ct));
    Check((await Account("weakling")).GetString("State") == "pending", "A refused password must not use up the invitation.");
    await store.Redeem(invite.Code, password, null, ct);
    Check((await store.Authenticate("weakling", password, ct)).Identity?.IsAuthenticated == true, "A good password still works after refusals.");
}

using System.Text;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.SignalR;

namespace FriendsQuiz;

internal static class HostEndpoints
{
    public static void Map(WebApplication app)
    {
        var host = app.MapGroup("/api/host").AddEndpointFilter(async (invocation, next) =>
        {
            if (!HttpMethods.IsGet(invocation.HttpContext.Request.Method)) RequireSameOriginRequest(invocation.HttpContext);
            return await next(invocation);
        });

        host.MapGet("/auth", async (HttpContext http, HostAccess access, InvitationEmail email, HostAccountStore accounts,
            AccessSettings settings, QuizAssistant assistant, CancellationToken ct) =>
        {
            var administrator = access.GetAdministrator(http) is not null;
            var owner = access.GetOwner(http);
            return Results.Ok(new
            {
                authenticated = owner is not null,
                development = access.Development,
                administrator,
                invitationEmail = email.Enabled && administrator,
                accountEmail = email.Enabled,
                assistant = assistant.Enabled,
                assistantSession = owner is not null ? Tokens.Hash("assistant-session:" + owner) : null,
                requestsOpen = await settings.RequestsOpen(ct),
                pendingRequests = administrator ? await accounts.CountRequests(ct) : (int?)null,
                profile = !administrator && owner is not null ? await accounts.Profile(http.User.Identity?.Name, owner, ct) : null,
            });
        });
        host.MapPost("/assistant", async (AssistantRequest request, HttpContext http, HostAccess access,
            QuizAssistant assistant, AdminAssistant adminAssistant, QuizStore quizzes, GameStore games,
            ILogger<QuizAssistant> logger, CancellationToken ct) =>
        {
            var owner = access.RequireOwner(http);
            if (request.AssistantSession is not null && request.AssistantSession != Tokens.Hash("assistant-session:" + owner))
                throw new GameError(409, "Het account is veranderd. Vernieuw de pagina.");
            // The admin tools exist only for a signed-in administrator, decided here from the sign-in and never from the request.
            var admin = access.GetAdministrator(http) is { } actor ? adminAssistant.Session(actor) : null;
            return Results.Ok(await assistant.Ask(owner, request, quizzes, games, admin, logger, ct));
        }).RequireRateLimiting("assistant");
        host.MapGet("/assistant/usage", async (HttpContext http, HostAccess access, QuizAssistant assistant, CancellationToken ct) =>
            Results.Ok(await assistant.Quota(access.RequireOwner(http), ct))).RequireRateLimiting("hostmanage");
        host.MapGet("/admin/assistant", async (HttpContext http, HostAccess access, HostAccountStore accounts,
            AssistantUsageStore usage, AssistantBudget budget, QuizAssistant assistant, CancellationToken ct) =>
        {
            access.RequireAdministrator(http);
            return Results.Ok(await AssistantMonitor.Build(access, accounts, usage, budget, assistant.Enabled, ct));
        }).RequireRateLimiting("hostmanage");
        host.MapPut("/admin/assistant/budget", async (AssistantBudgetUpdate update, HttpContext http, HostAccess access,
            AssistantBudget budget, ILogger<AssistantBudget> logger, CancellationToken ct) =>
        {
            access.RequireAdministrator(http);
            return Results.Ok(await budget.Update(update.Paused, update.CapCents, update.ResetCap == true, logger, ct));
        }).RequireRateLimiting("hostmanage");
        host.MapGet("/admin/contacts", async (HttpContext http, HostAccess access, ContactStore contacts, InvitationEmail email,
            MailBudget budget, CancellationToken ct) =>
        {
            access.RequireAdministrator(http);
            return Results.Ok(await contacts.Summary(email.Enabled, budget.PerHour, ct));
        }).RequireRateLimiting("hostmanage");
        host.MapGet("/admin/mail-health", async (HttpContext http, HostAccess access, HostAccountStore accounts, ContactStore contacts,
            MailHealthLog log, InvitationEmail email, MailBudget budget, CancellationToken ct) =>
        {
            access.RequireAdministrator(http);
            var now = DateTimeOffset.UtcNow;
            var queue = (await accounts.MailQueue(now, ct)).Concat(await contacts.MailQueue(now, ct));
            return Results.Ok(MailHealthSummary.Build(queue, await log.Read(ct), email.Enabled, budget.Used(now), budget.PerHour, now, email.TransportName));
        }).RequireRateLimiting("hostmanage");
        AdminSystem.Map(host);
    BackupEndpoints.Map(host);
        host.MapGet("/admin/north-star", async (HttpContext http, HostAccess access, NorthStarStore northStar, HostAccountStore accounts,
            PilotFeedbackStore feedback, CancellationToken ct) =>
        {
            access.RequireAdministrator(http);
            var now = DateTimeOffset.UtcNow;
            var summary = await northStar.Summary(now, ct);
            return Results.Ok(summary with
            {
                Requests = NorthStarRules.Requests((await accounts.Directory(ct))
                    .Select(account => new NorthStarAccount(account.State, account.CreatedUtc, account.DecidedUtc,
                        account.Message is not null || account.RequestId is not null)), now),
                Feedback = NorthStarRules.Feedback(await feedback.List(now, ct), now),
            });
        }).RequireRateLimiting("hostmanage");
        host.MapGet("/admin/contacts/export", async (string? audience, HttpContext http, HostAccess access, ContactStore contacts,
            CancellationToken ct) =>
        {
            access.RequireAdministrator(http);
            var marketing = audience switch
            {
                "marketing" => true,
                "accounts" => false,
                _ => throw new GameError(400, "Kies welke lijst je wilt exporteren."),
            };
            var csv = new StringBuilder("email,language,marketing,marketing_source,marketing_confirmed_utc,consent_version,account_interest,account_utc\r\n");
            foreach (var person in await contacts.Export(marketing, ct))
                csv.Append(Csv(person.Email)).Append(',').Append(Csv(person.Language)).Append(',').Append(Csv(person.MarketingStatus)).Append(',')
                    .Append(Csv(person.MarketingSource)).Append(',').Append(Csv(Utc(person.MarketingConfirmedUtc))).Append(',')
                    .Append(Csv(person.ConsentVersion)).Append(',').Append(person.AccountInterest ? "true" : "false").Append(',')
                    .Append(Csv(Utc(person.AccountUtc))).Append("\r\n");
            return Results.File(Encoding.UTF8.GetBytes(csv.ToString()), "text/csv; charset=utf-8",
                $"roundmates-{audience}-{DateTimeOffset.UtcNow:yyyy-MM-dd}.csv");
        }).RequireRateLimiting("hostmanage");
        host.MapPost("/admin/contacts/delete", async (ContactDelete request, HttpContext http, HostAccess access, ContactStore contacts,
            CancellationToken ct) =>
        {
            access.RequireAdministrator(http);
            var address = ContactRules.Email(request.Email) ?? throw new GameError(400, "Vul één geldig e-mailadres in.");
            return await contacts.EraseByEmail(address, ct) ? Results.NoContent()
                : throw new GameError(404, "Dit e-mailadres staat niet op de lijst.");
        }).RequireRateLimiting("hostmanage");
        host.MapGet("/minigames", (HttpContext http, HostAccess access) =>
        {
            access.RequireOwner(http);
            return Results.Ok(MiniGames.Library);
        });
        host.MapPut("/appearance", async (Appearance settings, HttpContext http, HostAccess access,
            AppearanceStore store, CancellationToken ct) =>
        {
            access.RequireAdministrator(http);
            return Results.Ok(await store.Save(settings, http.Request.Headers.IfMatch, ct));
        }).RequireRateLimiting("hostmanage");
        host.MapPost("/login", async (LoginRequest request, HttpContext http, HostAccess access) =>
        {
            await access.Login(http, request.Key);
            return Results.NoContent();
        }).RequireRateLimiting("hostauth");
        host.MapPost("/logout", async (HttpContext http) =>
        {
            await http.SignOutAsync(HostAccess.Cookie);
            return Results.NoContent();
        });
        host.MapPost("/account/login", async (AccountLogin request, HttpContext http, HostAccountStore accounts, CancellationToken ct) =>
        {
            var principal = await accounts.Authenticate(request.Name, request.Password, ct);
            await http.SignInAsync(HostAccess.Cookie, principal);
            return Results.NoContent();
        }).RequireRateLimiting("hostauth");
        host.MapPost("/account/redeem", async (AccountRedeem request, HttpContext http, HostAccountStore accounts, AccessLimiter limiter,
            CancellationToken ct) =>
        {
            if (!limiter.TryTokenFromNetwork(Network(http))) throw TooManyLinkAttempts();
            await accounts.Redeem(request.Code, request.Password, request.DisplayName, ct);
            return Results.NoContent();
        }).RequireRateLimiting("hostredeem");
        // Every answer has the same shape whether or not the address is new, was asked for before, or has been approved,
        // so the form cannot be used to find out who has applied.
        host.MapPost("/account/request", async (AccountRequest request, HttpContext http, HostAccountStore accounts, AccessSettings settings,
            InvitationEmail email, ContactMailer mailer, HostAccess access, AccessLimiter limiter, CancellationToken ct) =>
        {
            SiteGate.RequireAccessRequests();
            if (!await settings.RequestsOpen(ct)) throw new GameError(403, "Aanvragen zijn momenteel gesloten.");
            // A filled-in honeypot field means a bot: pretend it worked without storing anything.
            if (!string.IsNullOrWhiteSpace(request.LeaveEmpty)) return Results.NoContent();
            if (!email.Enabled && !access.Development) throw new GameError(503, "Aanmelden is tijdelijk niet beschikbaar: e-mail is niet ingesteld.");
            if (!limiter.TryRequestFromNetwork(Network(http)))
                throw new GameError(429, "Er zijn te veel aanvragen vanaf dit netwerk. Probeer het later opnieuw.");
            var address = ContactRules.Email(request.Email);
            if (address is not null && !limiter.EmailMayRequest(address))
                return Results.Ok(new { confirmation = email.Enabled ? "queued" : "unavailable", devToken = (string?)null });
            var token = await accounts.Request(request.Name, request.DisplayName, request.Message, request.Email, request.Language, ct);
            limiter.RequestFiled(address);
            mailer.Wake();
            return Results.Ok(new { confirmation = email.Enabled ? "queued" : "unavailable", devToken = access.Development ? token : null });
        }).RequireRateLimiting("hostrequest");
        host.MapPost("/account/confirm", async (AccountToken request, HttpContext http, HostAccountStore accounts, AccessLimiter limiter,
            CancellationToken ct) =>
        {
            if (!limiter.TryTokenFromNetwork(Network(http))) throw TooManyLinkAttempts();
            return Results.Ok(new { outcome = await accounts.ConfirmEmail(request.Token, ct) });
        }).RequireRateLimiting("hostredeem");
        host.MapPost("/account/resend", async (AccountResend request, HttpContext http, HostAccountStore accounts, InvitationEmail email,
            ContactMailer mailer, HostAccess access, AccessLimiter limiter, CancellationToken ct) =>
        {
            if (!email.Enabled && !access.Development) throw new GameError(503, "Aanmelden is tijdelijk niet beschikbaar: e-mail is niet ingesteld.");
            if (!limiter.TryRequestFromNetwork(Network(http)))
                throw new GameError(429, "Er zijn te veel aanvragen vanaf dit netwerk. Probeer het later opnieuw.");
            // Whether the name and address match a request that can still be confirmed is never part of the answer.
            var token = limiter.TryResend(request.Email) ? await accounts.ResendConfirmation(request.Name, request.Email, ct) : null;
            if (token is not null) mailer.Wake();
            return Results.Ok(new { confirmation = email.Enabled ? "queued" : "unavailable", devToken = access.Development ? token : null });
        }).RequireRateLimiting("hostrequest");
        host.MapPut("/account/profile", async (AccountProfile request, HttpContext http, HostAccess access,
            HostAccountStore accounts, CancellationToken ct) =>
            Results.Ok(await accounts.UpdateProfile(http.User.Identity?.Name, access.RequireOwner(http), request.DisplayName, ct)))
            .RequireRateLimiting("hostmanage");
        host.MapPut("/access", async (AccessUpdate update, HttpContext http, HostAccess access, AccessSettings settings,
            CancellationToken ct) =>
        {
            access.RequireAdministrator(http);
            await settings.SetRequestsOpen(update.RequestsOpen, ct);
            return Results.Ok(new { requestsOpen = update.RequestsOpen });
        }).RequireRateLimiting("hostmanage");
        host.MapGet("/admin/overview", async (HttpContext http, HostAccess access, HostAccountStore accounts, GameStore games,
            QuizStore quizzes, FeedbackStore feedback, AccessSettings settings, CancellationToken ct) =>
        {
            access.RequireAdministrator(http);
            return Results.Ok(await AdminOverview.Build(access, accounts, games, quizzes, feedback, settings, ct));
        }).RequireRateLimiting("hostmanage");
        host.MapGet("/admin/insights", async (int? days, HttpContext http, HostAccess access, AdminInsights insights, CancellationToken ct) =>
        {
            access.RequireAdministrator(http);
            return Results.Ok(await insights.Snapshot(days ?? 30, ct));
        }).RequireRateLimiting("hostmanage");
        host.MapGet("/admin/insights/export", async (int? days, HttpContext http, HostAccess access, AdminInsights insights, CancellationToken ct) =>
        {
            access.RequireAdministrator(http);
            var snapshot = await insights.Snapshot(days ?? 30, ct);
            // The byte order mark lets a spreadsheet read accented quiz titles as UTF-8.
            return Results.File([.. Encoding.UTF8.GetPreamble(), .. Encoding.UTF8.GetBytes(InsightsExport.Csv(snapshot))], "text/csv; charset=utf-8",
                $"roundmates-insights-{snapshot.Period.Days}d-{DateTimeOffset.UtcNow:yyyy-MM-dd}.csv");
        }).RequireRateLimiting("hostmanage");
        host.MapPost("/accounts/{name}/approve", async (string name, HttpContext http, HostAccess access, HostAccountStore accounts,
            InvitationEmail email, ContactMailer mailer, CancellationToken ct) =>
        {
            var decision = await accounts.Approve(name, access.RequireAdministrator(http), ct);
            mailer.Wake();
            return Results.Ok(new { mode = decision.Mode, mail = email.Enabled ? "queued" : "unavailable", devToken = access.Development ? decision.Code : null });
        }).RequireRateLimiting("hostmanage");
        host.MapPost("/accounts/{name}/retry-email", async (string name, HttpContext http, HostAccess access, HostAccountStore accounts,
            InvitationEmail email, ContactMailer mailer, CancellationToken ct) =>
        {
            var actor = access.RequireAdministrator(http);
            if (!email.Enabled) throw new GameError(503, "Verzenden via Azure is nog niet ingesteld.");
            await accounts.RetryApprovalMail(name, actor, ct);
            mailer.Wake();
            return Results.NoContent();
        }).RequireRateLimiting("hostmanage");
        host.MapPost("/accounts/{name}/decline", async (string name, HttpContext http, HostAccess access, HostAccountStore accounts,
            CancellationToken ct) =>
        {
            await accounts.Decline(name, access.RequireAdministrator(http), ct);
            return Results.NoContent();
        }).RequireRateLimiting("hostmanage");
        host.MapGet("/accounts", async (HttpContext http, HostAccess access, HostAccountStore accounts, CancellationToken ct) =>
        {
            access.RequireAdministrator(http);
            return Results.Ok(await accounts.List(ct));
        });
        host.MapGet("/accounts/audit", async (HttpContext http, HostAccess access, HostAccountStore accounts, CancellationToken ct) =>
        {
            access.RequireAdministrator(http);
            return Results.Ok(await accounts.RecentAudit(ct));
        });
        host.MapGet("/accounts/{name}/audit", async (string name, HttpContext http, HostAccess access, HostAccountStore accounts,
            CancellationToken ct) =>
        {
            access.RequireAdministrator(http);
            return Results.Ok(await accounts.AccountAudit(name, ct));
        });
        host.MapPost("/accounts", async (AccountCreate request, HttpContext http, HostAccess access, HostAccountStore accounts, CancellationToken ct) =>
        {
            return Results.Ok(await accounts.Create(request.Name, request.DisplayName, access.RequireAdministrator(http), ct));
        }).RequireRateLimiting("hostmanage");
        host.MapPost("/accounts/email", async (InviteEmailRequest request, HttpContext http, HostAccess access,
            HostAccountStore accounts, InvitationEmail email, ILogger<InvitationEmail> logger, CancellationToken ct) =>
        {
            access.RequireAdministrator(http);
            if (!InvitationEmail.IsAddress(request.Recipient)) throw new GameError(400, "Vul één geldig e-mailadres in.");
            if (request.Language is not (null or "nl" or "en" or "es")) throw new GameError(400, "Kies een geldige taal.");
            var invite = await accounts.GetPendingInvite(request.Code, ct);
            await email.Send(invite, request.Recipient!, request.Language ?? (request.English ? "en" : "nl"), logger, ct);
            return Results.NoContent();
        }).RequireRateLimiting("inviteemail");
        host.MapDelete("/accounts/{name}", async (string name, HttpContext http, HostAccess access, HostAccountStore accounts,
            QuizStore quizzes, SupportStore support, CancellationToken ct) =>
        {
            await accounts.Revoke(name, access.RequireAdministrator(http), quizzes, support, ct);
            return Results.NoContent();
        });
        host.MapDelete("/accounts/{name}/data", async (string name, HttpContext http, HostAccess access, HostAccountStore accounts,
            QuizStore quizzes, GameStore games, FeedbackStore feedback, SupportStore support, SupportChatStore chats,
            IHubContext<GameHub> hub, CancellationToken ct) =>
        {
            await accounts.Delete(name, access.RequireAdministrator(http), quizzes, games, feedback, support, chats,
                code => hub.Clients.Group(code).SendAsync("GameChanged", ct), ct);
            return Results.NoContent();
        }).RequireRateLimiting("hostmanage");
        host.MapPost("/accounts/{name}/invite", async (string name, HttpContext http, HostAccess access, HostAccountStore accounts,
            ContactMailer mailer, CancellationToken ct) =>
        {
            var invite = await accounts.Reissue(name, access.RequireAdministrator(http), ct);
            mailer.Wake();
            return Results.Ok(invite);
        }).RequireRateLimiting("hostmanage");
        host.MapPost("/accounts/{name}/reset", async (string name, HttpContext http, HostAccess access, HostAccountStore accounts, CancellationToken ct) =>
        {
            return Results.Ok(await accounts.Reset(name, access.RequireAdministrator(http), ct));
        }).RequireRateLimiting("hostmanage");

        host.MapGet("/feedback", async (HttpContext http, HostAccess access, FeedbackStore feedback, CancellationToken ct) =>
        {
            if (access.GetAdministrator(http) is { } administrator)
                return Results.Ok(await feedback.ListAll(ct));
            return Results.Ok(await feedback.List(access.RequireOwner(http), ct));
        });
        host.MapPost("/feedback", async (FeedbackRequest request, HttpContext http, HostAccess access,
            FeedbackStore feedback, CancellationToken ct) =>
            Results.Ok(await feedback.Create(access.RequireOwner(http), request.Category, request.Title, request.Details, ct)))
            .RequireRateLimiting("feedback");
        host.MapPut("/feedback/{owner}/{id:guid}", async (string owner, Guid id, FeedbackStatusRequest request,
            HttpContext http, HostAccess access, FeedbackStore feedback, CancellationToken ct) =>
        {
            access.RequireAdministrator(http);
            return Results.Ok(await feedback.SetStatus(owner, id, request.Status, ct));
        });

        host.MapGet("/quizzes", async (HttpContext http, HostAccess access, QuizStore store, CancellationToken ct) =>
            Results.Ok(await store.List(access.RequireOwner(http), ct)));
        host.MapPost("/quizzes", async (Quiz quiz, HttpContext http, HostAccess access, QuizStore store, CancellationToken ct) =>
            Results.Ok(await store.Create(access.RequireOwner(http), quiz, ct)));
        host.MapPost("/quizzes/import", async (QuizTemplate template, HttpContext http, HostAccess access, QuizStore store, CancellationToken ct) =>
        {
            var owner = access.RequireOwner(http);
            if (template.Version != 1 || template.Quiz is not { } quiz)
                throw new GameError(400, "Kies een geldig Roundmates-sjabloon.");
            return Results.Ok(await store.Create(owner, quiz with { Draft = true }, ct));
        });
        host.MapPut("/quizzes/{id:guid}", async (Guid id, Quiz quiz, HttpContext http, HostAccess access, QuizStore store, CancellationToken ct) =>
            Results.Ok(await store.Update(access.RequireOwner(http), id, quiz, http.Request.Headers.IfMatch, ct)));
        host.MapGet("/quizzes/{id:guid}/collaborators", async (Guid id, HttpContext http, HostAccess access,
            QuizStore store, CancellationToken ct) =>
            Results.Ok(await store.Collaborators(access.RequireOwner(http), id, ct)));
        host.MapPost("/quizzes/{id:guid}/collaborators", async (Guid id, ShareQuizRequest request, HttpContext http,
            HostAccess access, HostAccountStore accounts, QuizStore store, CancellationToken ct) =>
        {
            var account = await accounts.ActiveOwner(request.Name, ct);
            return Results.Ok(await store.Share(access.RequireOwner(http), id, account.Owner, account.Name, ct));
        });
        host.MapDelete("/quizzes/{id:guid}/collaborators/{name}", async (Guid id, string name, HttpContext http,
            HostAccess access, QuizStore store, CancellationToken ct) =>
        {
            await store.Unshare(access.RequireOwner(http), id, name, ct);
            return Results.NoContent();
        });
        host.MapDelete("/quizzes/{id:guid}", async (Guid id, HttpContext http, HostAccess access, QuizStore store, SupportStore support,
            SupportChatStore chats, ILogger<SupportStore> logger, CancellationToken ct) =>
        {
            await store.Delete(access.RequireOwner(http), id, ct);
            try { await support.Clear(id, ct); }
            catch (Azure.RequestFailedException) { logger.LogWarning("The support state of a deleted quiz could not be removed."); }
            try { await chats.Clear(id, ct); }
            catch (Azure.RequestFailedException) { logger.LogWarning("The support chat of a deleted quiz could not be removed."); }
            return Results.NoContent();
        });
        host.MapPost("/quizzes/{id:guid}/duplicate", async (Guid id, HttpContext http, HostAccess access,
            QuizStore store, CancellationToken ct) =>
        {
            var owner = access.RequireOwner(http);
            var original = (await store.GetAccessible(owner, id, ct)).Quiz;
            var title = original.Title[..Math.Min(59, original.Title.Length)] + " (kopie)";
            return Results.Ok(await store.Create(owner, original with { Title = title, Draft = true }, ct));
        });
        host.MapPost("/quizzes/{id:guid}/play", async (Guid id, HttpContext http, HostAccess access, QuizStore quizzes,
            GameStore games, CancellationToken ct) =>
        {
            var owner = access.RequireOwner(http);
            SiteGate.RequireNewRooms();
            var quiz = (await quizzes.GetAccessible(owner, id, ct)).Quiz;
            if (quiz.Draft) throw new GameError(409, "Publiceer de quiz voordat je hem speelt.");
            var first = quiz.Rounds[0].Questions[0];
            var hostToken = Tokens.Generate();
            var screenToken = Tokens.Generate();
            var game = new Game(first.Text, first.Seconds, first.DoublePoints, first.UnanimityBonus,
                Tokens.Hash(hostToken), Tokens.Hash(screenToken)) { Owner = owner, Quiz = quiz, QuizId = id };
            var code = await games.Create(game, ct);
            return Results.Ok(new { code, hostToken, screenToken });
        }).RequireRateLimiting("create");

        SupportEndpoints.Map(host);
        SupportChatEndpoints.Map(host);
        SiteSettingsEndpoints.Map(host);

        host.MapGet("/sessions", async (HttpContext http, HostAccess access, GameStore store, CancellationToken ct) =>
            Results.Ok(await store.List(access.RequireOwner(http), ct)));
        host.MapGet("/sessions/{code}", async (string code, HttpContext http, HostAccess access, GameStore store, CancellationToken ct) =>
        {
            var game = await OwnedGame(code, http, access, store, ct);
            return Results.Ok(new
            {
                game.Title, game.FinishedUtc,
                Leaderboard = game.Leaderboard(),
                TeamLeaderboard = game.TeamLeaderboard(),
                Evening = game.FinishedUtc is not null ? game.EveningOverview() : null,
                Highlights = game.Recap(),
                Questions = game.AnswerHistory(),
            });
        });
        host.MapPost("/sessions/{code}/access", async (string code, HttpContext http, HostAccess access, GameStore store,
            IHubContext<GameHub> hub, CancellationToken ct) =>
        {
            code = GameStore.NormalizeCode(code);
            var hostToken = Tokens.Generate();
            var screenToken = Tokens.Generate();
            await store.Change(code, game =>
            {
                RequireRoomOwner(http, access, game);
                game.HostHash = Tokens.Hash(hostToken);
                game.ScreenHash = Tokens.Hash(screenToken);
                game.PairedScreenHashes.Clear();
                game.PairingHash = null;
                game.PairingExpiresUtc = null;
                ScoreboardTokens.Revoke(game);
            }, ct);
            await hub.Clients.Group(code).SendAsync("GameChanged", ct);
            return Results.Ok(new { code, hostToken, screenToken });
        });
        host.MapPost("/sessions/{code}/scoreboard-token", async (string code, HttpContext http, HostAccess access, GameStore store,
            IConfiguration configuration, CancellationToken ct) =>
        {
            http.Response.Headers.CacheControl = "no-store";
            var now = DateTimeOffset.UtcNow;
            string? token = null;
            DateTimeOffset? expires = null;
            await store.Change(GameStore.NormalizeCode(code), game =>
            {
                RequireRoomOwner(http, access, game);
                token = ScoreboardTokens.Issue(game, now, ScoreboardTokens.Lifetime(null));
                expires = ScoreboardTokens.EffectiveExpiry(game);
            }, ct);
            return Results.Ok(new { token, expiresUtc = expires });
        });
        host.MapDelete("/sessions/{code}/scoreboard-token", async (string code, HttpContext http, HostAccess access, GameStore store,
            CancellationToken ct) =>
        {
            await store.Change(GameStore.NormalizeCode(code), game =>
            {
                RequireRoomOwner(http, access, game);
                ScoreboardTokens.Revoke(game);
            }, ct);
            return Results.NoContent();
        });         host.MapDelete("/sessions/{code}", async (string code, HttpContext http, HostAccess access, GameStore store,
            IHubContext<GameHub> hub, CancellationToken ct) =>
        {
            code = GameStore.NormalizeCode(code);
            await store.Delete(code, access.RequireOwner(http), ct);
            await hub.Clients.Group(code).SendAsync("GameChanged", ct);
            return Results.NoContent();
        });
        host.MapGet("/sessions/{code}/csv", async (string code, HttpContext http, HostAccess access, GameStore store,
            CancellationToken ct) =>
        {
            var game = await OwnedGame(code, http, access, store, ct);
            if (game.FinishedUtc is null) throw new GameError(409, "Rond het spel af om de eindstand te exporteren.");
            var output = new StringBuilder("rank,player,score\r\n");
            foreach (var row in game.Leaderboard()) output.Append(row.Rank).Append(',').Append(Csv(row.Name)).Append(',').Append(row.Score).Append("\r\n");
            return Results.File(Encoding.UTF8.GetBytes(output.ToString()), "text/csv; charset=utf-8",
                $"roundmates-{GameStore.NormalizeCode(code)}.csv");
        });
    }

    public static void RequireRoomOwner(HttpContext context, HostAccess access, Game game)
    {
        RequireSameOriginRequest(context);
        if (access.RequireOwner(context) != game.Owner) throw new GameError(404, "Kamer niet gevonden.");
    }

    private static async Task<Game> OwnedGame(string code, HttpContext http, HostAccess access, GameStore store, CancellationToken ct)
    {
        var owner = access.RequireOwner(http);
        var game = await store.Read(GameStore.NormalizeCode(code), ct);
        return game.Owner == owner ? game : throw new GameError(404, "Kamer niet gevonden.");
    }

    internal static void RequireSameOriginRequest(HttpContext context)
    {
        if (context.Request.Headers["X-FriendsQuiz-Request"] != "1")
            throw new GameError(403, "Dit verzoek is niet toegestaan.");
    }

    private static string Csv(string value) =>
        $"\"{(value.Length > 0 && value[0] is '=' or '+' or '-' or '@' ? "'" : "")}{value.Replace("\"", "\"\"")}\"";

    private static string Utc(DateTimeOffset? value) => value is { } moment ? moment.UtcDateTime.ToString("yyyy-MM-dd'T'HH:mm:ss'Z'", System.Globalization.CultureInfo.InvariantCulture) : "";

    private static string Network(HttpContext http) => http.Connection.RemoteIpAddress?.ToString() ?? "unknown";

    private static GameError TooManyLinkAttempts() => new(429, "Er zijn te veel pogingen vanaf dit netwerk. Probeer het later opnieuw.");

    private sealed record ContactDelete(string? Email);

    private sealed record LoginRequest(string? Key);
    private sealed record AccountLogin(string? Name, string? Password);
    private sealed record AccountRedeem(string? Code, string? Password, string? DisplayName);
    private sealed record AccountRequest(string? Name, string? Message, string? Email, string? LeaveEmpty, string? DisplayName,
        string? Language);
    private sealed record AccountResend(string? Name, string? Email);
    private sealed record AccountToken(string? Token);
    private sealed record AccountProfile(string? DisplayName);
    private sealed record AccessUpdate(bool RequestsOpen);
    private sealed record AssistantBudgetUpdate(long? CapCents, bool? ResetCap, bool? Paused);
    private sealed record InviteEmailRequest(string? Code, string? Recipient, bool English = false, string? Language = null);
    private sealed record AccountCreate(string? Name, string? DisplayName);
    private sealed record ShareQuizRequest(string? Name);
    private sealed record FeedbackRequest(string? Category, string? Title, string? Details);
    private sealed record FeedbackStatusRequest(string? Status);
    private sealed record QuizTemplate(int Version, Quiz? Quiz);
}

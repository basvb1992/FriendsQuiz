using System.Threading.RateLimiting;
using Azure.Data.Tables;
using Azure.Identity;
using FriendsQuiz;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Diagnostics.HealthChecks;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.SignalR;
using Microsoft.Extensions.Diagnostics.HealthChecks;

var builder = WebApplication.CreateBuilder(args);
// Kestrel announces itself with "Server: Kestrel", which tells an attacker nothing they need and costs nothing to leave out.
builder.WebHost.ConfigureKestrel(options => options.AddServerHeader = false);
var hostAccess = new HostAccess(builder.Environment, builder.Configuration);
var tables = hostAccess.Development
    ? new TableServiceClient(builder.Configuration["FRIENDSQUIZ_STORAGE_CONNECTION"] ?? "UseDevelopmentStorage=true")
    : new TableServiceClient(new Uri(builder.Configuration["FRIENDSQUIZ_TABLE_ENDPOINT"]
        ?? throw new InvalidOperationException("Set FRIENDSQUIZ_TABLE_ENDPOINT.")), new ManagedIdentityCredential(ManagedIdentityId.SystemAssigned));
var gamesTable = tables.GetTableClient("FriendsQuizGames");
var quizzesTable = tables.GetTableClient("FriendsQuizQuizzes");
var quizSharesTable = tables.GetTableClient("FriendsQuizQuizShares");
var feedbackTable = tables.GetTableClient("FriendsQuizFeedback");
var hostsTable = tables.GetTableClient("FriendsQuizHosts");
var settingsTable = tables.GetTableClient("FriendsQuizSettings");
var assistantUsageTable = tables.GetTableClient("FriendsQuizAssistantUsage");
var contactsTable = tables.GetTableClient("FriendsQuizContacts");
var supportTable = tables.GetTableClient("FriendsQuizSupport");
var supportChatTable = tables.GetTableClient("FriendsQuizSupportChat");
var assistantUsage = new AssistantUsageStore(assistantUsageTable);
var assistantBudgetTable = tables.GetTableClient("FriendsQuizAssistantBudget");
var assistantBudget = new AssistantBudget(new TableAssistantBudgetStorage(assistantBudgetTable), AssistantBudgetSettings.From(builder.Configuration));
var hourlyMail = ContactRules.HourlyMail(builder.Configuration);
builder.Services.AddSingleton(hostAccess);
var northStar = new NorthStarStore(tables.GetTableClient("FriendsQuizNorthStar"));
builder.Services.AddSingleton(northStar);
builder.Services.AddHostedService<NorthStarRetention>();
var games = new GameStore(gamesTable, northStar, hostAccess.IsAdministratorOwner);
var roomAvatars = new RoomAvatars();
games.Removed += roomAvatars.Forget;
builder.Services.AddSingleton(games);
builder.Services.AddSingleton(roomAvatars);
builder.Services.AddSingleton(services =>
{
    var hub = services.GetRequiredService<IHubContext<GameHub>>();
    var logger = services.GetRequiredService<ILoggerFactory>().CreateLogger("FriendsQuiz.Rooms");
    return new RoomNotifier(code => hub.Clients.Group(code).SendAsync("GameChanged"), TimeSpan.FromMilliseconds(250),
        error => logger.LogWarning(error, "A room change notice could not be sent."));
});
builder.Services.AddSingleton(new QuizStore(quizzesTable, quizSharesTable));
builder.Services.AddSingleton(new FeedbackStore(feedbackTable));
builder.Services.AddSingleton(services => new HostAccountStore(hostsTable, services.GetRequiredService<ILoggerFactory>().CreateLogger("FriendsQuiz.HostLogin")));
builder.Services.AddSingleton(new AppearanceStore(settingsTable));
builder.Services.AddSingleton(new AccessSettings(settingsTable));
builder.Services.AddSingleton(new InvitationEmail(builder.Configuration));
builder.Services.AddSingleton(new AccessLimiter(AccessLimits.From(builder.Configuration, builder.Environment.IsDevelopment()), live: () => Site.Current.Access));
builder.Services.AddSingleton(assistantUsage);
builder.Services.AddSingleton(assistantBudget);
builder.Services.AddSingleton(new ContactStore(contactsTable));
builder.Services.AddSingleton(new SupportStore(supportTable));
builder.Services.AddSingleton(new SupportChatStore(supportChatTable));
builder.Services.AddSingleton<SupportDesk>();
builder.Services.AddSingleton<SupportChatDesk>();
builder.Services.AddSingleton<AdminAssistant>();
builder.Services.AddSingleton<AdminInsights>();
builder.Services.AddSingleton(new MailBudget(hourlyMail, ContactRules.MailGap(hourlyMail), () => Site.Current.MailHourly));
builder.Services.AddSingleton(new MailHealthLog(settingsTable));
builder.Services.AddSingleton<MailProbe>();
builder.Services.AddSingleton<ContactMailer>();
builder.Services.AddHostedService(services => services.GetRequiredService<ContactMailer>());
builder.Services.AddSingleton(new QuizAssistant(builder.Configuration, builder.Environment, assistantUsage, assistantBudget));
builder.Services.AddSingleton<RoomPresence>();
var systemMetrics = SystemMonitoring.Register(builder.Services, gamesTable);
builder.Services.AddHostedService<GameRetention>();
BackupService.Register(builder.Services, builder.Configuration, tables, hostAccess.Development);
PilotFeedbackEndpoints.Register(builder.Services, tables);
SiteSettingsStore.Register(builder.Services, settingsTable, builder.Configuration, builder.Environment.IsDevelopment());
builder.Services.AddAuthentication(HostAccess.Cookie).AddCookie(HostAccess.Cookie, options =>
{
    options.Cookie.Name = "FriendsQuiz.LocalHost";
    options.Cookie.SameSite = SameSiteMode.Strict;
    options.Cookie.HttpOnly = true;
    options.Cookie.SecurePolicy = builder.Environment.IsDevelopment() ? CookieSecurePolicy.SameAsRequest : CookieSecurePolicy.Always;
    options.ExpireTimeSpan = TimeSpan.FromHours(12);
});
builder.Services.AddSignalR();
// Only the app shell and static assets are compressed; JSON, SignalR and event streams are not in the list.
builder.Services.AddResponseCompression(options =>
{
    options.EnableForHttps = true;
    options.MimeTypes = ["text/html", "text/css", "text/javascript", "application/javascript", "image/svg+xml"];
});
builder.Services.AddProblemDetails();
builder.Services.AddHealthChecks().AddAsyncCheck("room-storage", async ct =>
{
    // An empty query against a reserved partition checks table access without reading rooms.
    var probe = gamesTable.QueryAsync<TableEntity>(
        TableClient.CreateQueryFilter($"PartitionKey eq {"readiness"} and RowKey eq {"probe"}"),
        maxPerPage: 1, select: ["PartitionKey"], cancellationToken: ct);
    await using var pages = probe.AsPages().GetAsyncEnumerator(ct);
    await pages.MoveNextAsync();
    return HealthCheckResult.Healthy();
}, timeout: TimeSpan.FromSeconds(3));
builder.Services.AddRateLimiter(options =>
{
    options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
    options.OnRejected = SystemMonitoring.OnRejected(systemMetrics);
    var development = builder.Environment.IsDevelopment();
    options.AddPolicy("join", context => Limit(context, "join", development));
    options.AddPolicy("create", context => Limit(context, "create", development));
    options.AddPolicy("hostauth", context => Limit(context, "hostauth", development));
    options.AddPolicy("hostredeem", context => Limit(context, "hostredeem", development));
    options.AddPolicy("hostmanage", context => Limit(context, "hostmanage", development));
    options.AddPolicy("hostrequest", context => Limit(context, "hostrequest", development));
    options.AddPolicy("inviteemail", context => Limit(context, "inviteemail", development));
    options.AddPolicy("feedback", context => Limit(context, "feedback", development));
    options.AddPolicy("assistant", context => Limit(context, "assistant", development));
    options.AddPolicy("contact", context => Limit(context, "contact", development));
    options.AddPolicy("screenpair", context => Limit(context, "screenpair", development));
    options.AddPolicy("vote", context => Limit(context, "vote", development));
    options.AddPolicy("supportchat", context => Limit(context, "supportchat", development));
    options.AddPolicy("pilotfeedback", context => Limit(context, "pilotfeedback", development));
    options.AddPolicy("reactions", context =>
    {
        var token = context.Request.Headers["X-FriendsQuiz-Room"].ToString();
        var key = token is { Length: > 0 and <= 256 } ? Tokens.Hash(token) : context.Connection.RemoteIpAddress?.ToString() ?? "unknown";
        return RateLimitPartition.GetFixedWindowLimiter(key, _ => new FixedWindowRateLimiterOptions
        {
            PermitLimit = 6, Window = TimeSpan.FromSeconds(10), QueueLimit = 0,
        });
    });
    options.AddPolicy("minigame", context =>
    {
        var token = context.Request.Headers["X-FriendsQuiz-Room"].ToString();
        var key = token is { Length: > 0 and <= 256 } ? Tokens.Hash(token) : context.Connection.RemoteIpAddress?.ToString() ?? "unknown";
        return development ? RateLimitPartition.GetNoLimiter(key) : RateLimitPartition.GetFixedWindowLimiter(key,
            _ => new FixedWindowRateLimiterOptions { PermitLimit = 120, Window = TimeSpan.FromMinutes(1), QueueLimit = 0 });
    });
    options.AddPolicy("readiness", context => Limit(context, "readiness", development));
});

var app = builder.Build();
await Task.WhenAll(gamesTable.CreateIfNotExistsAsync(), quizzesTable.CreateIfNotExistsAsync(),
    quizSharesTable.CreateIfNotExistsAsync(), feedbackTable.CreateIfNotExistsAsync(), hostsTable.CreateIfNotExistsAsync(),
    settingsTable.CreateIfNotExistsAsync(), assistantUsageTable.CreateIfNotExistsAsync(), contactsTable.CreateIfNotExistsAsync(),
    supportTable.CreateIfNotExistsAsync(), supportChatTable.CreateIfNotExistsAsync(), assistantBudgetTable.CreateIfNotExistsAsync());
await app.Services.GetRequiredService<SiteSettingsStore>().Refresh(CancellationToken.None);
var canonicalHost = new CanonicalHost(builder.Configuration["FRIENDSQUIZ_PUBLIC_ORIGIN"]);
var reportOnlyCsp = SecurityHeaders.IsReportOnly(builder.Configuration[SecurityHeaders.ReportOnlySetting]);
if (reportOnlyCsp) app.Logger.LogWarning("{Setting} is on: the Content-Security-Policy is only reported, not enforced.", SecurityHeaders.ReportOnlySetting);
SecurityHeaders.Use(app, reportOnlyCsp);
app.Use(async (context, next) =>
{
    if (canonicalHost.RedirectTarget(context.Request) is { } target)
        context.Response.Redirect(target, permanent: true, preserveMethod: true);
    else
        await next(context);
});
SystemMonitoring.Use(app, systemMetrics);
app.UseExceptionHandler(new ExceptionHandlerOptions
{
    StatusCodeSelector = exception => exception is BadHttpRequestException request
        ? request.StatusCode : StatusCodes.Status500InternalServerError,
});
app.UseRateLimiter();
app.UseAuthentication();
app.Use(async (context, next) =>
{
    if (context.User.HasClaim(claim => claim.Type == "host-stamp"))
        context.Items["FriendsQuiz.HostOwner"] = await context.RequestServices.GetRequiredService<HostAccountStore>()
            .Resolve(context.User, context.RequestAborted);
    await next(context);
});
SearchIndexing.Use(app);
app.UseResponseCompression();
app.UseDefaultFiles();
app.UseStaticFiles(new StaticFileOptions
{
    OnPrepareResponse = context =>
    {
        var headers = context.Context.Response.Headers;
        if (context.Context.Request.Path.StartsWithSegments("/assets"))
            headers.CacheControl = "public, max-age=31536000, immutable";
    },
});
app.Use(async (context, next) =>
{
    if (context.Request.Path.StartsWithSegments("/api"))
        context.Response.Headers.CacheControl = "no-store";
    try
    {
        await next(context);
    }
    catch (GameError error)
    {
        var extensions = error.Code is null ? null : new Dictionary<string, object?> { ["code"] = error.Code };
        if (extensions is not null && error.Until is { } until) extensions["until"] = until;
        await Results.Problem(title: error.Message, statusCode: error.Status, extensions: extensions).ExecuteAsync(context);
    }
});

app.MapGet("/health", () => Results.Ok());
MailProbe.Map(app);
app.MapHealthChecks("/health/ready", new HealthCheckOptions
{
    ResponseWriter = (context, _) => context.Response.WriteAsync(
        context.Response.StatusCode == StatusCodes.Status200OK ? "Ready" : "Not ready"),
}).RequireRateLimiting("readiness");
app.MapHub<GameHub>("/live");
SearchIndexing.Map(app, canonicalHost);
HostEndpoints.Map(app);
CastConfig.Map(app);
ScoreboardEndpoints.Map(app);
ReactionEndpoints.Map(app);
ContactEndpoints.Map(app);
PilotFeedbackEndpoints.Map(app);
SiteSettingsEndpoints.MapPublic(app);
app.MapGet("/api/appearance", async (AppearanceStore store, CancellationToken ct) => Results.Ok(await store.Read(ct)));

app.MapPost("/api/rooms", async (CreateRequest request, HttpContext context, GameStore store, HostAccess access, CancellationToken ct) =>
{
    if (!access.Development) throw new GameError(404, "Maak een kamer vanuit je quizbibliotheek.");
    SiteGate.RequireNewRooms();
    access.ValidateLocalKey(Bearer(context));
    var question = QuizRules.Text(request.Question, 160, "Voer een vraag van 1 tot 160 tekens in.");
    if (request.Seconds is < 5 or > 180) throw new GameError(400, "Kies een tijd tussen 5 en 180 seconden.");
    var host = Tokens.Generate();
    var screen = Tokens.Generate();
    var game = new Game(question, request.Seconds, request.DoublePoints, request.UnanimityBonus,
        Tokens.Hash(host), Tokens.Hash(screen)) { Owner = HostAccess.LocalOwner };
    var code = await store.Create(game, ct);
    return Results.Created($"/api/rooms/{code}", new { code, hostToken = host, screenToken = screen });
}).RequireRateLimiting("create");

app.MapPost("/api/rooms/{code}/join", async (string code, JoinRequest request, GameStore store,
    RoomNotifier notifier, CancellationToken ct) =>
{
    SiteGate.RequireJoining();
    code = GameStore.NormalizeCode(code);
    var name = QuizRules.PlayerName(request.Name);
    var token = Tokens.Generate();
    var avatar = QuizRules.Avatar(request.Avatar);
    var member = new Member(Guid.NewGuid(), name, Tokens.Hash(token), avatar);
    await store.Change(code, game => game.Join(member), ct);
    await notifier.Changed(code);
    return Results.Ok(new { token });
}).RequireRateLimiting("join");

app.MapGet("/api/rooms/{code}", async (string code, HttpContext context, GameStore store, RoomPresence presence,
    RoomAvatars avatars, HostAccess access, CancellationToken ct) =>
{
    code = GameStore.NormalizeCode(code);
    var token = RoomToken(context, access);
    var game = await store.Read(code, ct);
    var viewer = game.Authorize(token);
    if (viewer.Audience == Audience.Host && (game.Quiz is not null || !access.Development) &&
        access.RequireOwner(context) != game.Owner)
        throw new GameError(404, "Kamer niet gevonden.");
    var view = avatars.Link(game.View(code, viewer, DateTimeOffset.UtcNow));
    return Results.Ok(viewer.Audience == Audience.Host ? view with { ConnectedPlayers = presence.Players(code) } : view);
});

// Images cannot send the room token: the unguessable address, only found in a room view, is what grants access.
app.MapGet("/api/rooms/{code}/avatars/{player:guid}/{hash}", async (string code, Guid player, string hash,
    HttpContext context, GameStore store, RoomAvatars avatars, CancellationToken ct) =>
{
    code = GameStore.NormalizeCode(code);
    var picture = await avatars.Find(code, player, hash, () => store.Read(code, ct));
    // The address changes with the photo, so the browser may keep it.
    context.Response.Headers.CacheControl = "private, max-age=31536000, immutable";
    return Results.Bytes(picture.Bytes, picture.ContentType);
});

app.MapPost("/api/rooms/{code}/vote", async (string code, VoteRequest request, HttpContext context,
    GameStore store, RoomNotifier notifier, HostAccess access, CancellationToken ct) =>
{
    var arrived = DateTimeOffset.UtcNow;
    code = GameStore.NormalizeCode(code);
    var token = RoomToken(context, access);
    await store.Change(code, game =>
    {
        var viewer = game.Authorize(token);
        if (viewer.Audience == Audience.Host) HostEndpoints.RequireRoomOwner(context, access, game);
        game.Vote(viewer, request.AnswerId, request.Order, arrived, request.Joker, request.Text);
    }, ct);
    await notifier.Changed(code);
    return Results.NoContent();
}).RequireRateLimiting("vote");

app.MapPost("/api/rooms/{code}/team", async (string code, TeamRequest request, HttpContext context,
    GameStore store, RoomNotifier notifier, HostAccess access, CancellationToken ct) =>
{
    code = GameStore.NormalizeCode(code);
    var token = RoomToken(context, access);
    await store.Change(code, game =>
    {
        var viewer = game.Authorize(token);
        if (viewer.Audience == Audience.Host) HostEndpoints.RequireRoomOwner(context, access, game);
        game.ChooseTeam(viewer, request.Name);
    }, ct);
    await notifier.Changed(code);
    return Results.NoContent();
}).RequireRateLimiting("vote");

app.MapPost("/api/rooms/{code}/ready", async (string code, ReadyRequest request, HttpContext context,
    GameStore store, RoomNotifier notifier, HostAccess access, CancellationToken ct) =>
{
    HostEndpoints.RequireSameOriginRequest(context);
    code = GameStore.NormalizeCode(code);
    var token = RoomToken(context, access);
    await store.Change(code, game =>
    {
        var viewer = game.Authorize(token);
        if (viewer.Audience == Audience.Host) HostEndpoints.RequireRoomOwner(context, access, game);
        game.SetReady(viewer, request.Ready ?? throw new GameError(400, "Geef aan of je klaar bent."));
    }, ct);
    await notifier.Changed(code);
    return Results.NoContent();
}).RequireRateLimiting("vote");

app.MapPost("/api/rooms/{code}/minigame", async (string code, MiniGameRequest request, HttpContext context,
    GameStore store, RoomNotifier notifier, HostAccess access, CancellationToken ct) =>
{
    var arrived = DateTimeOffset.UtcNow;
    SiteGate.RequireMiniGames();
    code = GameStore.NormalizeCode(code);
    var token = RoomToken(context, access);
    var completed = false;
    await store.Change(code, game =>
    {
        var viewer = game.Authorize(token);
        if (viewer.Audience == Audience.Host) HostEndpoints.RequireRoomOwner(context, access, game);
        completed = game.PlayMiniGame(viewer, request, arrived);
    }, ct);
    // Private moves only refresh their sender; a completion changes public turnout.
    if (completed) await notifier.Changed(code);
    return Results.NoContent();
}).RequireRateLimiting("minigame");

app.MapPost("/api/rooms/{code}/suggestion", async (string code, SuggestionRequest request, HttpContext context,
    GameStore store, RoomNotifier notifier, HostAccess access, CancellationToken ct) =>
{
    var arrived = DateTimeOffset.UtcNow;
    code = GameStore.NormalizeCode(code);
    var token = RoomToken(context, access);
    await store.Change(code, game =>
    {
        var viewer = game.Authorize(token);
        if (viewer.Audience == Audience.Host) HostEndpoints.RequireRoomOwner(context, access, game);
        game.Suggest(viewer, request.Text, arrived);
    }, ct);
    await notifier.Changed(code);
    return Results.NoContent();
}).RequireRateLimiting("vote");

app.MapPost("/api/rooms/{code}/screen-code", async (string code, HttpContext context, GameStore store,
    HostAccess access, CancellationToken ct) =>
{
    code = GameStore.NormalizeCode(code);
    var token = RoomToken(context, access);
    var pairingCode = GameStore.NewCode(8);
    var expiresUtc = DateTimeOffset.UtcNow.AddMinutes(5);
    await store.Change(code, game =>
    {
        if (game.Authorize(token).Audience != Audience.Host) throw new GameError(403, "Alleen de quizmaster kan dit doen.");
        if (game.Quiz is not null || !access.Development) HostEndpoints.RequireRoomOwner(context, access, game);
        game.BeginPairing(pairingCode, expiresUtc);
    }, ct);
    return Results.Ok(new { pairingCode, expiresUtc });
}).RequireRateLimiting("screenpair");

app.MapPost("/api/rooms/{code}/pair-screen", async (string code, PairScreenRequest request, GameStore store, CancellationToken ct) =>
{
    code = GameStore.NormalizeCode(code);
    var token = Tokens.Generate();
    await store.Change(code, game => game.PairScreen(request.PairingCode, token, DateTimeOffset.UtcNow), ct);
    return Results.Ok(new { token });
}).RequireRateLimiting("screenpair");

var screenRequests = app.Services.GetRequiredService<IDataProtectionProvider>()
    .CreateProtector("FriendsQuiz.TV.Request.v1");
app.MapGet("/api/screen/check", () => Results.NoContent());
app.MapPost("/api/rooms/{code}/screen-request", async (string code, HttpContext context, GameStore store, CancellationToken ct) =>
{
    HostEndpoints.RequireSameOriginRequest(context);
    code = GameStore.NormalizeCode(code);
    await store.Read(code, ct);
    var token = Tokens.Generate();
    return Results.Ok(new { token, approval = screenRequests.CreateProtector(code).ToTimeLimitedDataProtector()
        .Protect(Tokens.Hash(token), TimeSpan.FromMinutes(5)) });
}).RequireRateLimiting("screenpair");

app.MapPost("/api/rooms/{code}/approve-screen", async (string code, ScreenApprovalRequest request, HttpContext context,
    GameStore store, HostAccess access, CancellationToken ct) =>
{
    code = GameStore.NormalizeCode(code);
    var token = RoomToken(context, access);
    await store.Change(code, game =>
    {
        if (game.Authorize(token).Audience != Audience.Host) throw new GameError(403, "Alleen de quizmaster kan dit doen.");
        if (game.Quiz is not null || !access.Development) HostEndpoints.RequireRoomOwner(context, access, game);
        if (request.Approval is not { Length: > 0 and <= 512 })
            throw new GameError(400, "Het tv-verzoek is ongeldig of verlopen. Maak een nieuwe QR-code op de tv.");
        string hash;
        try { hash = screenRequests.CreateProtector(code).ToTimeLimitedDataProtector().Unprotect(request.Approval); }
        catch (System.Security.Cryptography.CryptographicException)
        {
            throw new GameError(400, "Het tv-verzoek is ongeldig of verlopen. Maak een nieuwe QR-code op de tv.");
        }
        game.ApproveScreen(hash);
    }, ct);
    return Results.NoContent();
}).RequireRateLimiting("screenpair");

app.MapPost("/api/rooms/{code}/bonus-award", async (string code, BonusAwardRequest request, HttpContext context,
    GameStore store, RoomNotifier notifier, HostAccess access, CancellationToken ct) =>
{
    code = GameStore.NormalizeCode(code);
    var token = RoomToken(context, access);
    await store.Change(code, game =>
    {
        var viewer = game.Authorize(token);
        if (viewer.Audience == Audience.Host && (game.Quiz is not null || !access.Development))
            HostEndpoints.RequireRoomOwner(context, access, game);
        game.AwardBonus(viewer, request.PlayerId, request.Points);
    }, ct);
    await notifier.ChangedNow(code);
    return Results.NoContent();
}).RequireRateLimiting("vote");

app.MapPost("/api/rooms/{code}/control", async (string code, ControlRequest request, HttpContext context,
    GameStore store, RoomNotifier notifier, HostAccess access, CancellationToken ct) =>
{
    code = GameStore.NormalizeCode(code);
    var token = RoomToken(context, access);
    await store.Change(code, game =>
    {
        var viewer = game.Authorize(token);
        if (viewer.Audience == Audience.Host && (game.Quiz is not null || !access.Development))
            HostEndpoints.RequireRoomOwner(context, access, game);
        game.Control(viewer, request.Action, DateTimeOffset.UtcNow, request.Target, request.Name, request.QuestionNumber);
    }, ct);
    await notifier.ChangedNow(code);
    return Results.NoContent();
});

app.Map("/api/{**path}", () => Results.NotFound());
StaticEntries.MapWellKnown(app, app.Environment.WebRootPath);
if (!hostAccess.Development) StaticEntries.MapFallbacks(app, app.Environment.WebRootPath);
await app.RunAsync();

// The per-minute limit of an endpoint group is read per request, so a change by the administrator applies at once. Development has no
// limits until one is set explicitly.
static RateLimitPartition<string> Limit(HttpContext context, string group, bool development)
{
    var settings = Site.Current;
    var key = context.Connection.RemoteIpAddress?.ToString() ?? "local";
    if (development && !settings.Overridden(SiteFields.Rate(group))) return RateLimitPartition.GetNoLimiter(key + "|none");
    var permitLimit = settings.RateLimit(group);
    return RateLimitPartition.GetFixedWindowLimiter($"{key}|{permitLimit}",
        _ => new FixedWindowRateLimiterOptions { PermitLimit = permitLimit, Window = TimeSpan.FromMinutes(1) });
}

static string Bearer(HttpContext context)
{
    var header = context.Request.Headers.Authorization.ToString();
    if (!header.StartsWith("Bearer ", StringComparison.OrdinalIgnoreCase) || header.Length is < 8 or > 263)
        throw new GameError(401, "Een sessiesleutel is vereist.");
    return header[7..];
}

static string RoomToken(HttpContext context, HostAccess access)
{
    var token = context.Request.Headers["X-FriendsQuiz-Room"].ToString();
    if (token.Length == 43) return token;
    if (access.Development && token.Length == 0) return Bearer(context);
    throw new GameError(401, "Een sessiesleutel is vereist.");
}

internal sealed record CreateRequest(string? Question, int Seconds, bool DoublePoints, bool UnanimityBonus);
internal sealed record JoinRequest(string? Name, string? Avatar);
internal sealed record VoteRequest(Guid? AnswerId, Guid[]? Order, bool Joker = false, string? Text = null);
internal sealed record TeamRequest(string? Name);
internal sealed record ReadyRequest(bool? Ready);
internal sealed record SuggestionRequest(string? Text);
internal sealed record PairScreenRequest(string? PairingCode);
internal sealed record ScreenApprovalRequest(string? Approval);
internal sealed record ControlRequest(string? Action, Guid? Target, string? Name, int? QuestionNumber = null);
internal sealed record BonusAwardRequest(Guid? PlayerId, int? Points);

internal sealed class GameHub(GameStore store, RoomPresence presence, RoomNotifier notifier) : Hub
{
    public bool CheckDisplay() => true;

    public async Task Subscribe(string? code, string? token)
    {
        try
        {
            code = GameStore.NormalizeCode(code);
            if (token?.Length != 43) throw new GameError(401, "Ongeldige sessiesleutel.");
            var game = await store.Read(code, Context.ConnectionAborted);
            var viewer = game.Authorize(token);
            await Groups.AddToGroupAsync(Context.ConnectionId, code, Context.ConnectionAborted);
            if (viewer.PlayerId is { } playerId && presence.Connect(code, Context.ConnectionId, playerId))
                await notifier.Changed(code);
        }
        catch (GameError error)
        {
            throw new HubException(error.Message);
        }
    }

    public override async Task OnDisconnectedAsync(Exception? exception)
    {
        await Task.WhenAll(presence.Disconnect(Context.ConnectionId).Select(notifier.Changed));
        await base.OnDisconnectedAsync(exception);
    }
}

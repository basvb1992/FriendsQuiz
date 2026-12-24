using System.Threading.RateLimiting;
using Azure.Data.Tables;
using Azure.Identity;
using FriendsQuiz;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.SignalR;

var builder = WebApplication.CreateBuilder(args);
var hostAccess = new HostAccess(builder.Environment, builder.Configuration);
var tables = hostAccess.Development
    ? new TableServiceClient(builder.Configuration["FRIENDSQUIZ_STORAGE_CONNECTION"] ?? "UseDevelopmentStorage=true")
    : new TableServiceClient(new Uri(builder.Configuration["FRIENDSQUIZ_TABLE_ENDPOINT"]
        ?? throw new InvalidOperationException("Set FRIENDSQUIZ_TABLE_ENDPOINT.")), new ManagedIdentityCredential());
var gamesTable = tables.GetTableClient("FriendsQuizGames");
var quizzesTable = tables.GetTableClient("FriendsQuizQuizzes");
var quizSharesTable = tables.GetTableClient("FriendsQuizQuizShares");
var feedbackTable = tables.GetTableClient("FriendsQuizFeedback");
var hostsTable = tables.GetTableClient("FriendsQuizHosts");
builder.Services.AddSingleton(hostAccess);
builder.Services.AddSingleton(new GameStore(gamesTable));
builder.Services.AddSingleton(new QuizStore(quizzesTable, quizSharesTable));
builder.Services.AddSingleton(new FeedbackStore(feedbackTable));
builder.Services.AddSingleton(new HostAccountStore(hostsTable));
builder.Services.AddSingleton<RoomPresence>();
builder.Services.AddHostedService<GameRetention>();
builder.Services.AddAuthentication(HostAccess.Cookie).AddCookie(HostAccess.Cookie, options =>
{
    options.Cookie.Name = "FriendsQuiz.LocalHost";
    options.Cookie.SameSite = SameSiteMode.Strict;
    options.Cookie.HttpOnly = true;
    options.Cookie.SecurePolicy = builder.Environment.IsDevelopment() ? CookieSecurePolicy.SameAsRequest : CookieSecurePolicy.Always;
    options.ExpireTimeSpan = TimeSpan.FromHours(12);
});
builder.Services.AddSignalR();
builder.Services.AddProblemDetails();
builder.Services.AddRateLimiter(options =>
{
    options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
    options.AddPolicy("join", context => Limit(context, 90));
    options.AddPolicy("create", context => Limit(context, 12));
    options.AddPolicy("hostauth", context => Limit(context, 12));
    options.AddPolicy("hostredeem", context => Limit(context, 12));
    options.AddPolicy("hostmanage", context => Limit(context, 12));
    options.AddPolicy("feedback", context => Limit(context, 6));
    options.AddPolicy("screenpair", context => Limit(context, 12));
    options.AddPolicy("vote", context => Limit(context, 240));
});

var app = builder.Build();
await Task.WhenAll(gamesTable.CreateIfNotExistsAsync(), quizzesTable.CreateIfNotExistsAsync(),
    quizSharesTable.CreateIfNotExistsAsync(), feedbackTable.CreateIfNotExistsAsync(), hostsTable.CreateIfNotExistsAsync());
app.UseExceptionHandler();
app.UseRateLimiter();
app.UseAuthentication();
app.Use(async (context, next) =>
{
    if (context.User.HasClaim(claim => claim.Type == "host-stamp"))
        context.Items["FriendsQuiz.HostOwner"] = await context.RequestServices.GetRequiredService<HostAccountStore>()
            .Resolve(context.User, context.RequestAborted);
    await next(context);
});
app.UseDefaultFiles();
app.UseStaticFiles();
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
        await Results.Problem(title: error.Message, statusCode: error.Status).ExecuteAsync(context);
    }
});

app.MapGet("/health", () => Results.Ok());
app.MapHub<GameHub>("/live");
HostEndpoints.Map(app);

app.MapPost("/api/rooms", async (CreateRequest request, HttpContext context, GameStore store, HostAccess access, CancellationToken ct) =>
{
    if (!access.Development) throw new GameError(404, "Maak een kamer vanuit je quizbibliotheek.");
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
    IHubContext<GameHub> hub, CancellationToken ct) =>
{
    code = GameStore.NormalizeCode(code);
    var name = QuizRules.Text(request.Name, 24, "Gebruik een naam van 1 tot 24 tekens.");
    var token = Tokens.Generate();
    var avatar = request.Avatar ?? "star";
    if (avatar is not ("star" or "spark" or "bolt" or "heart" or "moon" or "sun"))
        throw new GameError(400, "Kies een geldige avatar.");
    var member = new Member(Guid.NewGuid(), name, Tokens.Hash(token), avatar);
    await store.Change(code, game => game.Join(member), ct);
    await Notify(hub, code);
    return Results.Ok(new { token });
}).RequireRateLimiting("join");

app.MapGet("/api/rooms/{code}", async (string code, HttpContext context, GameStore store, RoomPresence presence, HostAccess access, CancellationToken ct) =>
{
    code = GameStore.NormalizeCode(code);
    var token = RoomToken(context, access);
    var game = await store.Read(code, ct);
    var viewer = game.Authorize(token);
    if (viewer.Audience == Audience.Host && (game.Quiz is not null || !access.Development) &&
        access.RequireOwner(context) != game.Owner)
        throw new GameError(404, "Kamer niet gevonden.");
    var view = game.View(code, viewer, DateTimeOffset.UtcNow);
    return Results.Ok(viewer.Audience == Audience.Host ? view with { ConnectedPlayers = presence.Players(code) } : view);
});

app.MapPost("/api/rooms/{code}/vote", async (string code, VoteRequest request, HttpContext context,
    GameStore store, IHubContext<GameHub> hub, HostAccess access, CancellationToken ct) =>
{
    code = GameStore.NormalizeCode(code);
    var token = RoomToken(context, access);
    await store.Change(code, game =>
    {
        var viewer = game.Authorize(token);
        if (viewer.Audience == Audience.Host) HostEndpoints.RequireRoomOwner(context, access, game);
        game.Vote(viewer, request.AnswerId, request.Order, DateTimeOffset.UtcNow);
    }, ct);
    await Notify(hub, code);
    return Results.NoContent();
}).RequireRateLimiting("vote");

app.MapPost("/api/rooms/{code}/suggestion", async (string code, SuggestionRequest request, HttpContext context,
    GameStore store, IHubContext<GameHub> hub, HostAccess access, CancellationToken ct) =>
{
    code = GameStore.NormalizeCode(code);
    var token = RoomToken(context, access);
    await store.Change(code, game =>
    {
        var viewer = game.Authorize(token);
        if (viewer.Audience == Audience.Host) HostEndpoints.RequireRoomOwner(context, access, game);
        game.Suggest(viewer, request.Text, DateTimeOffset.UtcNow);
    }, ct);
    await Notify(hub, code);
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

app.MapPost("/api/rooms/{code}/control", async (string code, ControlRequest request, HttpContext context,
    GameStore store, IHubContext<GameHub> hub, HostAccess access, CancellationToken ct) =>
{
    code = GameStore.NormalizeCode(code);
    var token = RoomToken(context, access);
    await store.Change(code, game =>
    {
        var viewer = game.Authorize(token);
        if (viewer.Audience == Audience.Host && (game.Quiz is not null || !access.Development))
            HostEndpoints.RequireRoomOwner(context, access, game);
        game.Control(viewer, request.Action, DateTimeOffset.UtcNow, request.Target, request.Name);
    }, ct);
    await Notify(hub, code);
    return Results.NoContent();
});

app.Map("/api/{**path}", () => Results.NotFound());
if (!hostAccess.Development) app.MapFallbackToFile("index.html");
await app.RunAsync();

static Task Notify(IHubContext<GameHub> hub, string code) => hub.Clients.Group(code).SendAsync("GameChanged");

static RateLimitPartition<string> Limit(HttpContext context, int permitLimit) =>
    RateLimitPartition.GetFixedWindowLimiter(context.Connection.RemoteIpAddress?.ToString() ?? "local",
        _ => new FixedWindowRateLimiterOptions { PermitLimit = permitLimit, Window = TimeSpan.FromMinutes(1) });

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
internal sealed record VoteRequest(Guid? AnswerId, Guid[]? Order);
internal sealed record SuggestionRequest(string? Text);
internal sealed record PairScreenRequest(string? PairingCode);
internal sealed record ControlRequest(string? Action, Guid? Target, string? Name);

internal sealed class GameHub(GameStore store, RoomPresence presence) : Hub
{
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
                await Clients.Group(code).SendAsync("GameChanged", Context.ConnectionAborted);
        }
        catch (GameError error)
        {
            throw new HubException(error.Message);
        }
    }

    public override async Task OnDisconnectedAsync(Exception? exception)
    {
        await Task.WhenAll(presence.Disconnect(Context.ConnectionId).Select(code => Clients.Group(code).SendAsync("GameChanged")));
        await base.OnDisconnectedAsync(exception);
    }
}

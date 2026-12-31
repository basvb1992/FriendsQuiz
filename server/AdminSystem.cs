using System.Net.Sockets;
using System.Runtime.InteropServices;
using System.Diagnostics;
using Azure;
using Azure.Data.Tables;
using Azure.Identity;
using Microsoft.AspNetCore.Diagnostics;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.AspNetCore.SignalR;

namespace FriendsQuiz;

// Read-only operations view for the administrator: release, configuration status, dependency health, per-instance counters and the
// latest sanitised errors. It reads state this process already keeps and runs one bounded storage probe; it changes nothing.
internal sealed class AdminSystem(IConfiguration config, IWebHostEnvironment environment, HostAccess access, SystemMetrics metrics,
    StorageProbe storage, RoomPresence presence, QuizAssistant assistant, InvitationEmail email, HostAccountStore accounts,
    ContactStore contacts, MailHealthLog mailLog, MailBudget budget, BackupMonitor backup)
{
    private readonly Lazy<(string? Release, DateTimeOffset? Deployed)> _release = new(() => ReadRelease(environment.WebRootPath));

    public static void Map(RouteGroupBuilder host)
    {
        host.MapGet("/admin/system", async (HttpContext http, HostAccess access, AdminSystem system, CancellationToken ct) =>
        {
            access.RequireAdministrator(http);
            return Results.Ok(await system.Snapshot(force: false, ct));
        }).RequireRateLimiting("hostmanage");
        host.MapPost("/admin/system/check", async (HttpContext http, HostAccess access, AdminSystem system, CancellationToken ct) =>
        {
            access.RequireAdministrator(http);
            if (system.Cooling(DateTimeOffset.UtcNow))
                throw new GameError(429, "Wacht even met opnieuw controleren.", "cooldown");
            return Results.Ok(await system.Snapshot(force: true, ct));
        }).RequireRateLimiting("hostmanage");
    }

    public bool Cooling(DateTimeOffset now) => storage.Last is { } last && now - last.CheckedUtc < StorageProbe.Cooldown;

    // The mail data is read like the Mail card reads it. When storage is down that read fails too; the page then still shows the
    // storage problem and reports mail as unavailable instead of failing as a whole.
    public async Task<SystemSnapshot> Snapshot(bool force, CancellationToken ct)
    {
        var now = DateTimeOffset.UtcNow;
        var probe = await storage.Probe(now, force ? StorageProbe.Cooldown : StorageProbe.Fresh, ct);
        MailHealthSummary? mail = null;
        try
        {
            var queue = (await accounts.MailQueue(now, ct)).Concat(await contacts.MailQueue(now, ct));
            mail = MailHealthSummary.Build(queue, await mailLog.Read(ct), email.Enabled, budget.Used(now), budget.PerHour, now, email.TransportName);
        }
        catch (Exception error) when (error is not OperationCanceledException)
        {
        }

        var castId = CastConfig.ApplicationId(config);
        var (release, deployed) = _release.Value;
        var (rooms, players) = presence.Counts();
        return SystemStatus.Build(new(now, metrics.StartedUtc, !access.Development, environment.EnvironmentName,
            !string.IsNullOrWhiteSpace(config["WEBSITE_SITE_NAME"]), config["WEBSITE_INSTANCE_ID"], release, deployed,
            RuntimeInformation.FrameworkDescription, email.Enabled, email.TransportName, assistant.Enabled, assistant.Deployment,
            castId is not null, castId is null && !string.IsNullOrWhiteSpace(config["Cast:ApplicationId"]),
            new CanonicalHost(config["FRIENDSQUIZ_PUBLIC_ORIGIN"]).Origin is not null,
            IsTrue(config["ASPNETCORE_FORWARDEDHEADERS_ENABLED"]) || IsTrue(config["FORWARDEDHEADERS_ENABLED"]),
            probe, mail, assistant.Health.Read(), metrics.Counts(), rooms, players, metrics.Errors(), backup.Read()));
    }

    private static bool IsTrue(string? value) => string.Equals(value?.Trim(), "true", StringComparison.OrdinalIgnoreCase);

    // The deploy workflow writes the commit it shipped to wwwroot/release.txt; the file time is when it went live.
    private static (string?, DateTimeOffset?) ReadRelease(string? webRoot)
    {
        try
        {
            var file = webRoot is null ? null : new FileInfo(Path.Combine(webRoot, "release.txt"));
            return file is { Exists: true, Length: <= 256 }
                ? (File.ReadAllText(file.FullName), new DateTimeOffset(file.LastWriteTimeUtc, TimeSpan.Zero))
                : (null, null);
        }
        catch (Exception error) when (error is IOException or UnauthorizedAccessException)
        {
            return (null, null);
        }
    }
}

// One small table query: the same probe the readiness check runs, with a hard timeout. Probes never overlap, a fresh result is reused,
// and the button that asks for a new one has a cooldown, so this cannot be turned into load on storage.
internal sealed class StorageProbe(TableClient table)
{
    public static readonly TimeSpan Timeout = TimeSpan.FromSeconds(3);
    public static readonly TimeSpan Cooldown = TimeSpan.FromSeconds(5);
    public static readonly TimeSpan Fresh = TimeSpan.FromSeconds(30);

    private readonly SemaphoreSlim _gate = new(1, 1);
    private readonly Lock _read = new();
    private StorageResult? _last;
    private DateTimeOffset? _ok;
    private DateTimeOffset? _error;

    public StorageResult? Last
    {
        get { lock (_read) return _last; }
    }

    public async Task<StorageResult> Probe(DateTimeOffset now, TimeSpan maxAge, CancellationToken ct)
    {
        await _gate.WaitAsync(ct);
        try
        {
            if (Last is { } last && now - last.CheckedUtc < maxAge) return last;
            var clock = Stopwatch.StartNew();
            string? failure = null;
            using var limit = CancellationTokenSource.CreateLinkedTokenSource(ct);
            limit.CancelAfter(Timeout);
            try
            {
                var query = table.QueryAsync<TableEntity>(
                    TableClient.CreateQueryFilter($"PartitionKey eq {"readiness"} and RowKey eq {"probe"}"),
                    maxPerPage: 1, select: ["PartitionKey"], cancellationToken: limit.Token);
                await using var pages = query.AsPages().GetAsyncEnumerator(limit.Token);
                await pages.MoveNextAsync();
            }
            catch (Exception error) when (!ct.IsCancellationRequested)
            {
                failure = Classify(error);
            }
            var at = DateTimeOffset.UtcNow;
            lock (_read)
            {
                if (failure is null) _ok = at; else _error = at;
                return _last = new StorageResult(at, clock.ElapsedMilliseconds, failure, _ok, _error);
            }
        }
        finally
        {
            _gate.Release();
        }
    }

    public static string Classify(Exception error) => error switch
    {
        OperationCanceledException => "timeout",
        RequestFailedException { Status: 401 or 403 } or AuthenticationFailedException or CredentialUnavailableException => "denied",
        RequestFailedException { Status: 0 or 408 or >= 500 } or HttpRequestException or SocketException or IOException => "unreachable",
        _ => "other",
    };
}

// The few hooks that feed SystemMetrics: the rate limiter rejection, one outer request middleware, the exception observer and the hub
// filter. Each one is cheap and records only fixed words and route templates.
internal static class SystemMonitoring
{
    public const string ErrorType = "FriendsQuiz.SystemErrorType";

    public static SystemMetrics Register(IServiceCollection services, TableClient games)
    {
        var metrics = new SystemMetrics(DateTimeOffset.UtcNow);
        services.AddSingleton(metrics);
        services.AddSingleton(new StorageProbe(games));
        services.AddSingleton<AdminSystem>();
        services.AddExceptionHandler<SystemExceptionObserver>();
        services.AddSingleton<SystemHubFilter>();
        services.Configure<HubOptions>(options => options.AddFilter<SystemHubFilter>());
        return metrics;
    }

    // The rate limiter has already set the rejection status; this only counts it under the name of the policy that refused.
    public static Func<OnRejectedContext, CancellationToken, ValueTask> OnRejected(SystemMetrics metrics) => (context, _) =>
    {
        metrics.RateLimited(context.HttpContext.GetEndpoint()?.Metadata.GetMetadata<EnableRateLimitingAttribute>()?.PolicyName);
        return ValueTask.CompletedTask;
    };

    // Placed before the exception handler: routing has chosen the endpoint by then, and the handler clears it, so the template is read first.
    public static void Use(WebApplication app, SystemMetrics metrics) => app.Use(async (context, next) =>
    {
        metrics.Request();
        var route = Route(context);
        try
        {
            await next(context);
        }
        catch (Exception error) when (!Benign(error, context))
        {
            metrics.ServerError(DateTimeOffset.UtcNow, error.GetType().FullName, StatusCodes.Status500InternalServerError, route);
            throw;
        }
        if (context.Response.StatusCode >= StatusCodes.Status500InternalServerError)
            metrics.ServerError(DateTimeOffset.UtcNow, context.Items[ErrorType] as string ?? "HttpStatus", context.Response.StatusCode, route);
    });

    // A malformed request or a visitor who went away is not a fault of the server.
    public static bool Benign(Exception error, HttpContext context) =>
        error is BadHttpRequestException || error is OperationCanceledException && context.RequestAborted.IsCancellationRequested;

    private static string? Route(HttpContext context) => context.GetEndpoint() is RouteEndpoint { RoutePattern.RawText: { } raw } ? raw : null;
}

internal sealed class SystemExceptionObserver : IExceptionHandler
{
    public ValueTask<bool> TryHandleAsync(HttpContext context, Exception exception, CancellationToken cancellationToken)
    {
        if (!SystemMonitoring.Benign(exception, context)) context.Items[SystemMonitoring.ErrorType] = exception.GetType().FullName;
        return ValueTask.FromResult(false);
    }
}

internal sealed class SystemHubFilter(SystemMetrics metrics) : IHubFilter
{
    // Counted before the hub runs so that a connection that fails to start is still balanced by its disconnect.
    public Task OnConnectedAsync(HubLifetimeContext context, Func<HubLifetimeContext, Task> next)
    {
        metrics.Connected();
        return next(context);
    }

    public async Task OnDisconnectedAsync(HubLifetimeContext context, Exception? exception, Func<HubLifetimeContext, Exception?, Task> next)
    {
        try { await next(context, exception); }
        finally { metrics.Disconnected(); }
    }
}

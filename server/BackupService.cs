using Azure.Data.Tables;
using Azure.Identity;
using Azure.Storage.Blobs;
using Microsoft.Extensions.Logging;

namespace FriendsQuiz;

// The nightly export. Off unless FRIENDSQUIZ_BACKUP_ENABLED is true: then nothing below is registered and the app behaves as before.
// The loop wakes every few minutes, asks the schedule whether a run is due and lets the exporter run, which takes the lease itself.
internal sealed class BackupService(BackupExporter exporter, BackupMonitor monitor, BackupSettings settings, TimeProvider time,
    ILogger<BackupService> log) : BackgroundService
{
    public static readonly TimeSpan StartupDelay = TimeSpan.FromSeconds(30);
    public static readonly TimeSpan Poll = TimeSpan.FromMinutes(5);

    private readonly SemaphoreSlim _wake = new(0);
    private int _requested;

    public static void Register(IServiceCollection services, IConfiguration config, TableServiceClient tables, bool development)
    {
        var settings = BackupSettings.From(config);
        var monitor = new BackupMonitor(settings.Enabled, settings.RetentionDays);
        services.AddSingleton(monitor);
        if (!settings.Enabled) return;
        var blobs = new AzureBackupBlobs(development
            ? new BlobContainerClient(config["FRIENDSQUIZ_STORAGE_CONNECTION"] ?? "UseDevelopmentStorage=true", settings.Container)
            : new BlobContainerClient(new Uri(settings.BlobEndpoint ?? throw new InvalidOperationException(
                "Set FRIENDSQUIZ_BACKUP_BLOB_ENDPOINT when the backup is enabled and the blob endpoint cannot be derived from FRIENDSQUIZ_TABLE_ENDPOINT."),
                settings.Container), new ManagedIdentityCredential(ManagedIdentityId.SystemAssigned)),
            createContainer: development);
        services.AddSingleton(sp => new BackupExporter(new AzureBackupTables(tables), blobs, settings, monitor, TimeProvider.System,
            sp.GetRequiredService<ILogger<BackupExporter>>()));
        services.AddSingleton(sp => new BackupService(sp.GetRequiredService<BackupExporter>(), monitor, settings, TimeProvider.System,
            sp.GetRequiredService<ILogger<BackupService>>()));
        services.AddHostedService(sp => sp.GetRequiredService<BackupService>());
    }

    // False when a run is going or already asked for.
    public bool RequestRun()
    {
        if (monitor.Running || Interlocked.CompareExchange(ref _requested, 1, 0) != 0) return false;
        _wake.Release();
        return true;
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        try
        {
            await Task.Delay(StartupDelay, stoppingToken);
            while (!stoppingToken.IsCancellationRequested)
            {
                try
                {
                    await Cycle(stoppingToken);
                }
                catch (Exception error) when (!stoppingToken.IsCancellationRequested)
                {
                    log.LogWarning("Backupcontrole mislukt ({ErrorType}).", error.GetType().Name);
                }
                await _wake.WaitAsync(Poll, stoppingToken);
            }
        }
        catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
        {
        }
    }

    private async Task Cycle(CancellationToken ct)
    {
        var manual = Interlocked.Exchange(ref _requested, 0) == 1;
        if (!manual)
        {
            if (!Due()) return;
            try
            {
                // Another instance, or this one before a restart, may have made today's backup already.
                await exporter.Refresh(ct);
            }
            catch (Exception) when (!ct.IsCancellationRequested)
            {
                // The run below meets the same problem and reports it as a failure.
            }
            if (!Due()) return;
        }
        await exporter.Run(manual, ct);
    }

    private bool Due()
    {
        var status = monitor.Read();
        return BackupSchedule.Due(time.GetUtcNow(), status.LastSuccessUtc, status.LastAttemptUtc, settings.Time, settings.Zone);
    }
}

internal static class BackupEndpoints
{
    // Starts a run now. The run itself goes through the same lease as the nightly one.
    public static void Map(RouteGroupBuilder host) =>
        host.MapPost("/admin/backup/run", (HttpContext http, HostAccess access) =>
        {
            access.RequireAdministrator(http);
            var service = http.RequestServices.GetService<BackupService>() ?? throw new GameError(404, "De back-up staat uit.", "backup-off");
            if (!service.RequestRun()) throw new GameError(409, "Er loopt al een back-up.", "running");
            return Results.Accepted();
        }).RequireRateLimiting("hostmanage");
}

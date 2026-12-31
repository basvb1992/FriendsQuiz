using System.Text.Json;
using System.Text.RegularExpressions;
using FriendsQuiz;

// The administrator's system tab: status lights, since-start counters and the latest errors. Only fixed words, numbers, times, route
// templates and type names may leave the server, so every hostile input below has to disappear from the JSON.
internal static class SystemChecks
{
    private static readonly DateTimeOffset Now = new(2026, 5, 1, 12, 0, 0, TimeSpan.Zero);
    private const string Commit = "767d8fd1c2b3a4958677665544332211aabbccdd";

    public static void Run()
    {
        Lights();
        Dependencies();
        Counters();
        Text();
        Snapshot();
    }

    private static void Lights()
    {
        Check(SystemStatus.Mail(true, true, "acs") == new SystemCheck("mail", "ok", "acs", "acs"), "Mail sent through the provider is fine.");
        Check(SystemStatus.Mail(true, false, "acs") is { Status: "bad", Code: "off", Detail: null }, "A live site without mail is a problem.");
        Check(SystemStatus.Mail(false, false, "acs") is { Status: "warn", Code: "off" }, "Development without mail is only a note.");
        Check(SystemStatus.Mail(true, true, "log") is { Status: "bad", Code: "test-transport", Detail: "log" } &&
              SystemStatus.Mail(true, true, "noop") is { Status: "bad", Code: "test-transport", Detail: "noop" },
            "A live site that only logs or discards mail is a problem.");
        Check(SystemStatus.Mail(false, true, "log").Status == "warn", "Development with the log transport is a note.");
        Check(SystemStatus.Mail(true, true, "https://u:p@host/").Detail is null, "A transport name that is not a known word is never echoed.");

        Check(SystemStatus.Assistant(true, "gpt-5-mini") is { Status: "ok", Code: "on", Detail: "gpt-5-mini" }, "A configured assistant shows its deployment name.");
        Check(SystemStatus.Assistant(true, "https://u:p@host/?key=1").Detail is null, "A deployment name that does not look like a name is dropped.");
        Check(SystemStatus.Assistant(false, "gpt").Detail is null && SystemStatus.Assistant(false, null).Status == "warn", "An assistant that is off is a note with no value.");

        Check(SystemStatus.Cast(true, false).Status == "ok" && SystemStatus.Cast(false, false).Status == "warn" && SystemStatus.Cast(false, true).Status == "bad",
            "Chromecast is fine when valid, a note when unset and a problem when set to something unusable.");
        Check(SystemStatus.CanonicalHost(true, true).Status == "ok" && SystemStatus.CanonicalHost(true, false).Status == "warn" &&
              SystemStatus.CanonicalHost(false, false).Status == "ok", "A live site should have its public origin; development need not.");
        Check(SystemStatus.ForwardedHeaders(true, true).Status == "ok" && SystemStatus.ForwardedHeaders(true, false).Status == "bad" &&
              SystemStatus.ForwardedHeaders(false, false).Status == "ok", "Behind the proxy, forwarded headers must be on.");
        Check(SystemStatus.StorageMode(true) is { Status: "ok", Code: "managed-identity" } && SystemStatus.StorageMode(false).Code == "development",
            "Storage mode names how the site reaches storage.");

        Check(SystemStatus.Overall(["ok", "unknown"]) == "ok" && SystemStatus.Overall(["ok", "warn", "unknown"]) == "warn" &&
              SystemStatus.Overall(["warn", "bad", "ok"]) == "bad" && SystemStatus.Overall(["unknown"]) == "unknown" && SystemStatus.Overall([]) == "unknown",
            "The overall light is the worst known one.");
    }

    private static void Dependencies()
    {
        StorageResult Probe(long latency, string? failure = null) => new(Now, latency, failure, failure is null ? Now : null, failure is null ? null : Now);

        Check(SystemStatus.Storage(null) is { Status: "unknown", Code: "not-checked" }, "Storage that was never probed is unknown.");
        Check(SystemStatus.Storage(Probe(120)) is { Status: "ok", Code: "ok", LatencyMs: 120, Failure: null }, "A quick answer is fine.");
        Check(SystemStatus.Storage(Probe(499)).Status == "ok" && SystemStatus.Storage(Probe(500)) is { Status: "warn", Code: "slow" } &&
              SystemStatus.Storage(Probe(1999)).Status == "warn", "Half a second is slow.");
        Check(SystemStatus.Storage(Probe(2000)) is { Status: "bad", Code: "very-slow" }, "Two seconds is a problem.");
        Check(SystemStatus.Storage(Probe(3000, "timeout")) is { Status: "bad", Code: "timeout", Failure: "timeout" } &&
              SystemStatus.Storage(Probe(10, "denied")).Code == "denied" && SystemStatus.Storage(Probe(10, "unreachable")).Code == "unreachable",
            "A failed probe is a problem named by its fixed word, however quick.");
        Check(SystemStatus.Storage(Probe(10, "Server=tcp:db;Password=hunter2")) is { Code: "other", Failure: "other" }, "An unknown failure text becomes 'other'.");
        Check(SystemStatus.Storage(Probe(-5)).LatencyMs == 0, "A latency is never negative.");

        MailHealthSummary Mail(IEnumerable<MailQueueItem> queue, bool configured = true, MailMarks? marks = null) =>
            MailHealthSummary.Build(queue, marks ?? new(null, null, null), configured, 0, 6, Now);
        MailQueueItem Waiting(int minutes) => new(MailQueueState.Queued, Now.AddMinutes(-minutes));

        Check(SystemStatus.MailDependency(null, Now) is { Status: "unknown", Code: "unavailable" }, "Without the mail data the dependency is unknown, not green.");
        Check(SystemStatus.MailDependency(Mail([], configured: false), Now) is { Status: "unknown", Code: "not-configured" },
            "Mail that is not set up has nothing to depend on; the configuration line carries the verdict.");
        Check(SystemStatus.MailDependency(Mail([]), Now).Status == "ok", "A quiet healthy queue is fine.");
        Check(SystemStatus.MailDependency(Mail([Waiting(12)]), Now) is { Status: "warn", Code: "attention" }, "Delayed mail is a note.");
        Check(SystemStatus.MailDependency(Mail([Waiting(31)]), Now) is { Status: "bad", Code: "problem" } &&
              SystemStatus.MailDependency(Mail([new(MailQueueState.Failed, null)]), Now).Status == "bad", "Stuck or failed mail is a problem.");
        var sent = Now.AddMinutes(-20);
        var failed = SystemStatus.MailDependency(Mail([], marks: new(sent, Now.AddMinutes(-90), "auth")), Now);
        Check(failed.OkUtc == sent && failed.ErrorUtc == Now.AddMinutes(-90) && failed.Failure == "auth", "The last send and failure come from the mail health data.");
        Check(SystemStatus.MailDependency(Mail([], marks: new(null, Now.AddMinutes(-90), "me@example.test")), Now).Failure is null,
            "A failure reason that is not a fixed word is dropped.");

        var none = new AssistantMarks(null, null, null);
        Check(SystemStatus.Ai(false, none, Now).Status == "warn", "An assistant that is not configured is a note.");
        Check(SystemStatus.Ai(true, none, Now) is { Status: "unknown", Code: "no-calls" }, "A configured assistant nobody has used yet is unknown.");
        Check(SystemStatus.Ai(true, new(Now.AddMinutes(-1), null, null), Now) is { Status: "ok", Code: "ok" }, "A working assistant is fine.");
        var recentError = SystemStatus.Ai(true, new(Now.AddHours(-3), Now.AddMinutes(-5), "timeout"), Now);
        Check(recentError is { Status: "bad", Code: "error", Failure: "timeout" }, "A recent error after the last success is a problem.");
        Check(SystemStatus.Ai(true, new(null, Now.AddHours(-5), "busy"), Now).Status == "warn", "An old error with no success since is a note.");
        Check(SystemStatus.Ai(true, new(Now.AddMinutes(-1), Now.AddMinutes(-5), "timeout"), Now).Status == "ok", "A success after the error clears it.");
        Check(SystemStatus.Ai(true, new(null, Now, "https://u:p@host"), Now).Failure == "other", "An error text that is not a fixed word becomes 'other'.");
    }

    private static void Counters()
    {
        var metrics = new SystemMetrics(Now);
        Check(metrics.Counts() is { Requests: 0, ServerErrors: 0, RateLimited: 0, Connections: 0, Groups.Length: 0 } && metrics.Errors().Length == 0, "A fresh instance starts at zero.");

        metrics.RateLimited("hostmanage");
        metrics.RateLimited("reactions");
        metrics.RateLimited("reactions");
        metrics.RateLimited(null);
        metrics.RateLimited("not a policy!");
        var counts = metrics.Counts();
        Check(counts.RateLimited == 5 && counts.Groups.Select(group => (group.Group, group.Count)).SequenceEqual([("other", 2L), ("reactions", 2L), ("hostmanage", 1L)]),
            "Rejections are counted per policy, busiest first, and anything that is not a policy name goes under 'other'.");

        var wide = new SystemMetrics(Now);
        for (var index = 0; index < 100; index++) wide.RateLimited($"policy-{index}");
        var groups = wide.Counts().Groups;
        Check(groups.Length <= SystemMetrics.MaxGroups && wide.Counts().RateLimited == 100 && groups.Sum(group => group.Count) == 100,
            "The number of groups is bounded and no rejection is lost.");

        metrics.Disconnected();
        Check(metrics.Counts().Connections == 0, "A stray disconnect never takes the count below zero.");
        metrics.Connected();
        metrics.Connected();
        metrics.Disconnected();
        Check(metrics.Counts().Connections == 1, "Connections go up and down.");

        for (var index = 0; index < 50; index++) metrics.ServerError(Now.AddSeconds(index), "System.InvalidOperationException", 500, "/api/rooms/{code}/join");
        var errors = metrics.Errors();
        Check(errors.Length == SystemMetrics.MaxErrors && metrics.Counts().ServerErrors == 50, "The error list is a ring of 20 while the counter keeps counting.");
        Check(errors[0].AtUtc == Now.AddSeconds(49) && errors[^1].AtUtc == Now.AddSeconds(30), "The list holds the newest errors, newest first.");
        metrics.ServerError(Now, "Azure.RequestFailedException", 99, "/api/host/admin/system");
        Check(metrics.Errors()[0].Status == 500, "A status outside 5xx is stored as 500.");

        var busy = new SystemMetrics(Now);
        Parallel.For(0, 8, _ =>
        {
            for (var index = 0; index < 2_000; index++)
            {
                busy.Request();
                busy.RateLimited(index % 2 == 0 ? "join" : "vote");
                busy.ServerError(Now, "System.Exception", 500, "/x");
                busy.Connected();
                busy.Disconnected();
            }
        });
        var total = busy.Counts();
        Check(total is { Requests: 16_000, RateLimited: 16_000, ServerErrors: 16_000, Connections: 0 } && total.Groups.All(group => group.Count == 8_000),
            "Counters stay exact under parallel use.");
        Check(busy.Errors().Length == SystemMetrics.MaxErrors, "The ring stays bounded under parallel use.");
    }

    private static void Text()
    {
        Check(SystemText.Route("/api/rooms/{code}/join") == "/api/rooms/{code}/join" && SystemText.Route("/api/{**path}") == "/api/{**path}" &&
              SystemText.Route("/api/host/accounts/{name}") == "/api/host/accounts/{name}", "Route templates pass.");
        Check(SystemText.Route(null) == "unmatched" && SystemText.Route("") == "unmatched", "No endpoint means 'unmatched'.");
        Check(SystemText.Route("/api/rooms/ABCDEF/join?token=abc") == "other" && SystemText.Route("api/rooms") == "other" &&
              SystemText.Route("/api/x/me@example.test") == "other" && SystemText.Route("/" + new string('a', 130)) == "other",
            "A query string, an address or an over-long path is not a route template.");
        Check(SystemText.ExceptionType("System.InvalidOperationException") == "System.InvalidOperationException" &&
              SystemText.ExceptionType("System.Collections.Generic.List`1") == "System.Collections.Generic.List`1" &&
              SystemText.ExceptionType("Outer+Inner") == "Outer+Inner", "Type names pass.");
        Check(SystemText.ExceptionType("Failed for me@example.test") == "Unknown" && SystemText.ExceptionType(null) == "Unknown" &&
              SystemText.ExceptionType("Boom: Password=x") == "Unknown" && SystemText.ExceptionType(new string('A', 100)) == "Unknown", "Anything but a type name becomes 'Unknown'.");
        Check(SystemText.Group("hostmanage") == "hostmanage" && SystemText.Group("Host Manage") == "other" && SystemText.Group(new string('a', 33)) == "other",
            "Policy names are short lower-case words.");
        Check(SystemText.Commit(Commit + "\n") == Commit && SystemText.Commit("767D8FD") == "767d8fd" && SystemText.Commit("767d8f") is null &&
              SystemText.Commit("AccountKey=abc") is null && SystemText.Commit(null) is null && SystemText.Commit("<html>404</html>") is null,
            "Only a hex commit counts as a release.");
        Check(SystemText.Model("gpt-5-mini") == "gpt-5-mini" && SystemText.Model("a b") is null && SystemText.Model("x@y.z") is null && SystemText.Model(new string('a', 65)) is null,
            "Only a plain deployment name counts as a model.");
        Check(SystemText.EnvironmentName("Production") == "Production" && SystemText.EnvironmentName("a@b.c") == "unknown" && SystemText.EnvironmentName(null) == "unknown",
            "The environment name is a plain word.");
    }

    // Every secret-like value an environment could hold, fed to every place that takes text. None of it may reach the JSON.
    private static void Snapshot()
    {
        const string connection = "DefaultEndpointsProtocol=https;AccountName=acct;AccountKey=c2VjcmV0S2V5VmFsdWU=;EndpointSuffix=core.windows.net";
        const string key = "Zm9vYmFyU0VDUkVUa2V5MTIz";
        const string endpoint = "https://user:p4ssw0rd@contoso.openai.azure.com/?api-key=abc123";
        const string address = "visitor@example.test";
        var secrets = new[] { "AccountKey", key, "p4ssw0rd", "contoso", "api-key", "abc123", "visitor", "example.test", "acct", "DefaultEndpoints", "core.windows.net" };

        var metrics = new SystemMetrics(Now.AddHours(-26));
        metrics.ServerError(Now, connection, 500, "/api/x?token=" + key);
        metrics.ServerError(Now, address, 502, "/api/rooms/ABCDEF/join?code=" + endpoint);
        metrics.ServerError(Now.AddSeconds(1), "System.InvalidOperationException", 500, "/api/rooms/{code}/join");
        metrics.RateLimited(address);
        metrics.RateLimited(endpoint);
        metrics.RateLimited("hostmanage");
        metrics.Request();
        var marks = new MailMarks(null, Now.AddHours(-1), address);
        var mail = MailHealthSummary.Build([new(MailQueueState.Queued, Now.AddMinutes(-3))], marks, true, 2, 6, Now, endpoint);
        var storage = new StorageResult(Now, 40, "Failure: " + connection, null, Now);
        var input = new SystemInputs(Now, metrics.StartedUtc, true, address, true, connection, connection, Now.AddDays(-1), key + ";" + endpoint,
            true, endpoint, true, endpoint, true, false, true, true, storage, mail, new AssistantMarks(null, Now, endpoint), metrics.Counts(), 3, 7, metrics.Errors());
        var snapshot = SystemStatus.Build(input);
        var json = JsonSerializer.Serialize(snapshot, new JsonSerializerOptions(JsonSerializerDefaults.Web));

        foreach (var secret in secrets) Check(!json.Contains(secret, StringComparison.OrdinalIgnoreCase), $"The system JSON must not contain '{secret}'.");
        Check(!json.Contains('@') && !json.Contains("://") && !json.Contains('?') && !json.Contains(';') && !json.Contains('&'),
            "The system JSON has no address, URL, query or connection string punctuation.");
        using var document = JsonDocument.Parse(json);
        var odd = Strings(document.RootElement).Where(text => !Regex.IsMatch(text, @"^[A-Za-z0-9 ._:/{}\-+`*=]*$")).ToArray();
        Check(odd.Length == 0, "Every text in the system JSON is a plain word, name, time or template: " + string.Join(" | ", odd));

        Check(snapshot.Instance is { Release: null, ReleaseShort: null, DeployedUtc: null, Environment: "unknown", Runtime: null, Platform: "app-service" } &&
              snapshot.Instance.InstanceId is { Length: 8 } id && Regex.IsMatch(id, "^[0-9a-f]{8}$"),
            "A hostile release, environment and runtime are dropped; the instance id is a short hash, not the platform's value.");
        Check(snapshot.Config.Single(check => check.Key == "assistant").Detail is null && snapshot.Config.Single(check => check.Key == "mail") is { Code: "acs" or "test-transport", Detail: null },
            "A hostile model or transport name is never shown.");
        Check(snapshot.Errors.Length == 3 && snapshot.Errors[2].Type == "Unknown" && snapshot.Errors[2].Route == "other" &&
              snapshot.Errors[0] is { Type: "System.InvalidOperationException", Route: "/api/rooms/{code}/join", Status: 500 },
            "Errors keep their type and route only when those are clean.");
        Check(snapshot.Counters is { RateLimited: 3, Rooms: 3, Players: 7 } && snapshot.Counters.RateGroups.Any(group => group.Group == "other" && group.Count == 2),
            "Rejections under hostile names are counted under 'other'.");
        Check(snapshot.Dependencies.Single(dependency => dependency.Key == "storage") is { Status: "bad", Failure: "other" } &&
              snapshot.Dependencies.Single(dependency => dependency.Key == "ai") is { Failure: "other" } && snapshot.Overall == "bad",
            "Hostile failure texts become 'other' and the overall light still reflects the problem.");

        var clean = SystemStatus.Build(input with
        {
            EnvironmentName = "Production", Release = Commit, Runtime = ".NET 10.0.0", MailTransport = "acs", AssistantModel = "gpt-5-mini",
            Storage = new StorageResult(Now, 40, null, Now, null), Assistant = new AssistantMarks(Now, null, null), InstanceKey = null,
            Errors = [new(Now, "System.TimeoutException", 500, "/api/host/admin/system")], Mail = null,
        });
        Check(clean.Instance is { Release: Commit, ReleaseShort: "767d8fd", Environment: "Production", Runtime: ".NET 10.0.0", UptimeSeconds: 93_600, InstanceId: null } &&
              clean.Instance.DeployedUtc == Now.AddDays(-1), "A clean instance shows its release, environment, runtime and uptime.");
        Check(clean.Mail is null && clean.Dependencies.Single(dependency => dependency.Key == "mail") is { Status: "unknown", Code: "unavailable" },
            "Mail data that could not be read is reported as unavailable.");
        Check(clean.Config.Single(check => check.Key == "assistant").Detail == "gpt-5-mini", "A clean model name is shown.");
        Check(SystemStatus.Build(input with { Release = Commit, Now = Now, StartedUtc = Now.AddDays(1) }).Instance.UptimeSeconds == 0, "Uptime is never negative.");

        Check(snapshot.Backup is null && snapshot.Config.All(check => check.Key != "backup") &&
              SystemStatus.Build(input with { Backup = new(false, false, Now, Now, null, 1, [new("FriendsQuizGames", 1)], 35) }) is { Backup: null } off && off.Config.All(check => check.Key != "backup"),
            "A backup that is off adds nothing to the system snapshot.");
        var tableNames = new BackupTableCount[] { new("FriendsQuizGames", 7), new(connection, 5), new("FriendsQuiz@" + key, 9), new("FriendsQuizHosts", -3) };
        var backed = SystemStatus.Build(input with { Backup = new(true, false, Now.AddHours(-1), Now.AddHours(-1), endpoint, 21, tableNames, 35) });
        var backedJson = JsonSerializer.Serialize(backed, new JsonSerializerOptions(JsonSerializerDefaults.Web));
        foreach (var secret in secrets) Check(!backedJson.Contains(secret, StringComparison.OrdinalIgnoreCase), $"The backup status must not leak '{secret}'.");
        Check(backed.Backup is { Failure: "other", Rows: 7, RetentionDays: 35, Tables.Length: 2 } && backed.Backup.Tables.All(table => table.Table is "FriendsQuizGames" or "FriendsQuizHosts" && table.Rows >= 0) &&
              backed.Config.Single(check => check.Key == "backup") is { Status: "bad", Code: "failed", Detail: "other" } && backed.Overall == "bad",
            "Only app tables, clean numbers and a fixed failure word reach the snapshot, and a failed backup is a problem.");
        Check(Strings(JsonDocument.Parse(backedJson).RootElement).All(text => Regex.IsMatch(text, @"^[A-Za-z0-9 ._:/{}\-+`*=]*$")), "Every text in the snapshot with a backup is a plain word.");
    }

    private static IEnumerable<string> Strings(JsonElement element) => element.ValueKind switch
    {
        JsonValueKind.String => [element.GetString()!],
        JsonValueKind.Array => element.EnumerateArray().SelectMany(Strings),
        JsonValueKind.Object => element.EnumerateObject().SelectMany(property => Strings(property.Value)),
        _ => [],
    };

    private static void Check(bool condition, string message)
    {
        if (!condition) throw new InvalidOperationException(message);
    }
}

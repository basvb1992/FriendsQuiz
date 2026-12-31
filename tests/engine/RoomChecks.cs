using Azure;
using FriendsQuiz;

// Group commit of room changes, coalesced change notices and linked photo avatars.
internal static class RoomChecks
{
    public static async Task Run()
    {
        await GroupCommit();
        await OtherWritersAndFailures();
        await Notices();
        await Avatars();
    }

    private sealed record Row(string[] Items, int Version);

    private sealed class Storage
    {
        public Row Stored = new([], 1);
        public int Reads, Writes;
        public TaskCompletionSource Hold = Released();
        public Func<List<string>, Exception?> Fail = _ => null;

        public RoomWriter<Row, List<string>> Writer() => new(_ =>
        {
            Reads++;
            return Task.FromResult(Stored);
        }, row => [.. row.Items], async (_, row, state) =>
        {
            await Hold.Task;
            if (Fail(state) is { } error) throw error;
            if (row.Version != Stored.Version) throw new RequestFailedException(412, "stale");
            Writes++;
            return Stored = new([.. state], row.Version + 1);
        });

        public void External(params string[] items) => Stored = new(items, Stored.Version + 1);

        private static TaskCompletionSource Released()
        {
            var released = new TaskCompletionSource();
            released.SetResult();
            return released;
        }
    }

    private static Task Add(RoomWriter<Row, List<string>> writer, string item, CancellationToken ct = default) =>
        writer.Change("ABCDEF", items => items.Add(item), ct);

    private static async Task GroupCommit()
    {
        var storage = new Storage { Hold = new() };
        var writer = storage.Writer();
        var changes = Enumerable.Range(0, 40).Select(number => Add(writer, $"{number}")).ToArray();
        Check(changes.All(change => !change.IsCompleted), "No change may be acknowledged before it is stored.");
        storage.Hold.SetResult();
        await Task.WhenAll(changes);
        Check(storage.Stored.Items.Distinct().Count() == 40 && storage.Stored.Items.Length == 40, "No concurrent change may be lost or doubled.");
        Check(storage is { Writes: 2, Reads: 1 }, "Changes that arrive during a write share the next one, without a read.");

        storage = new() { Hold = new() };
        writer = storage.Writer();
        var first = Add(writer, "a");
        var refused = writer.Change("ABCDEF", items =>
        {
            items.Add("half");
            throw new GameError(409, "no");
        }, default);
        var kept = Add(writer, "b");
        using var cancelled = new CancellationTokenSource();
        var withdrawn = Add(writer, "withdrawn", cancelled.Token);
        cancelled.Cancel();
        storage.Hold.SetResult();
        await first;
        await kept;
        await Refused(409, refused);
        try
        {
            await withdrawn;
            throw new InvalidOperationException("A change withdrawn while waiting must not be acknowledged.");
        }
        catch (OperationCanceledException) { }
        Check(storage.Stored.Items.SequenceEqual(["a", "b"]), "A refused or withdrawn change must leave no trace and not affect the others.");

        storage = new() { Hold = new(), Fail = items => items.Count > 2 ? new GameError(409, "full") : null };
        writer = storage.Writer();
        var fits = new[] { Add(writer, "0"), Add(writer, "1") };
        var tooMany = new[] { Add(writer, "2"), Add(writer, "3") };
        storage.Hold.SetResult();
        await Task.WhenAll(fits);
        foreach (var change in tooMany) await Refused(409, change);
        Check(storage.Stored.Items.SequenceEqual(["0", "1"]), "When a batch does not fit, the changes that fit on their own are still stored.");
    }

    private static async Task OtherWritersAndFailures()
    {
        var storage = new Storage();
        var writer = storage.Writer();
        await Add(writer, "a");
        storage.External("a", "external");
        await Add(writer, "b");
        Check(storage.Stored.Items.SequenceEqual(["a", "external", "b"]), "A change by another writer must be kept.");

        storage.External("closed");
        await Add(writer, "c");
        storage.External("open");
        await Add(writer, "d");
        storage.External("closed");
        await writer.Change("ABCDEF", items => items.Add("e"), default);
        storage.External("open");
        await writer.Change("ABCDEF", items =>
        {
            if (items.Contains("closed")) throw new GameError(409, "closed");
            items.Add("f");
        }, default);
        Check(storage.Stored.Items.SequenceEqual(["open", "f"]), "A refusal based on an outdated copy must be checked against storage.");

        storage.Hold = new();
        storage.Fail = _ => new RequestFailedException(500, "down");
        var failing = new[] { Add(writer, "lost"), Add(writer, "lost too") };
        storage.Hold.SetResult();
        foreach (var change in failing)
        {
            try
            {
                await change;
                throw new InvalidOperationException("A change that was not stored must not be acknowledged.");
            }
            catch (RequestFailedException) { }
        }
        storage.Fail = _ => null;
        await Add(writer, "g");
        Check(storage.Stored.Items.SequenceEqual(["open", "f", "g"]), "The room keeps working after a failed write.");

        storage.Fail = _ => new RequestFailedException(412, "busy");
        await Refused(503, Add(writer, "never"));
    }

    private static async Task Notices()
    {
        var state = 0;
        var sent = new List<int>();
        int[] Sent() { lock (sent) return [.. sent]; }
        var notifier = new RoomNotifier(_ =>
        {
            lock (sent) sent.Add(Volatile.Read(ref state));
            return Task.CompletedTask;
        }, TimeSpan.FromMilliseconds(200));

        for (var change = 1; change <= 10; change++)
        {
            state = change;
            await notifier.Changed("ABCDEF");
        }
        Check(Sent().SequenceEqual([1]), "The first change is reported at once, the rest of a burst is not.");
        await Task.Delay(700);
        Check(Sent().SequenceEqual([1, 10]), "A burst ends with one notice after its last change.");

        state = 11;
        await notifier.Changed("ABCDEF");
        state = 12;
        await notifier.ChangedNow("ABCDEF");
        Check(Sent().SequenceEqual([1, 10, 11, 12]), "A host action is reported at once, also within a window.");
        state = 13;
        await notifier.Changed("ABCDEF");
        await Task.Delay(700);
        Check(Sent().SequenceEqual([1, 10, 11, 12, 13]), "A change right after a host action is not dropped.");
    }

    private static async Task Avatars()
    {
        var bytes = new byte[] { 1, 2, 3, 4 };
        var anna = Guid.NewGuid();
        var game = new Game("test", 120, false, false, "host", "screen");
        game.Join(new(anna, "Anna", "anna", "data:image/webp;base64," + Convert.ToBase64String(bytes)));
        game.Join(new(Guid.NewGuid(), "Bram", "bram", "mate-03"));
        var avatars = new RoomAvatars();
        var view = avatars.Link(game.View("ABCDEF", new(Audience.Screen), DateTimeOffset.UtcNow));
        var prefix = $"/api/rooms/ABCDEF/avatars/{anna:N}/";
        Check(view.Players[0].Avatar.StartsWith(prefix, StringComparison.Ordinal) && view.Players[1].Avatar == "mate-03",
            "A view links to photos and leaves ready-made avatars alone.");
        var hash = view.Players[0].Avatar[prefix.Length..];

        var reads = 0;
        Task<Game> Read()
        {
            reads++;
            return Task.FromResult(game);
        }
        var picture = await avatars.Find("ABCDEF", anna, hash, Read);
        Check(reads == 0 && picture.ContentType == "image/webp" && picture.Bytes.SequenceEqual(bytes), "A linked photo is served without reading the room.");
        var restarted = new RoomAvatars();
        Check((await restarted.Find("ABCDEF", anna, hash, Read)).Bytes.SequenceEqual(bytes) && reads == 1, "After a restart the photo comes from the room.");
        await Refused(404, restarted.Find("ABCDEF", anna, new string('0', 32), Read));
        await Refused(404, restarted.Find("ABCDEF", Guid.NewGuid(), hash, Read));
        reads = 0;
        avatars.Forget("ABCDEF");
        await avatars.Find("ABCDEF", anna, hash, Read);
        Check(reads == 1, "Photos of a deleted room are no longer kept.");
    }

    private static async Task Refused(int status, Task task)
    {
        try { await task; }
        catch (GameError error) when (error.Status == status) { return; }
        throw new InvalidOperationException($"Expected rejection {status}.");
    }

    private static void Check(bool condition, string message)
    {
        if (!condition) throw new InvalidOperationException(message);
    }
}

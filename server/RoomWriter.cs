using Azure;

namespace FriendsQuiz;

// Group commit for rooms. Changes to one room that arrive while its write is in flight share the next write, and a caller is
// answered only once the write holding its change has succeeded. The row that was last written is reused, so a change needs
// no read first; its ETag makes storage refuse the write when anyone else changed the room, after which the changes are
// applied again to a fresh read.
internal sealed class RoomWriter<TRow, TState>(
    Func<string, Task<TRow>> load,
    Func<TRow, TState> open,
    Func<string, TRow, TState, Task<TRow?>> save) where TRow : class
{
    private const int Attempts = 5;
    private static readonly TimeSpan Idle = TimeSpan.FromMinutes(5);
    private readonly Dictionary<string, Room> rooms = new(StringComparer.Ordinal);
    private long swept = Environment.TickCount64;

    // Queue and Writing are guarded by the lock on rooms; Row belongs to the single write loop of the room.
    private sealed class Room
    {
        public List<Pending> Queue = [];
        public bool Writing;
        public TRow? Row;
        public long Used;
    }

    private sealed class Pending(Action<TState> apply)
    {
        public Action<TState> Apply { get; } = apply;
        public TaskCompletionSource Done { get; } = new(TaskCreationOptions.RunContinuationsAsynchronously);
    }

    public async Task Change(string code, Action<TState> change, CancellationToken ct)
    {
        ct.ThrowIfCancellationRequested();
        var item = new Pending(change);
        Room? room;
        bool start;
        lock (rooms)
        {
            Sweep();
            if (!rooms.TryGetValue(code, out room)) rooms[code] = room = new();
            room.Queue.Add(item);
            start = !room.Writing;
            room.Writing = true;
        }
        if (start) _ = Drain(code, room);
        // A change that is not in a write yet can still be withdrawn; after that its outcome has to be awaited.
        await using var registration = ct.Register(() =>
        {
            lock (rooms)
                if (room.Queue.Remove(item)) item.Done.TrySetCanceled(ct);
        });
        await item.Done.Task;
    }

    // Drops the reused row of a room that no longer exists.
    public void Forget(string code)
    {
        lock (rooms)
            if (rooms.TryGetValue(code, out var room)) room.Row = null;
    }

    private async Task Drain(string code, Room room)
    {
        while (true)
        {
            List<Pending> batch;
            lock (rooms)
            {
                if (room.Queue.Count == 0)
                {
                    room.Writing = false;
                    room.Used = Environment.TickCount64;
                    return;
                }
                batch = room.Queue;
                room.Queue = [];
            }
            await Settle(code, room, batch);
        }
    }

    private async Task Settle(string code, Room room, List<Pending> batch)
    {
        try
        {
            await Commit(code, room, batch);
        }
        catch (Exception error)
        {
            room.Row = null;
            foreach (var item in batch) item.Done.TrySetException(error);
        }
    }

    private async Task Commit(string code, Room room, List<Pending> batch)
    {
        for (var attempt = 1; ;)
        {
            var reused = room.Row is not null;
            var row = room.Row ?? await load(code);
            // Preparing a write alters the row, so it is kept again only after a successful write.
            room.Row = null;
            var (state, refused) = Apply(row, batch);
            // The reused row may be behind another writer, so a refusal is only trusted on a fresh read.
            if (reused && refused.Count > 0) continue;
            if (refused.Count == batch.Count)
            {
                room.Row = row;
                Answer(batch, refused);
                return;
            }
            try
            {
                room.Row = await save(code, row, state);
            }
            catch (GameError) when (batch.Count > 1)
            {
                // The changes do not fit in the room together; take them one at a time so that those that fit still count.
                foreach (var item in batch) await Settle(code, room, [item]);
                return;
            }
            catch (RequestFailedException error) when (error.Status is 404 or 412)
            {
                if (reused) continue;
                if (attempt == Attempts) throw new GameError(503, "De kamer is druk. Probeer het opnieuw.");
                await Task.Delay(TimeSpan.FromMilliseconds(20 * attempt++));
                continue;
            }
            Answer(batch, refused);
            return;
        }
    }

    private (TState State, Dictionary<Pending, Exception> Refused) Apply(TRow row, List<Pending> batch)
    {
        var refused = new Dictionary<Pending, Exception>();
        while (true)
        {
            var state = open(row);
            var clean = true;
            foreach (var item in batch)
            {
                if (refused.ContainsKey(item)) continue;
                try
                {
                    item.Apply(state);
                }
                catch (Exception error)
                {
                    // A refused change may have altered part of the state, so start again without it.
                    refused[item] = error;
                    clean = false;
                    break;
                }
            }
            if (clean) return (state, refused);
        }
    }

    private static void Answer(List<Pending> batch, Dictionary<Pending, Exception> refused)
    {
        foreach (var item in batch)
            if (refused.TryGetValue(item, out var error)) item.Done.TrySetException(error);
            else item.Done.TrySetResult();
    }

    private void Sweep()
    {
        var now = Environment.TickCount64;
        if (now - swept < 60_000) return;
        swept = now;
        foreach (var code in rooms.Where(entry => !entry.Value.Writing && now - entry.Value.Used > Idle.TotalMilliseconds)
            .Select(entry => entry.Key).ToArray())
            rooms.Remove(code);
    }
}

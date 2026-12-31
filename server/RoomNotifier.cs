namespace FriendsQuiz;

// Every change notice makes all clients of a room fetch it again. The first notice goes out at once; further changes within
// the window are reported together when it ends, so the last change is never dropped.
internal sealed class RoomNotifier(Func<string, Task> send, TimeSpan window, Action<Exception>? failed = null)
{
    // A room with an open window; the value says whether it changed since the last notice.
    private readonly Dictionary<string, bool> windows = new(StringComparer.Ordinal);

    public Task Changed(string code)
    {
        lock (windows)
        {
            if (windows.ContainsKey(code))
            {
                windows[code] = true;
                return Task.CompletedTask;
            }
            windows[code] = false;
        }
        _ = Trail(code);
        return send(code);
    }

    // For host actions, which everyone should see straight away.
    public Task ChangedNow(string code)
    {
        bool open;
        lock (windows)
        {
            open = windows.ContainsKey(code);
            windows[code] = false;
        }
        if (!open) _ = Trail(code);
        return send(code);
    }

    private async Task Trail(string code)
    {
        while (true)
        {
            await Task.Delay(window);
            lock (windows)
            {
                if (!windows[code])
                {
                    windows.Remove(code);
                    return;
                }
                windows[code] = false;
            }
            try
            {
                await send(code);
            }
            catch (Exception error)
            {
                failed?.Invoke(error);
            }
        }
    }
}

namespace FriendsQuiz;

internal sealed class RoomPresence
{
    private readonly Lock _gate = new();
    private readonly Dictionary<string, Dictionary<string, Guid>> _rooms = [];

    public bool Connect(string room, string connectionId, Guid playerId)
    {
        lock (_gate)
        {
            if (!_rooms.TryGetValue(room, out var connections)) _rooms[room] = connections = [];
            var changed = !connections.ContainsValue(playerId);
            connections[connectionId] = playerId;
            return changed;
        }
    }

    public string[] Disconnect(string connectionId)
    {
        lock (_gate)
        {
            var changedRooms = new List<string>();
            foreach (var (room, connections) in _rooms)
                if (connections.Remove(connectionId, out var playerId) && !connections.ContainsValue(playerId)) changedRooms.Add(room);
            foreach (var room in changedRooms)
                if (_rooms[room].Count == 0) _rooms.Remove(room);
            return [.. changedRooms];
        }
    }

    public Guid[] Players(string room)
    {
        lock (_gate)
            return _rooms.TryGetValue(room, out var connections) ? connections.Values.Distinct().ToArray() : [];
    }

    // Rooms with at least one connected player, and the players in them (one per player, however many tabs they have open).
    public (int Rooms, int Players) Counts()
    {
        lock (_gate)
            return (_rooms.Count, _rooms.Values.Sum(connections => connections.Values.Distinct().Count()));
    }
}

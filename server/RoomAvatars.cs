using System.Collections.Concurrent;
using System.Security.Cryptography;
using System.Text;

namespace FriendsQuiz;

internal sealed record Picture(byte[] Bytes, string ContentType);

// Photo avatars make up most of a room view and never change, so views link to them. The address holds the player's random
// id and a hash of the photo: it cannot be guessed and is only given to those who see the room.
internal sealed class RoomAvatars
{
    private const int Capacity = 2000;
    private readonly ConcurrentDictionary<(string Code, Guid Player, string Hash), Picture> pictures = new();

    public GameView Link(GameView view) => view with
    {
        Players = Link(view.Code, view.Players),
        Answers = Link(view.Code, view.Answers),
    };

    public async Task<Picture> Find(string code, Guid player, string hash, Func<Task<Game>> read)
    {
        if (pictures.TryGetValue((code, player, hash), out var picture)) return picture;
        // Not linked since this process started, for example after a restart.
        var avatar = (await read()).Players.FirstOrDefault(member => member.Id == player)?.Avatar;
        if (avatar is null || !Photo(avatar) || Hash(avatar) != hash) throw new GameError(404, "Afbeelding niet gevonden.");
        return Keep((code, player, hash), avatar);
    }

    public void Forget(string code)
    {
        foreach (var key in pictures.Keys.Where(key => key.Code == code)) pictures.TryRemove(key, out _);
    }

    private PlayerOption[] Link(string code, PlayerOption[] options) => [.. options.Select(option =>
    {
        if (!Photo(option.Avatar)) return option;
        var key = (code, option.Id, Hash(option.Avatar));
        if (!pictures.ContainsKey(key)) Keep(key, option.Avatar);
        return option with { Avatar = $"/api/rooms/{code}/avatars/{option.Id:N}/{key.Item3}" };
    })];

    private static bool Photo(string avatar) => avatar.StartsWith("data:image/", StringComparison.Ordinal);

    private static string Hash(string avatar) =>
        Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(avatar)))[..32];

    private Picture Keep((string Code, Guid Player, string Hash) key, string avatar)
    {
        if (pictures.Count >= Capacity) pictures.Clear();
        var comma = avatar.IndexOf(',');
        var picture = new Picture(Convert.FromBase64String(avatar[(comma + 1)..]), avatar[5..avatar.IndexOf(';')]);
        pictures[key] = picture;
        return picture;
    }
}

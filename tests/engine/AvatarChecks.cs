using FriendsQuiz;

// A profile photo is a small JPEG or a plain lossy WebP without photo metadata, at most 128 pixels square and 3072 base64 characters.
internal static class AvatarChecks
{
    private const string JpegPrefix = "data:image/jpeg;base64,";
    private const string WebpPrefix = "data:image/webp;base64,";

    public static void Run()
    {
        Check(QuizRules.Avatar(null) == "star" && QuizRules.Avatar("mate-07") == "mate-07" && QuizRules.Avatar("heart") == "heart",
            "Ready-made avatars must stay valid.");

        var jpeg = JpegPrefix + Convert.ToBase64String(Jpeg(96, 96));
        Check(QuizRules.Avatar(jpeg) == jpeg, "A small plain JPEG is a valid profile photo.");
        var withProfile = JpegPrefix + Convert.ToBase64String(Jpeg(96, 96, Segment(0xe2, "ICC_PROFILE\0"u8.ToArray().Concat(new byte[40]).ToArray())));
        Check(QuizRules.Avatar(withProfile) == withProfile, "A color profile in a JPEG is allowed.");
        RejectAvatar(JpegPrefix + Convert.ToBase64String(Jpeg(96, 96, Segment(0xe1, "Exif\0\0"u8.ToArray().Concat(new byte[20]).ToArray()))),
            "A JPEG with EXIF metadata is refused.");
        RejectAvatar(JpegPrefix + Convert.ToBase64String(Jpeg(96, 96, Segment(0xfe, new byte[10]))), "A JPEG with a comment is refused.");
        RejectAvatar(JpegPrefix + Convert.ToBase64String(Jpeg(129, 96)), "A JPEG wider than 128 pixels is refused.");
        RejectAvatar(JpegPrefix + Convert.ToBase64String(Jpeg(96, 0)), "A JPEG without height is refused.");
        RejectAvatar(JpegPrefix + Convert.ToBase64String(Jpeg(96, 96))[..^1], "Base64 that is not canonical is refused.");

        var biggest = JpegPrefix + Convert.ToBase64String(Jpeg(128, 128, padding: 2304 - Jpeg(128, 128).Length));
        Check(biggest.Length == JpegPrefix.Length + 3072 && QuizRules.Avatar(biggest) == biggest, "A JPEG of 3072 base64 characters still fits.");
        RejectAvatar(JpegPrefix + Convert.ToBase64String(Jpeg(128, 128, padding: 2307 - Jpeg(128, 128).Length)), "A JPEG beyond 3072 base64 characters is refused.");

        var webp = WebpPrefix + Convert.ToBase64String(Webp(96, 96, 600));
        Check(QuizRules.Avatar(webp) == webp, "A plain lossy WebP is a valid profile photo.");
        var odd = WebpPrefix + Convert.ToBase64String(Webp(128, 1, 601));
        Check(QuizRules.Avatar(odd) == odd, "A WebP with an odd chunk size and its padding byte is valid.");
        var largest = WebpPrefix + Convert.ToBase64String(Webp(128, 128, 2304 - 20));
        Check(largest.Length == WebpPrefix.Length + 3072 && QuizRules.Avatar(largest) == largest, "A WebP of 3072 base64 characters still fits.");
        RejectAvatar(WebpPrefix + Convert.ToBase64String(Webp(128, 128, 2310 - 20)), "A WebP beyond 3072 base64 characters is refused.");
        RejectAvatar(WebpPrefix + Convert.ToBase64String(Webp(129, 96, 600)), "A WebP wider than 128 pixels is refused.");
        RejectAvatar(WebpPrefix + Convert.ToBase64String(Webp(96, 0, 600)), "A WebP without height is refused.");
        RejectAvatar(WebpPrefix + Convert.ToBase64String(Webp(96, 96, 600)[..^5]), "A truncated WebP is refused.");
        RejectAvatar(WebpPrefix + Convert.ToBase64String(Webp(96, 96, 600).Concat(Chunk("EXIF", new byte[20])).ToArray()), "A WebP with an EXIF chunk after the picture is refused.");
        RejectAvatar(WebpPrefix + Convert.ToBase64String(Wrap(Chunk("VP8X", new byte[10]), Chunk("ICCP", new byte[30]), Chunk("VP8 ", Frame(96, 96, 300)))),
            "A WebP with extended header and color profile chunks is refused; the client rebuilds it without.");
        RejectAvatar(WebpPrefix + Convert.ToBase64String(Wrap(Chunk("VP8L", Frame(96, 96, 300)))), "A lossless WebP is refused.");
        var wrongSize = Webp(96, 96, 600);
        wrongSize[4]++;
        RejectAvatar(WebpPrefix + Convert.ToBase64String(wrongSize), "A WebP whose RIFF size does not match is refused.");
        var wrongChunk = Webp(96, 96, 600);
        wrongChunk[16]--;
        RejectAvatar(WebpPrefix + Convert.ToBase64String(wrongChunk), "A WebP whose chunk size does not match is refused.");
        var inter = Webp(96, 96, 600);
        inter[20] |= 1;
        RejectAvatar(WebpPrefix + Convert.ToBase64String(inter), "A WebP that is not a key frame is refused.");
        var code = Webp(96, 96, 600);
        code[23] = 0;
        RejectAvatar(WebpPrefix + Convert.ToBase64String(code), "A WebP without the key frame start code is refused.");
        var padded = Webp(96, 96, 601);
        padded[^1] = 7;
        RejectAvatar(WebpPrefix + Convert.ToBase64String(padded), "A WebP with a padding byte that is not zero is refused.");
        RejectAvatar(JpegPrefix + Convert.ToBase64String(Webp(96, 96, 600)), "A WebP behind a JPEG header is refused.");
        RejectAvatar(WebpPrefix + Convert.ToBase64String(Jpeg(96, 96)), "A JPEG behind a WebP header is refused.");
        RejectAvatar("data:image/png;base64," + Convert.ToBase64String(Jpeg(96, 96)), "Other image types are refused.");
        RejectAvatar("data:image/svg+xml;base64," + Convert.ToBase64String(Webp(96, 96, 600)), "Other image types are refused.");

        MemoryPhotos();
    }

    // Saving a quiz removes camera and editor metadata from memory photos and leaves the picture itself as it was.
    private static void MemoryPhotos()
    {
        byte[] jfif = Segment(0xe0, [.. "JFIF\0"u8, 1, 1, 0, 0, 1, 0, 1, 0, 0]);
        byte[] profile = Segment(0xe2, [.. "ICC_PROFILE\0"u8, 1, 1, 9, 9]);
        byte[] frame = Segment(0xc0, [8, 0, 96, 0, 96, 1, 1, 0x11, 0]);
        byte[] scan = [.. Segment(0xda, [1, 1, 0, 0, 63, 0]), 1, 0xff, 0, 0xff, 0xd0, 2];
        byte[] clean = [0xff, 0xd8, .. jfif, .. profile, .. frame, .. scan, 0xff, 0xd9];
        byte[] tagged =
        [
            0xff, 0xd8, .. jfif, .. Segment(0xe1, [.. "Exif\0\0"u8, .. "52.37N 4.89E"u8]), .. profile,
            .. Segment(0xe1, [.. "http://ns.adobe.com/xap/1.0/\0<x:xmpmeta/>"u8]), .. Segment(0xed, [.. "Photoshop 3.0"u8]),
            .. Segment(0xfe, [.. "Sanne"u8]), .. frame, .. scan, 0xff, 0xd9,
            0xff, 0xd8, .. Segment(0xe1, [.. "Exif\0\0"u8, 1]), 0xff, 0xd9,
        ];
        Check(Stored(clean) == JpegPrefix + Convert.ToBase64String(clean), "A memory photo without metadata is stored unchanged.");
        Check(Stored(tagged) == JpegPrefix + Convert.ToBase64String(clean),
            "EXIF, XMP, other application blocks, comments and appended pictures are removed from a memory photo.");
        try { Stored([0xff, 0xd8, 0xff, 0xe1, 0x40, 0, 0xff, 0xd9]); }
        catch (GameError error) when (error.Status == 400) { return; }
        throw new InvalidOperationException("A memory photo that cannot be read is refused.");
    }

    private static string Stored(byte[] photo) => QuizRules.Validate(new("Foto", "party", false, false, false, false,
        [new("Ronde", "", 1, [new("Wie?", 30, false, false, ["Ja", "Nee"], [], "poll",
            Media: new("memory", JpegPrefix + Convert.ToBase64String(photo), "Herinnering"))])])).Rounds[0].Questions[0].Media!.Url;

    private static byte[] Segment(byte marker, byte[] data) =>
        [0xff, marker, (byte)((data.Length + 2) >> 8), (byte)(data.Length + 2), .. data];

    private static byte[] Jpeg(int width, int height, byte[]? extra = null, int padding = 0) =>
    [
        0xff, 0xd8, .. (extra ?? Array.Empty<byte>()),
        .. Segment(0xc0, [8, (byte)(height >> 8), (byte)height, (byte)(width >> 8), (byte)width, 1, 1, 0x11, 0]),
        .. Segment(0xda, [1, 1, 0, 0, 63, 0]),
        .. new byte[padding], 0xff, 0xd9,
    ];

    private static byte[] Chunk(string id, byte[] data) =>
        [.. System.Text.Encoding.ASCII.GetBytes(id), (byte)data.Length, (byte)(data.Length >> 8), (byte)(data.Length >> 16), 0, .. data, .. new byte[data.Length & 1]];

    private static byte[] Wrap(params byte[][] chunks)
    {
        var body = chunks.SelectMany(chunk => chunk).ToArray();
        var size = body.Length + 4;
        return [.. "RIFF"u8, (byte)size, (byte)(size >> 8), (byte)(size >> 16), (byte)(size >> 24), .. "WEBP"u8, .. body];
    }

    private static byte[] Frame(int width, int height, int length)
    {
        var firstPartition = Math.Max(1, length - 10);
        var tag = firstPartition << 5 | 1 << 4;
        var frame = new byte[length];
        byte[] head = [(byte)tag, (byte)(tag >> 8), (byte)(tag >> 16), 0x9d, 0x01, 0x2a, (byte)width, (byte)(width >> 8), (byte)height, (byte)(height >> 8)];
        head.CopyTo(frame, 0);
        return frame;
    }

    private static byte[] Webp(int width, int height, int length) => Wrap(Chunk("VP8 ", Frame(width, height, length)));

    private static void RejectAvatar(string value, string message)
    {
        try { QuizRules.Avatar(value); }
        catch (GameError error) when (error.Status == 400) { return; }
        throw new InvalidOperationException(message);
    }

    private static void Check(bool condition, string message)
    {
        if (!condition) throw new InvalidOperationException(message);
    }
}

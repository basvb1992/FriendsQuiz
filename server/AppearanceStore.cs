using System.Globalization;
using System.Text.Json;
using Azure;
using Azure.Data.Tables;

namespace FriendsQuiz;

internal sealed record Appearance(string Background, string Surface, string Text, string Muted,
    string Accent, string AccentText, string Border, string Font, int Radius, string Density)
{
    public static Appearance Default => new("#f7f4ef", "#ffffff", "#242424", "#5c5c5c",
        "#b11f4b", "#ffffff", "#dedede", "sans", 10, "comfortable");

    public void Validate()
    {
        foreach (var color in new[] { Background, Surface, Text, Muted, Accent, AccentText, Border })
            if (color is not { Length: 7 } || color[0] != '#' ||
                !color.Skip(1).All(Uri.IsHexDigit))
                throw new GameError(400, "Gebruik geldige kleuren in het formaat #RRGGBB.");
        if (Font is not ("sans" or "serif" or "rounded") || Radius is < 0 or > 24 ||
            Density is not ("comfortable" or "compact"))
            throw new GameError(400, "Kies een geldig lettertype, afronding en weergavedichtheid.");
        if (Contrast(Text, Background) < 4.5 || Contrast(Text, Surface) < 4.5 ||
            Contrast(Muted, Background) < 4.5 || Contrast(Muted, Surface) < 4.5 ||
            Contrast(Accent, AccentText) < 4.5 ||
            Contrast(Accent, Background) < 3 || Contrast(Accent, Surface) < 3)
            throw new GameError(400, "Vergroot het kleurcontrast: tekst minimaal 4,5:1 en accent minimaal 3:1.");
    }

    private static double Contrast(string first, string second)
    {
        static double Luminance(string color)
        {
            static double Channel(ReadOnlySpan<char> hex)
            {
                var channel = int.Parse(hex, NumberStyles.HexNumber, CultureInfo.InvariantCulture) / 255d;
                return channel <= 0.04045 ? channel / 12.92 : Math.Pow((channel + 0.055) / 1.055, 2.4);
            }
            return 0.2126 * Channel(color.AsSpan(1, 2)) + 0.7152 * Channel(color.AsSpan(3, 2)) +
                0.0722 * Channel(color.AsSpan(5, 2));
        }
        var a = Luminance(first);
        var b = Luminance(second);
        return (Math.Max(a, b) + 0.05) / (Math.Min(a, b) + 0.05);
    }
}

internal sealed record SavedAppearance(Appearance Settings, string Version);

internal sealed class AppearanceStore(TableClient table)
{
    public async Task<SavedAppearance> Read(CancellationToken ct)
    {
        var candidate = await table.GetEntityIfExistsAsync<TableEntity>("site", "appearance", cancellationToken: ct);
        if (!candidate.HasValue) return new(Appearance.Default, "new");
        var entity = candidate.Value ?? throw new InvalidDataException("Appearance entity is missing.");
        var settings = JsonSerializer.Deserialize<Appearance>(entity.GetString("Settings") ??
            throw new InvalidDataException("Appearance settings are missing.")) ??
            throw new InvalidDataException("Appearance settings are invalid.");
        settings.Validate();
        return new(settings, entity.ETag.ToString());
    }

    public async Task<SavedAppearance> Save(Appearance settings, string? version, CancellationToken ct)
    {
        settings.Validate();
        if (string.IsNullOrWhiteSpace(version) || version == "*" || version.Length > 128)
            throw new GameError(400, "Vernieuw de huisstijl voordat je wijzigingen opslaat.");
        var entity = new TableEntity("site", "appearance") { ["Settings"] = JsonSerializer.Serialize(settings) };
        Response response;
        try
        {
            if (version == "new") response = await table.AddEntityAsync(entity, ct);
            else response = await table.UpdateEntityAsync(entity, new ETag(version), TableUpdateMode.Replace, ct);
        }
        catch (RequestFailedException error) when (error.Status is 409 or 412)
        {
            throw new GameError(409, "De huisstijl is gewijzigd. Laad de nieuwste versie voordat je opslaat.");
        }
        return new(settings, (response.Headers.ETag ??
            throw new InvalidDataException("Appearance save did not return a version.")).ToString());
    }
}

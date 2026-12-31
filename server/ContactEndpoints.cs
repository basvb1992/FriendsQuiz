namespace FriendsQuiz;

// Public endpoints behind the "leave your address" forms and the links in the confirmation mail.
// Like every write, they need the same-origin header; none of them reveals whether an address is already known.
internal static class ContactEndpoints
{
    public static void Map(WebApplication app)
    {
        var group = app.MapGroup("/api/contacts").AddEndpointFilter(async (invocation, next) =>
        {
            HostEndpoints.RequireSameOriginRequest(invocation.HttpContext);
            return await next(invocation);
        });

        group.MapPost("", async (ContactRequest request, HostAccess access, ContactStore store, ContactMailer mailer,
            InvitationEmail email, CancellationToken ct) =>
        {
            SiteGate.RequireContact();
            // A filled hidden field means a script: answer like a success and store nothing.
            if (!string.IsNullOrEmpty(request.LeaveEmpty)) return Results.Ok(new ContactAnswer(true, Confirmation(email), null));
            var submission = ContactSubmission.Parse(request.Email, request.Language, request.Source, request.AccountInterest, request.Marketing);
            var saved = await store.Save(submission, ct);
            if (saved.Queued) mailer.Wake();
            // The token is only handed out while developing, so the tests can follow the link without a mailbox.
            return Results.Ok(new ContactAnswer(true, Confirmation(email), access.Development ? saved.Token : null));
        }).RequireRateLimiting("contact");

        group.MapPost("/confirm", async (ContactToken request, ContactStore store, CancellationToken ct) =>
        {
            var outcome = await store.Confirm(request.Token, ct);
            return Results.Ok(new { outcome = outcome switch
            {
                ConfirmOutcome.Confirmed => "confirmed",
                ConfirmOutcome.Already => "already",
                ConfirmOutcome.Expired => "expired",
                _ => "unavailable",
            } });
        }).RequireRateLimiting("contact");

        group.MapPost("/unsubscribe", async (ContactToken request, ContactStore store, CancellationToken ct) =>
        {
            await store.Unsubscribe(request.Token, ct);
            return Results.NoContent();
        }).RequireRateLimiting("contact");

        group.MapPost("/delete", async (ContactToken request, ContactStore store, CancellationToken ct) =>
        {
            await store.Erase(request.Token, ct);
            return Results.NoContent();
        }).RequireRateLimiting("contact");
    }

    // What the visitor is told about the mail that follows: both a news request and an account address get one. It follows the
    // server setup and never the stored state, so the answer cannot reveal whether an address was already known.
    private static string Confirmation(InvitationEmail email) => email.Enabled ? "email" : "unavailable";

    private sealed record ContactRequest(string? Email, string? Language, string? Source, bool AccountInterest, bool Marketing, string? LeaveEmpty);
    private sealed record ContactToken(string? Token);
    private sealed record ContactAnswer(bool Saved, string Confirmation, string? DevToken);
}

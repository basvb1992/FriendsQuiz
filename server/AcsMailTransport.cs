using Azure;
using Azure.Communication.Email;
using Azure.Identity;

namespace FriendsQuiz;

// Azure Communication Services Email (retires 2028-09-30). The only class that knows the Azure mail SDK.
internal sealed class AcsMailTransport : IMailTransport
{
    private readonly EmailClient _client;

    public AcsMailTransport(Uri endpoint)
    {
        var options = new EmailClientOptions();
        options.Retry.MaxRetries = 0;
        _client = new(endpoint, new ManagedIdentityCredential(ManagedIdentityId.SystemAssigned), options);
    }

    public string Name => MailTransports.Acs;

    public async Task<MailSendResult> SendAsync(MailMessage message, CancellationToken ct)
    {
        using var deadline = CancellationTokenSource.CreateLinkedTokenSource(ct);
        deadline.CancelAfter(TimeSpan.FromSeconds(25));
        var wait = message.WaitForDelivery ? WaitUntil.Completed : WaitUntil.Started;
        try
        {
            var email = new EmailMessage(message.Sender, message.Recipient, new EmailContent(message.Content.Subject) { PlainText = message.Content.PlainText });
            var operation = await _client.SendAsync(wait, email, deadline.Token);
            if (wait == WaitUntil.Started || operation.Value.Status == EmailSendStatus.Succeeded) return MailSendResult.Sent(operation.Id);
            return MailSendResult.Permanent("refused", $"send status {operation.Value.Status}");
        }
        catch (RequestFailedException error)
        {
            var diagnostic = $"status {error.Status}, error code {error.ErrorCode}";
            return error.Status switch
            {
                401 or 403 => MailSendResult.Permanent("auth", diagnostic),
                429 => MailSendResult.Transient("throttled", diagnostic),
                _ => MailSendResult.Transient("provider", diagnostic),
            };
        }
        catch (AuthenticationFailedException)
        {
            return MailSendResult.Transient("auth", "managed identity authentication failed");
        }
        catch (OperationCanceledException) when (!ct.IsCancellationRequested)
        {
            return MailSendResult.Transient("timeout", "send confirmation timed out");
        }
    }
}

using Ecom.Api.Common;
using MailKit.Net.Smtp;
using MailKit.Security;
using Microsoft.Extensions.Options;
using MimeKit;

namespace Ecom.Api.Features.Emails;

/// <summary>Where a finished message goes: SMTP when <c>Email:Smtp:Host</c> is set, the log otherwise; tests swap in a memory one.</summary>
public interface IEmailTransport
{
    Task SendAsync(MimeMessage m, CancellationToken ct);
}

/// <summary>Plain SMTP through MailKit (spec §10 item 5): each store brings its own provider. One connection per message (no queue in v1).</summary>
public class SmtpTransport(IOptions<EmailOptions> options) : IEmailTransport
{
    public async Task SendAsync(MimeMessage m, CancellationToken ct)
    {
        var o = options.Value.Smtp;
        using var smtp = new SmtpClient { Timeout = 15_000 };
        var tls = !o.UseTls ? SecureSocketOptions.None : o.Port == 465 ? SecureSocketOptions.SslOnConnect : SecureSocketOptions.StartTls;
        await smtp.ConnectAsync(o.Host!, o.Port, tls, ct);
        if (!string.IsNullOrEmpty(o.User)) await smtp.AuthenticateAsync(o.User, o.Password ?? "", ct);
        await smtp.SendAsync(m, ct);
        await smtp.DisconnectAsync(true, ct);
    }
}

/// <summary>No SMTP configured: the email is written to the log (recipient, subject and the text part).</summary>
public class LogTransport(ILogger<LogTransport> log) : IEmailTransport
{
    public Task SendAsync(MimeMessage m, CancellationToken ct)
    {
        log.LogInformation("Email (no Email:Smtp:Host set, so not sent) to {To}: {Subject}\n{Text}", m.To.ToString(), m.Subject, m.TextBody);
        return Task.CompletedTask;
    }
}

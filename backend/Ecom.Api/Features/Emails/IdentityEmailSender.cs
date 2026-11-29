using System.Net;
using Ecom.Api.Common;
using Ecom.Api.Data;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.Extensions.Options;

namespace Ecom.Api.Features.Emails;

/// <summary>
/// Identity's email hook (spec §7.2 "Emails"), so <c>/auth/*</c> needs no extra endpoints:
/// <list type="bullet">
/// <item>register sends Welcome; resend-confirmation and an email change send the same template titled "Confirm your email". Identity's
/// link points at the API, so only its <c>userId</c>, <c>code</c> (and <c>changedEmail</c>) are kept, on <c>Email:CustomerConfirmUrl</c>.</item>
/// <item><c>/auth/forgotPassword</c> sends PasswordReset (Identity only calls this for a confirmed email), linking to
/// <c>Email:StaffResetUrl</c> or <c>Email:CustomerResetUrl</c> with <c>?email=&amp;code=</c>.</item>
/// </list>
/// MapIdentityApi resolves this sender once, at startup, so it is a singleton that takes <see cref="Emails"/> from a fresh scope.
/// </summary>
public class IdentityEmailSender(IServiceScopeFactory scopes, IHttpContextAccessor http, IOptions<EmailOptions> email,
    IOptions<Common.StoreOptions> store, ILogger<IdentityEmailSender> log)
    : IEmailSender<AppUser>
{
    public Task SendConfirmationLinkAsync(AppUser user, string address, string confirmationLink) =>
        GuardAsync(EmailKeys.Welcome, address, () =>
        {
            // Identity passes the link HTML-encoded.
            var q = QueryHelpers.ParseQuery(new Uri(WebUtility.HtmlDecode(confirmationLink)).Query);
            (string, string)[] query = q.TryGetValue("changedEmail", out var changed)
                ? [("userId", q["userId"].ToString()), ("code", q["code"].ToString()), ("changedEmail", changed.ToString())]
                : [("userId", q["userId"].ToString()), ("code", q["code"].ToString())];
            var link = Emails.Link(email.Value.CustomerConfirmUrl, query);
            var register = http.HttpContext?.Request.Path.Value?.EndsWith("/register", StringComparison.OrdinalIgnoreCase) == true;
            return SendAsync(EmailKeys.Welcome, address, user, "confirm_link", link, register ? null : "Confirm your email");
        });

    public Task SendPasswordResetCodeAsync(AppUser user, string address, string resetCode) =>
        GuardAsync(EmailKeys.PasswordReset, address, () => SendAsync(EmailKeys.PasswordReset, address, user, "reset_link",
            Emails.Link(user.IsStaff ? email.Value.StaffResetUrl : email.Value.CustomerResetUrl, ("email", address), ("code", WebUtility.HtmlDecode(resetCode))),
            null));

    /// <summary>MapIdentityApi only uses the code variant above.</summary>
    public Task SendPasswordResetLinkAsync(AppUser user, string address, string resetLink) => Task.CompletedTask;

    /// <summary>The user row is already saved when Identity calls in, so nothing here may fail the request (register, forgotPassword).</summary>
    private async Task GuardAsync(string key, string to, Func<Task> send)
    {
        try { await send(); }
        catch (Exception ex) { log.LogError(ex, "Email {Key} to {To} was not sent", key, to); }
    }

    private async Task SendAsync(string key, string to, AppUser user, string linkName, string? link, string? subject)
    {
        await using var scope = scopes.CreateAsyncScope();
        var name = store.Value.Name;
        var values = new Dictionary<string, string>
        {
            ["customer_name"] = string.IsNullOrWhiteSpace(user.FullName) ? to : user.FullName, ["store_name"] = name, [linkName] = link ?? "",
        };
        await scope.ServiceProvider.GetRequiredService<Emails>().TrySendAsync(key, to, values, new EmailContext(name, link, Subject: subject));
    }
}

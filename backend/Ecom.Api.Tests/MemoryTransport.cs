using System.Collections.Concurrent;
using System.Net;
using System.Text.RegularExpressions;
using Ecom.Api.Features.Emails;
using MimeKit;

namespace Ecom.Api.Tests;

/// <summary>The tests' email transport: keeps every message; a hook per recipient can inspect a send or make it throw.</summary>
public sealed partial class MemoryTransport : IEmailTransport
{
    private readonly ConcurrentQueue<MimeMessage> _sent = new();
    private readonly ConcurrentDictionary<string, Func<MimeMessage, Task>> _hooks = new(StringComparer.OrdinalIgnoreCase);

    /// <summary>Runs <paramref name="hook"/> while a message to <paramref name="to"/> is being sent; a throw fails the send.</summary>
    public void OnSend(string to, Func<MimeMessage, Task> hook) => _hooks[to] = hook;

    public async Task SendAsync(MimeMessage m, CancellationToken ct)
    {
        foreach (var to in m.To.Mailboxes)
            if (_hooks.TryGetValue(to.Address, out var hook)) await hook(m);
        _sent.Enqueue(m);
    }

    public List<MimeMessage> To(string address) =>
        _sent.Where(m => m.To.Mailboxes.Any(x => string.Equals(x.Address, address, StringComparison.OrdinalIgnoreCase))).ToList();

    /// <summary>Every href in the HTML part, decoded.</summary>
    public static string[] Links(MimeMessage m) => Href().Matches(m.HtmlBody ?? "").Select(x => WebUtility.HtmlDecode(x.Groups[1].Value)).ToArray();

    [GeneratedRegex("href=\"([^\"]*)\"")]
    private static partial Regex Href();
}

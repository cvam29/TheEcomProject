using Ecom.Api.Data;
using Ecom.Api.Features.Emails;
using Microsoft.AspNetCore.Identity;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Hosting.Internal;
using Microsoft.Extensions.Logging;
using MimeKit;

namespace Ecom.Api.Tests;

/// <summary>Fix round 1: no silent log fallback outside Development, no secrets in the log, no throw after a commit.</summary>
[Collection("api")]
public class EmailSafetyTests(ApiFactory f)
{
    [Fact]
    public async Task Startup_Production_WithoutSmtpOrExplicitLog_Fails()
    {
        f.CreateClient().Dispose(); // Production doesn't migrate: let the default API create the schema first
        await using var v = f.Variant(new Dictionary<string, string?> { ["environment"] = "Production", ["Email:Transport"] = "" });
        var ex = Assert.ThrowsAny<Exception>(() => v.CreateClient());
        Assert.Contains("Email:Transport=Log", ex.ToString());
    }

    [Fact]
    public async Task Startup_Production_WithExplicitLog_Starts()
    {
        f.CreateClient().Dispose(); // Production doesn't migrate: let the default API create the schema first
        await using var v = f.Variant(new Dictionary<string, string?> { ["environment"] = "Production", ["Email:Transport"] = "log" });
        var res = await v.CreateClient().GetAsync("/health");
        Assert.Equal(System.Net.HttpStatusCode.OK, res.StatusCode);
    }

    private sealed class Captured : ILogger<LogTransport>
    {
        public readonly List<string> Lines = [];
        public IDisposable? BeginScope<TState>(TState state) where TState : notnull => null;
        public bool IsEnabled(LogLevel level) => true;
        public void Log<TState>(LogLevel level, EventId id, TState state, Exception? ex, Func<TState, Exception?, string> format) => Lines.Add(format(state, ex));
    }

    private static string Logged(string environment)
    {
        var log = new Captured();
        var m = new MimeMessage { Subject = "Reset your Store password" };
        m.To.Add(MailboxAddress.Parse("owner@demo.local"));
        m.Body = new TextPart("plain") { Text = "Choose a new password: https://admin.example.test/reset-password?email=x&code=SECRET-CODE" };
        new LogTransport(log, new HostingEnvironment { EnvironmentName = environment }).SendAsync(m, CancellationToken.None).GetAwaiter().GetResult();
        return Assert.Single(log.Lines);
    }

    [Fact]
    public void LogTransport_OutsideDevelopment_LogsNoBody()
    {
        foreach (var env in new[] { Environments.Production, Environments.Staging, "Test" })
        {
            var line = Logged(env);
            Assert.Contains("owner@demo.local", line);
            Assert.Contains("Reset your Store password", line);
            Assert.DoesNotContain("SECRET-CODE", line);
        }
        Assert.Contains("SECRET-CODE", Logged(Environments.Development)); // a developer without Mailpit can still click through
    }

    [Fact]
    public async Task ComposeFailure_IsSwallowed_NothingSent()
    {
        var to = $"broken-{Guid.NewGuid():N}@example.com";
        using var scope = f.Services.CreateScope();
        // An order whose content can't be built (no address): the send logs and returns instead of throwing into the committed action.
        await scope.ServiceProvider.GetRequiredService<Emails>().OrderAsync(EmailKeys.OrderConfirmation, new Order { Number = "1", Email = to, ShippingAddress = null! });
        // Identity's sender with a link it can't parse: same.
        await scope.ServiceProvider.GetRequiredService<IEmailSender<AppUser>>()
            .SendConfirmationLinkAsync(new AppUser { Email = to }, to, "not a url");
        Assert.Empty(f.Mail.To(to));
    }
}

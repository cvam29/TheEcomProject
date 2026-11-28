using System.Net;
using System.Security.Cryptography;
using System.Text;

namespace Ecom.Api.Auth;

/// <summary>
/// Every route except /health needs X-Api-Key == Api:Key. OpenAPI/Scalar are open in Development only.
/// On key-authenticated requests the caller's <c>X-Client-IP</c> (the shopper's or staff member's IP, forwarded by the
/// Next.js server) replaces the connection IP, so <c>Connection.RemoteIpAddress</c> is the client IP everywhere after this.
/// </summary>
public class ApiKeyMiddleware(RequestDelegate next, IConfiguration config, IHostEnvironment env, ILogger<ApiKeyMiddleware> log)
{
    private readonly bool _revealClientIp = env.IsEnvironment("Test") || env.IsEnvironment("E2E");

    public async Task InvokeAsync(HttpContext ctx)
    {
        var path = ctx.Request.Path;
        var open = path.StartsWithSegments("/health")
            || (env.IsDevelopment() && (path.StartsWithSegments("/openapi") || path.StartsWithSegments("/scalar")));
        var keyed = KeyMatches(config["Api:Key"], ctx.Request.Headers["X-Api-Key"].ToString());
        if (!open && !keyed)
        {
            await Results.Problem(statusCode: StatusCodes.Status401Unauthorized, title: "Invalid or missing API key")
                .ExecuteAsync(ctx);
            return;
        }

        if (keyed && IPAddress.TryParse(ctx.Request.Headers["X-Client-IP"].ToString(), out var clientIp))
            ctx.Connection.RemoteIpAddress = clientIp;
        log.LogDebug("Client IP {ClientIp} for {Method} {Path}", ctx.Connection.RemoteIpAddress, ctx.Request.Method, path);
        if (_revealClientIp) ctx.Response.Headers["X-Seen-Client-IP"] = ctx.Connection.RemoteIpAddress?.ToString() ?? "";

        await next(ctx);
    }

    // Constant time; FixedTimeEquals returns false on a length mismatch.
    private static bool KeyMatches(string? expected, string actual) =>
        !string.IsNullOrEmpty(expected)
        && CryptographicOperations.FixedTimeEquals(Encoding.UTF8.GetBytes(expected), Encoding.UTF8.GetBytes(actual));
}

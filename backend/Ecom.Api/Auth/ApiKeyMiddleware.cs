using System.Security.Cryptography;
using System.Text;

namespace Ecom.Api.Auth;

/// <summary>Every route except /health needs X-Api-Key == Api:Key. OpenAPI/Scalar are open in Development only.</summary>
public class ApiKeyMiddleware(RequestDelegate next, IConfiguration config, IHostEnvironment env)
{
    public async Task InvokeAsync(HttpContext ctx)
    {
        var path = ctx.Request.Path;
        var open = path.StartsWithSegments("/health")
            || (env.IsDevelopment() && (path.StartsWithSegments("/openapi") || path.StartsWithSegments("/scalar")));
        if (!open && !KeyMatches(config["Api:Key"], ctx.Request.Headers["X-Api-Key"].ToString()))
        {
            await Results.Problem(statusCode: StatusCodes.Status401Unauthorized, title: "Invalid or missing API key")
                .ExecuteAsync(ctx);
            return;
        }
        await next(ctx);
    }

    // Constant time; FixedTimeEquals returns false on a length mismatch.
    private static bool KeyMatches(string? expected, string actual) =>
        !string.IsNullOrEmpty(expected)
        && CryptographicOperations.FixedTimeEquals(Encoding.UTF8.GetBytes(expected), Encoding.UTF8.GetBytes(actual));
}

namespace Ecom.Api.Auth;

/// <summary>Every route except /health needs X-Api-Key == Api:Key. OpenAPI/Scalar are open in Development only.</summary>
public class ApiKeyMiddleware(RequestDelegate next, IConfiguration config, IHostEnvironment env)
{
    public async Task InvokeAsync(HttpContext ctx)
    {
        var path = ctx.Request.Path;
        var open = path.StartsWithSegments("/health")
            || (env.IsDevelopment() && (path.StartsWithSegments("/openapi") || path.StartsWithSegments("/scalar")));
        var key = config["Api:Key"];
        if (!open && (string.IsNullOrEmpty(key) || ctx.Request.Headers["X-Api-Key"] != key))
        {
            await Results.Problem(statusCode: StatusCodes.Status401Unauthorized, title: "Invalid or missing API key")
                .ExecuteAsync(ctx);
            return;
        }
        await next(ctx);
    }
}

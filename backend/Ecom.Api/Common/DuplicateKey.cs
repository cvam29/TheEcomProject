using Microsoft.AspNetCore.Diagnostics;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace Ecom.Api.Common;

/// <summary>
/// The one place a Postgres unique violation (23505) becomes 409 <c>{ code: "duplicate", field }</c>, so two requests
/// racing for the same slug/SKU/code/name get a conflict instead of a 500. Handlers still pre-check for a friendly message.
/// </summary>
public class DuplicateKey(IProblemDetailsService problems, ILogger<DuplicateKey> log) : IExceptionHandler
{
    public async ValueTask<bool> TryHandleAsync(HttpContext ctx, Exception ex, CancellationToken ct)
    {
        if ((ex as PostgresException ?? ex.InnerException as PostgresException) is not { SqlState: PostgresErrorCodes.UniqueViolation } pg)
            return false;
        var field = Field(pg.ConstraintName);
        log.LogWarning("Unique violation on {Constraint} ({Field}) -> 409", pg.ConstraintName, field);
        ctx.Response.StatusCode = StatusCodes.Status409Conflict;
        return await problems.TryWriteAsync(new ProblemDetailsContext
        {
            HttpContext = ctx,
            ProblemDetails =
            {
                Status = StatusCodes.Status409Conflict,
                Title = field is null ? "This already exists" : $"This {field} is already in use",
                Extensions = { ["code"] = "duplicate", ["field"] = field },
            },
        });
    }

    /// <summary>The request field behind a unique index: EF's <c>IX_Table_Column</c> gives "column"; Identity's own indexes are named.</summary>
    public static string? Field(string? constraint) => constraint switch
    {
        null => null,
        "RoleNameIndex" => "name",
        "UserNameIndex" => "email", // user names are emails here
        _ when constraint.StartsWith("IX_") && constraint.LastIndexOf('_') is var i and > 2
            => char.ToLowerInvariant(constraint[i + 1]) + constraint[(i + 2)..],
        _ => null, // a constraint we cannot map to a request field
    };
}

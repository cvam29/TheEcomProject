namespace Ecom.Api.Common;

public static class Problems
{
    /// <summary>409 for a business-rule conflict; <paramref name="code"/> is machine-readable.</summary>
    public static IResult Conflict(string code, string title) =>
        Results.Problem(statusCode: StatusCodes.Status409Conflict, title: title,
            extensions: new Dictionary<string, object?> { ["code"] = code });

    public static IResult Duplicate(string field, string title) =>
        Results.Problem(statusCode: StatusCodes.Status409Conflict, title: title,
            extensions: new Dictionary<string, object?> { ["code"] = "duplicate", ["field"] = field });

    public static IResult Invalid(string field, string message) =>
        Results.ValidationProblem(new Dictionary<string, string[]> { [field] = [message] });
}

namespace Ecom.Api.Common;

public record Paged<T>(IReadOnlyList<T> Items, int Total, int Page, int PageSize);

public static class Paging
{
    /// <summary>page is 1-based (default 1); pageSize defaults to 20, max 100.</summary>
    public static (int Page, int PageSize) Clamp(int? page, int? pageSize) =>
        (Math.Max(page ?? 1, 1), Math.Clamp(pageSize ?? 20, 1, 100));
}

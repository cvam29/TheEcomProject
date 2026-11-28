namespace Ecom.Api.Common;

public record Paged<T>(IReadOnlyList<T> Items, int Total, int Page, int PageSize);

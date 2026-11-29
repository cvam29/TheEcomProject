using System.Globalization;
using System.Linq.Expressions;
using System.Text.Json.Nodes;
using Ecom.Api.Data;
using Microsoft.EntityFrameworkCore;

namespace Ecom.Api.Features.Catalog;

public record Result<T>(T? Value, string? Error)
{
    public bool IsOk => Error is null;
}

/// <summary>Server-side function (see the CatalogSearch migration): the jsonb value at <paramref name="key"/> as a number, null when absent or not a number.</summary>
public static class AttrSql
{
    public static decimal? Num(JsonObject attributes, string key) => throw new NotSupportedException("Only usable inside a query");
}

public static class AttributeFilter
{
    /// <summary>
    /// Narrows <paramref name="q"/> by <c>attr[key]=value</c> filters. Only keys in <paramref name="publicFilterable"/> are accepted, so a private,
    /// non-filterable or unknown key is an error (never a query). Values of one key are OR'd, different keys AND'd.
    /// Select/Text/Bool match exactly; Number takes <c>a..b</c> (inclusive, either end optional) or an exact value.
    /// </summary>
    public static Result<IQueryable<Product>> Apply(IQueryable<Product> q, IDictionary<string, string[]> attrs, IReadOnlyList<AttributeDefinition> publicFilterable)
    {
        var byKey = publicFilterable.ToDictionary(d => d.Key);
        foreach (var (key, values) in attrs)
        {
            if (!byKey.TryGetValue(key, out var def)) return Fail($"'{key}' is not a filterable attribute");
            if (values.Length == 0) return Fail($"attr[{key}] needs a value");
            Expression<Func<Product, bool>>? any = null;
            foreach (var raw in values)
            {
                var (pred, error) = One(def, raw?.Trim() ?? "");
                if (error is not null) return Fail(error);
                any = any is null ? pred : Or(any, pred!);
            }
            q = q.Where(any!);
        }
        return new(q, null);
    }

    private static Result<IQueryable<Product>> Fail(string error) => new(null, error);

    private static (Expression<Func<Product, bool>>? Pred, string? Error) One(AttributeDefinition def, string raw)
    {
        var key = def.Key;
        var bad = $"'{raw}' is not a valid value for attr[{key}] ({def.Kind})";
        if (raw.Length == 0) return (null, bad);
        switch (def.Kind)
        {
            case AttributeKind.Number:
                var parts = raw.Split("..");
                if (parts.Length > 2) return (null, bad);
                if (parts.Length == 1) return Num(raw, out var exact) ? (p => AttrSql.Num(p.Attributes, key) == exact, null) : (null, bad);
                decimal lo = 0, hi = 0;
                bool hasLo = parts[0].Length > 0, hasHi = parts[1].Length > 0;
                if (!hasLo && !hasHi) return (null, bad);
                if ((hasLo && !Num(parts[0], out lo)) || (hasHi && !Num(parts[1], out hi))) return (null, bad);
                if (hasLo && hasHi) return (p => AttrSql.Num(p.Attributes, key) >= lo && AttrSql.Num(p.Attributes, key) <= hi, null);
                return hasLo ? (p => AttrSql.Num(p.Attributes, key) >= lo, null) : (p => AttrSql.Num(p.Attributes, key) <= hi, null);
            case AttributeKind.Bool:
                if (!bool.TryParse(raw, out var b)) return (null, bad);
                var jb = new JsonObject { [key] = b };
                return (p => EF.Functions.JsonContains(p.Attributes, jb), null);
            default: // Select, Text: exact, case-sensitive; a value outside the options simply matches nothing
                var js = new JsonObject { [key] = raw };
                return (p => EF.Functions.JsonContains(p.Attributes, js), null);
        }
    }

    private static bool Num(string s, out decimal d) =>
        decimal.TryParse(s, NumberStyles.Float, CultureInfo.InvariantCulture, out d);

    private static Expression<Func<Product, bool>> Or(Expression<Func<Product, bool>> a, Expression<Func<Product, bool>> b) =>
        Expression.Lambda<Func<Product, bool>>(Expression.OrElse(a.Body, new Swap(b.Parameters[0], a.Parameters[0]).Visit(b.Body)), a.Parameters);

    private sealed class Swap(ParameterExpression from, ParameterExpression to) : ExpressionVisitor
    {
        protected override Expression VisitParameter(ParameterExpression node) => node == from ? to : base.VisitParameter(node);
    }
}

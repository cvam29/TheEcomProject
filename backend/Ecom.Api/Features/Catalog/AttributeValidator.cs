using System.Text.Json;
using System.Text.Json.Nodes;
using Ecom.Api.Data;

namespace Ecom.Api.Features.Catalog;

public static class AttributeValidator
{
    /// <summary>Errors for unknown keys, values of the wrong kind and Select values outside the options. Null values count as unset.</summary>
    public static IReadOnlyList<string> Validate(JsonObject attrs, IReadOnlyList<AttributeDefinition> typeDefs)
    {
        var errors = new List<string>();
        foreach (var (key, node) in attrs)
        {
            var def = typeDefs.FirstOrDefault(d => d.Key == key);
            if (def is null) { errors.Add($"'{key}' is not an attribute of this product type"); continue; }
            if (node is null) continue;
            var kind = (node as JsonValue)?.GetValueKind();
            string? text = kind == JsonValueKind.String ? node.GetValue<string>() : null;
            var ok = def.Kind switch
            {
                AttributeKind.Text => text is not null,
                AttributeKind.Number => kind == JsonValueKind.Number,
                AttributeKind.Bool => kind is JsonValueKind.True or JsonValueKind.False,
                AttributeKind.Select => text is not null && def.Options.Contains(text),
                _ => false,
            };
            if (!ok) errors.Add(def.Kind == AttributeKind.Select && text is not null
                ? $"'{key}' must be one of: {string.Join(", ", def.Options)}"
                : $"'{key}' must be a {def.Kind.ToString().ToLowerInvariant()} value");
        }
        return errors;
    }
}

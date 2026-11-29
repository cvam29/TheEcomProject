using System.Text.Json.Serialization;

namespace Ecom.Api.Data;

[JsonConverter(typeof(JsonStringEnumConverter))]
public enum AttributeKind { Text, Number, Select, Bool }

public class AttributeDefinition
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid ProductTypeId { get; set; }
    public string Key { get; set; } = "";
    public string Label { get; set; } = "";
    public AttributeKind Kind { get; set; }
    public string[] Options { get; set; } = [];
    public bool IsFilterable { get; set; }
    public bool IsPublic { get; set; } = true;
    public int SortOrder { get; set; }
}

namespace Ecom.Api.Data;

public class ProductType
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    /// <summary>Unique, case-insensitive (citext column).</summary>
    public string Name { get; set; } = "";
    public List<AttributeDefinition> Attributes { get; set; } = [];
}

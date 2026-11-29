namespace Ecom.Api.Data;

public class Collection
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public string Name { get; set; } = "";
    public string Slug { get; set; } = "";
    public string? Description { get; set; }
    public string? ImageUrl { get; set; }
    public bool IsActive { get; set; } = true;
    public List<CollectionProduct> Products { get; set; } = [];
}

public class CollectionProduct
{
    public Guid CollectionId { get; set; }
    public Guid ProductId { get; set; }
    public int SortOrder { get; set; }
}

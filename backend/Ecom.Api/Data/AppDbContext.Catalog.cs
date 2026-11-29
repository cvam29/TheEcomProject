using Microsoft.EntityFrameworkCore;

namespace Ecom.Api.Data;

public partial class AppDbContext
{
    public DbSet<Category> Categories => Set<Category>();
    public DbSet<ProductType> ProductTypes => Set<ProductType>();
    public DbSet<AttributeDefinition> AttributeDefinitions => Set<AttributeDefinition>();

    private static void OnModelCreatingCatalog(ModelBuilder b)
    {
        b.HasPostgresExtension("citext");
        b.Entity<Category>(e =>
        {
            e.Property(x => x.Name).HasMaxLength(200);
            e.Property(x => x.Slug).HasMaxLength(200);
            e.Property(x => x.ImageUrl).HasMaxLength(2000);
            e.HasIndex(x => x.Slug).IsUnique();
            e.HasOne<Category>().WithMany().HasForeignKey(x => x.ParentId).OnDelete(DeleteBehavior.Restrict);
        });
        b.Entity<ProductType>(e =>
        {
            e.Property(x => x.Name).HasMaxLength(100).HasColumnType("citext");
            e.HasIndex(x => x.Name).IsUnique();
            e.HasMany(x => x.Attributes).WithOne().HasForeignKey(x => x.ProductTypeId).OnDelete(DeleteBehavior.Cascade);
        });
        b.Entity<AttributeDefinition>(e =>
        {
            e.Property(x => x.Key).HasMaxLength(50);
            e.Property(x => x.Label).HasMaxLength(100);
            e.Property(x => x.Kind).HasConversion<string>().HasMaxLength(20);
            e.HasIndex(x => new { x.ProductTypeId, x.Key }).IsUnique();
        });
    }
}

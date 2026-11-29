using System.Text.Json.Nodes;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.ChangeTracking;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Ecom.Api.Data;

public partial class AppDbContext
{
    public DbSet<Product> Products => Set<Product>();
    public DbSet<ProductVariant> ProductVariants => Set<ProductVariant>();

    private static void OnModelCreatingProducts(ModelBuilder b)
    {
        b.HasPostgresExtension("pg_trgm"); // Azure Postgres must allow-list it (azure.extensions)
        b.HasDbFunction(typeof(Features.Catalog.AttrSql).GetMethod(nameof(Features.Catalog.AttrSql.Num))!).HasName("attr_num").HasParameter("attributes").HasStoreType("jsonb"); // created by the CatalogSearch migration
        b.Entity<Product>(e =>
        {
            e.HasIndex(x => x.Name).HasMethod("gin").HasOperators("gin_trgm_ops").HasDatabaseName("IX_Products_Name_trgm"); // store search: ILIKE '%q%'

            e.Property(x => x.Id).ValueGeneratedNever();
            e.Property(x => x.Name).HasMaxLength(200);
            e.Property(x => x.Slug).HasMaxLength(200);
            e.Property(x => x.Status).HasConversion<string>().HasMaxLength(20);
            e.Property(x => x.HsnCode).HasMaxLength(8);
            e.Property(x => x.GstRate).HasColumnType("numeric(5,2)");
            Json(e.Property(x => x.Attributes));
            e.HasIndex(x => x.Slug).IsUnique();
            e.HasIndex(x => x.Attributes).HasMethod("gin"); // spec 7.2: attribute filters
            e.HasIndex(x => x.ProductTypeId);
            e.HasIndex(x => x.CategoryId);
            e.HasOne<ProductType>().WithMany().HasForeignKey(x => x.ProductTypeId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne<Category>().WithMany().HasForeignKey(x => x.CategoryId).OnDelete(DeleteBehavior.Restrict);
            e.HasMany(x => x.Variants).WithOne().HasForeignKey(x => x.ProductId).OnDelete(DeleteBehavior.Cascade);
        });
        b.Entity<ProductVariant>(e =>
        {
            e.Property(x => x.Id).ValueGeneratedNever();
            e.Property(x => x.Sku).HasMaxLength(100);
            e.Property(x => x.Name).HasMaxLength(200);
            e.Property(x => x.Price).HasColumnType("numeric(12,2)");
            e.Property(x => x.CompareAtPrice).HasColumnType("numeric(12,2)");
            Json(e.Property(x => x.Options));
            e.Property(x => x.Version).IsRowVersion(); // uint maps to xmin
            e.HasIndex(x => x.Sku).IsUnique();
        });
    }

    private static void Json(PropertyBuilder<JsonObject> p) =>
        p.HasConversion(v => v.ToJsonString(null), s => (JsonObject)JsonNode.Parse(s)!,
            new ValueComparer<JsonObject>((a, c) => a!.ToJsonString(null) == c!.ToJsonString(null),
                a => a.ToJsonString(null).GetHashCode(), a => (JsonObject)a.DeepClone()))
         .HasColumnType("jsonb");
}

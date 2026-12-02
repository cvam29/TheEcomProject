using Microsoft.EntityFrameworkCore;

namespace Ecom.Api.Data;

public partial class AppDbContext
{
    public DbSet<Review> Reviews => Set<Review>();

    private static void OnModelCreatingReviews(ModelBuilder b)
    {
        b.Entity<Review>(e =>
        {
            e.Property(x => x.Id).ValueGeneratedNever();
            e.Property(x => x.Email).HasMaxLength(320);
            e.Property(x => x.DisplayName).HasMaxLength(200);
            e.Property(x => x.Body).HasMaxLength(2000);
            e.HasIndex(x => new { x.ProductId, x.Email }).IsUnique();
            e.HasIndex(x => new { x.ProductId, x.CreatedAt });
            e.HasIndex(x => x.CreatedAt);
            e.HasOne<Product>().WithMany().HasForeignKey(x => x.ProductId).OnDelete(DeleteBehavior.Cascade);
            e.HasOne<Order>().WithMany().HasForeignKey(x => x.OrderId).OnDelete(DeleteBehavior.Restrict);
            e.ToTable(t => t.HasCheckConstraint("CK_Reviews_Rating", "\"Rating\" BETWEEN 1 AND 5"));
        });
    }
}

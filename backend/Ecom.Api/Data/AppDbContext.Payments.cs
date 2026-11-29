using Microsoft.EntityFrameworkCore;

namespace Ecom.Api.Data;

public partial class AppDbContext
{
    public DbSet<OrderPayment> OrderPayments => Set<OrderPayment>();

    private static void OnModelCreatingPayments(ModelBuilder b) =>
        b.Entity<OrderPayment>(e =>
        {
            e.ToTable(t => t.HasCheckConstraint("CK_OrderPayments_Amount", "\"Amount\" > 0"));
            e.Property(x => x.Id).ValueGeneratedNever();
            e.Property(x => x.Kind).HasConversion<string>().HasMaxLength(20);
            e.Property(x => x.Result).HasConversion<string>().HasMaxLength(20);
            e.Property(x => x.Method).HasMaxLength(50);
            e.Property(x => x.Amount).HasColumnType("numeric(12,2)");
            e.Property(x => x.Reference).HasMaxLength(200);
            e.Property(x => x.Note).HasMaxLength(1000);
            e.HasIndex(x => x.OrderId);
            e.HasOne<Order>().WithMany().HasForeignKey(x => x.OrderId).OnDelete(DeleteBehavior.Cascade);
            e.HasOne<AppUser>().WithMany().HasForeignKey(x => x.RecordedByUserId).OnDelete(DeleteBehavior.Restrict);
        });
}

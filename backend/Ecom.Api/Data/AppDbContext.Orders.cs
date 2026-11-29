using System.Text.Json;
using Microsoft.EntityFrameworkCore;

namespace Ecom.Api.Data;

public partial class AppDbContext
{
    public DbSet<Order> Orders => Set<Order>();
    public DbSet<OrderLine> OrderLines => Set<OrderLine>();
    public DbSet<OrderEvent> OrderEvents => Set<OrderEvent>();
    public DbSet<CustomerAddress> CustomerAddresses => Set<CustomerAddress>();

    public const string OrderNumberSequence = "order_numbers";
    private static readonly JsonSerializerOptions AddressJson = new(JsonSerializerDefaults.Web);

    private static void OnModelCreatingOrders(ModelBuilder b)
    {
        b.HasSequence<long>(OrderNumberSequence).StartsAt(1001);
        b.Entity<Order>(e =>
        {
            e.Property(x => x.Id).ValueGeneratedNever();
            e.Property(x => x.Number).HasMaxLength(20);
            e.HasIndex(x => x.Number).IsUnique();
            e.Property(x => x.Email).HasMaxLength(256);
            e.HasIndex(x => x.Email).HasMethod("gin").HasOperators("gin_trgm_ops").HasDatabaseName("IX_Orders_Email_trgm"); // admin search: ILIKE '%q%'
            e.HasIndex(x => x.UserId);
            e.HasIndex(x => x.CreatedAt);
            e.Property(x => x.AccessToken).HasMaxLength(64);
            e.Property(x => x.Status).HasConversion<string>().HasMaxLength(20);
            e.Property(x => x.PaymentStatus).HasConversion<string>().HasMaxLength(20);
            e.Property(x => x.PaymentMethod).HasMaxLength(50);
            e.Property(x => x.DiscountCode).HasMaxLength(50);
            e.Property(x => x.BuyerGstin).HasMaxLength(15);
            e.Property(x => x.PlaceOfSupply).HasMaxLength(2);
            e.Property(x => x.ShippingAddress).HasColumnType("jsonb").HasConversion(
                v => JsonSerializer.Serialize(v, AddressJson), s => JsonSerializer.Deserialize<ShippingAddress>(s, AddressJson)!);
            foreach (var p in new[] { nameof(Order.AmountPaid), nameof(Order.AmountRefunded), nameof(Order.ReturnedTotal), nameof(Order.Subtotal),
                         nameof(Order.DiscountTotal), nameof(Order.ShippingTotal), nameof(Order.Total), nameof(Order.TaxableTotal), nameof(Order.CgstTotal),
                         nameof(Order.SgstTotal), nameof(Order.IgstTotal), nameof(Order.ShippingTaxable), nameof(Order.ShippingCgst),
                         nameof(Order.ShippingSgst), nameof(Order.ShippingIgst) })
                e.Property(p).HasColumnType("numeric(12,2)");
            e.Property(x => x.Version).IsRowVersion(); // uint maps to xmin
            e.HasOne<AppUser>().WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Restrict);
            e.HasMany(x => x.Lines).WithOne().HasForeignKey(x => x.OrderId).OnDelete(DeleteBehavior.Cascade);
        });
        b.Entity<OrderLine>(e =>
        {
            e.Property(x => x.Id).ValueGeneratedNever();
            e.Property(x => x.ProductName).HasMaxLength(200);
            e.Property(x => x.VariantName).HasMaxLength(200);
            e.Property(x => x.Sku).HasMaxLength(100);
            e.Property(x => x.ProductSlug).HasMaxLength(200);
            e.Property(x => x.Image).HasMaxLength(2000);
            Json(e.Property(x => x.Options));
            e.Property(x => x.HsnCode).HasMaxLength(8);
            e.Property(x => x.GstRate).HasColumnType("numeric(5,2)");
            foreach (var p in new[] { nameof(OrderLine.UnitPrice), nameof(OrderLine.LineTotal), nameof(OrderLine.LineDiscount),
                         nameof(OrderLine.TaxableValue), nameof(OrderLine.Cgst), nameof(OrderLine.Sgst), nameof(OrderLine.Igst) })
                e.Property(p).HasColumnType("numeric(12,2)");
            // a sold variant can't be deleted (409 in_use in the product endpoints); the snapshot keeps the order readable either way
            e.HasOne<ProductVariant>().WithMany().HasForeignKey(x => x.VariantId).OnDelete(DeleteBehavior.Restrict);
        });
        b.Entity<OrderEvent>(e =>
        {
            e.Property(x => x.Id).ValueGeneratedNever();
            e.Property(x => x.Kind).HasConversion<string>().HasMaxLength(20);
            e.Property(x => x.Text).HasMaxLength(2000);
            e.HasIndex(x => x.OrderId);
            e.HasOne<Order>().WithMany().HasForeignKey(x => x.OrderId).OnDelete(DeleteBehavior.Cascade);
        });
        b.Entity<CustomerAddress>(e =>
        {
            e.Property(x => x.Id).ValueGeneratedNever();
            e.Property(x => x.Label).HasMaxLength(50);
            e.Property(x => x.FullName).HasMaxLength(200);
            e.Property(x => x.Phone).HasMaxLength(20);
            e.Property(x => x.Line1).HasMaxLength(200);
            e.Property(x => x.Line2).HasMaxLength(200);
            e.Property(x => x.City).HasMaxLength(100);
            e.Property(x => x.StateCode).HasMaxLength(2);
            e.Property(x => x.Pincode).HasMaxLength(6);
            e.HasIndex(x => x.UserId);
            e.HasIndex(x => x.UserId, "IX_CustomerAddresses_UserId_Default").HasFilter("\"IsDefault\"").IsUnique(); // one default per user
            e.HasOne<AppUser>().WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
        });
    }
}

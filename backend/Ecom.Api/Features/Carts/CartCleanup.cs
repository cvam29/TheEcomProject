using Ecom.Api.Data;
using Microsoft.EntityFrameworkCore;

namespace Ecom.Api.Features.Carts;

/// <summary>Spec §7.8 "Clean-up": once at startup, then daily. Config <c>Carts:GuestTtlDays</c> (default 30).</summary>
public class CartCleanup(IServiceScopeFactory scopes, IConfiguration config, ILogger<CartCleanup> log) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken ct)
    {
        using var timer = new PeriodicTimer(TimeSpan.FromDays(1));
        do
        {
            try
            {
                using var scope = scopes.CreateScope();
                var deleted = await RunAsync(scope.ServiceProvider.GetRequiredService<AppDbContext>(), DateTimeOffset.UtcNow,
                    config.GetValue("Carts:GuestTtlDays", 30), ct);
                log.LogInformation("Cart clean-up deleted {Count} carts", deleted);
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                log.LogError(ex, "Cart clean-up failed"); // try again tomorrow
            }
        } while (await timer.WaitForNextTickAsync(ct));
    }

    /// <summary>Deletes guest carts untouched for <paramref name="ttlDays"/> and closed (Converted or Merged) carts older than that; lines cascade. A customer's Active cart is kept.</summary>
    public static Task<int> RunAsync(AppDbContext db, DateTimeOffset now, int ttlDays, CancellationToken ct = default)
    {
        var cutoff = now.AddDays(-Math.Max(1, ttlDays));
        return db.Carts.Where(c => c.UpdatedAt < cutoff && (c.UserId == null || c.Status != CartStatus.Active)).ExecuteDeleteAsync(ct);
    }
}

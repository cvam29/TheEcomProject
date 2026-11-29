using System.Net;
using Ecom.Api.Data;
using Ecom.Api.Features.Invoices;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using static Ecom.Api.Tests.OrderHelpers;

namespace Ecom.Api.Tests;

/// <summary>Spec §7.7 "When the invoice is issued": gapless per FY and prefix, atomic upsert in the caller's transaction.</summary>
[Collection("api")]
public class InvoiceNumberingTests(ApiFactory f)
{
    private static readonly DateOnly Nov2026 = new(2026, 11, 29);

    /// <summary>A prefix no other test uses, so its series starts at 000001.</summary>
    public static string FreshPrefix() => "Q" + string.Concat(Enumerable.Range(0, 3).Select(_ => "ABCDEFGHJKLMNPRSTUVWXYZ23456789"[Random.Shared.Next(31)]));

    /// <summary>Runs <paramref name="body"/> in its own scope and transaction; commits only when asked.</summary>
    private async Task InTx(Func<AppDbContext, Task> body, bool commit)
    {
        using var scope = f.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        await using var tx = await db.Database.BeginTransactionAsync();
        await body(db);
        if (commit) await tx.CommitAsync();
    }

    private async Task<string> Next(string prefix, DateOnly? date = null, bool commit = true)
    {
        var n = "";
        await InTx(async db => n = await InvoiceNumbering.NextAsync(db, date ?? Nov2026, prefix), commit);
        return n;
    }

    [Fact]
    public async Task Numbering_FyBoundary()
    {
        // Rolled back, so INV27-28 stays untouched for later runs.
        await InTx(async db =>
        {
            var march = await InvoiceNumbering.NextAsync(db, new DateOnly(2027, 3, 31), "INV");
            Assert.Matches(@"^INV26-27-\d{6}$", march);
            Assert.Equal("INV27-28-000001", await InvoiceNumbering.NextAsync(db, new DateOnly(2027, 4, 1), "INV"));
            // 00:30 IST on 1 April is 19:00 UTC on 31 March: already the new year.
            Assert.Equal("INV27-28-000002", await InvoiceNumbering.NextAsync(db, IndiaTime.Today(DateTimeOffset.Parse("2027-03-31T19:00:00Z")), "INV"));
        }, commit: false);
    }

    [Fact]
    public async Task Numbering_Sequential_NoGaps()
    {
        var p = FreshPrefix();
        Assert.Equal([$"{p}26-27-000001", $"{p}26-27-000002", $"{p}26-27-000003"], [await Next(p), await Next(p), await Next(p)]);
        Assert.Equal(16, (await Next(p)).Length);
    }

    [Fact]
    public async Task Numbering_RolledBack_DoesNotConsume()
    {
        var p = FreshPrefix();
        Assert.Equal($"{p}26-27-000001", await Next(p, commit: false)); // first number of a series, rolled back
        Assert.Equal($"{p}26-27-000001", await Next(p));
        Assert.Equal($"{p}26-27-000002", await Next(p, commit: false));
        Assert.Equal($"{p}26-27-000002", await Next(p));
    }

    [Fact]
    public async Task Numbering_SeparateSeriesPerPrefix()
    {
        await InTx(async db =>
        {
            var inv = await InvoiceNumbering.NextAsync(db, Nov2026, "INV");
            var cn = await InvoiceNumbering.NextAsync(db, Nov2026, "CN");
            Assert.Matches(@"^INV26-27-\d{6}$", inv);
            Assert.Matches(@"^CN26-27-\d{6}$", cn);
            var inv2 = await InvoiceNumbering.NextAsync(db, Nov2026, "INV");
            var cn2 = await InvoiceNumbering.NextAsync(db, Nov2026, "CN");
            Assert.Equal(int.Parse(inv[^6..]) + 1, int.Parse(inv2[^6..]));
            Assert.Equal(int.Parse(cn[^6..]) + 1, int.Parse(cn2[^6..]));
        }, commit: false);
        var p = FreshPrefix();
        var q = FreshPrefix();
        await Next(p);
        await Next(p);
        Assert.Equal($"{q}26-27-000001", await Next(q));
    }

    [Fact]
    public async Task Numbering_OutsideTransaction_Throws()
    {
        using var scope = f.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        await Assert.ThrowsAsync<InvalidOperationException>(() => InvoiceNumbering.NextAsync(db, Nov2026, FreshPrefix()));
    }

    /// <summary>
    /// Review focus 5: 20 shipments at once on a fresh series (so the very first number races too) get 20 unique, contiguous numbers.
    /// The series comes from a Variant with <c>Tax:InvoicePrefix</c> overridden, which also pins that the prefix setting is bound.
    /// </summary>
    [Fact]
    public async Task Numbering_Concurrent_20Parallel_UniqueAndContiguous()
    {
        var p = FreshPrefix();
        await using var v = f.Variant(new Dictionary<string, string?> { ["Tax:InvoicePrefix"] = p });
        var owner = await v.ClientAs("owner@demo.local");
        var variant = await OneVariant(f, price: 500m, stock: 100);
        var numbers = new List<string>();
        for (var i = 0; i < 20; i++)
        {
            var n = (await Place(f.Anonymous(), Body([Line(variant)]))).GetProperty("number").GetString()!;
            await Mgmt.Is(await Mgmt.SetStatus(owner, n, "Confirmed"), HttpStatusCode.OK);
            numbers.Add(n);
        }
        var results = await Task.WhenAll(numbers.Select(n => Mgmt.SetStatus(owner, n, "Shipped")));
        foreach (var r in results) await Mgmt.Is(r, HttpStatusCode.OK);

        var issued = await Db(f, db => db.Invoices.AsNoTracking().Where(i => db.Orders.Any(o => o.Id == i.OrderId && numbers.Contains(o.Number)))
            .Select(i => i.Number).ToListAsync());
        var fy = IndiaTime.FinancialYear(IndiaTime.Today(DateTimeOffset.UtcNow));
        Assert.Equal(20, issued.Count);
        Assert.All(issued, n => Assert.StartsWith($"{p}{fy}-", n));
        Assert.Equal(Enumerable.Range(1, 20), issued.Select(n => int.Parse(n[^6..])).Order());
    }

    [Theory]
    [InlineData("Tax:InvoicePrefix", "TOOLONG")]
    [InlineData("Tax:InvoicePrefix", "IN V")]
    [InlineData("Tax:CreditNotePrefix", "INV")] // same series as invoices
    public async Task Startup_BadPrefix_Fails(string key, string value)
    {
        await using var bad = f.Variant(new Dictionary<string, string?> { [key] = value });
        var ex = Assert.ThrowsAny<Exception>(() => bad.CreateClient());
        Assert.Contains("Tax:InvoicePrefix", ex.ToString());
    }
}

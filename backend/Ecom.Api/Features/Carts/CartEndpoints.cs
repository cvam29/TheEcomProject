using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json.Nodes;
using Ecom.Api.Auth;
using Ecom.Api.Common;
using Ecom.Api.Data;
using Ecom.Api.Features.Catalog;
using Ecom.Api.Features.Customers;
using Ecom.Api.Features.Orders;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using Npgsql;

namespace Ecom.Api.Features.Carts;

/// <summary>Error is a quote line error code (not_found | inactive | out_of_stock | insufficient_stock); such a line is left out of the totals.
/// Options are the variant's options (<c>{}</c> on a not_found line).</summary>
public record CartLineView(Guid VariantId, int Qty, string ProductName, string VariantName, string ProductSlug, string? Image, decimal UnitPrice,
    decimal LineTotal, string Availability, string? Error, JsonObject Options);
public record CartView(Guid Id, CartStatus Status, List<CartLineView> Lines, string? DiscountCode, string? DiscountError, string? StateCode,
    decimal Subtotal, decimal DiscountTotal, decimal ShippingTotal, decimal Total, QuoteTax? Tax, List<LineError> Errors);
/// <summary>POST /store/carts only: the cart plus its token, which is never returned again.</summary>
public record CreatedCart : CartView
{
    public CreatedCart(CartView v, string token) : base(v) => Token = token;
    public string Token { get; init; }
}
public record CartLineRequest(int? Qty);
public record CartDiscountRequest(string? Code);
public record CartStateRequest(string? StateCode);
public record CartCheckoutRequest(string? Email, AddressInput? Address, Guid? AddressId, string? PaymentMethod, string? BuyerGstin, CardInput? Card = null);
public record CartMergeRequest(Guid? CartId, string? Token);

/// <summary>
/// Spec §7.8 server-side carts. The same operations serve a guest cart (<c>/store/carts/{id}</c> + <c>X-Cart-Token</c>) and the
/// customer's cart (<c>/store/me/cart</c>). A cart never stores prices: every response reprices it through <see cref="Checkout"/>.
/// Every change writes the cart row under its xmin, so a change racing a checkout or merge gets 409 (cart_closed when it lost to one), and
/// checkout claims the cart under the xmin it read, so a change that lands mid-checkout makes the checkout 409 concurrency instead.
/// </summary>
public static class CartEndpoints
{
    public const string TokenHeader = "X-Cart-Token";

    private delegate Task<Cart?> Loader(HttpContext http, AppDbContext db);

    public static void Map(WebApplication app)
    {
        app.MapPost("/store/carts", async (AppDbContext db, IOptions<StoreOptions> store) =>
        {
            var token = StoreOrderEndpoints.Base64Url(RandomNumberGenerator.GetBytes(32));
            var cart = new Cart { TokenHash = Hash(token) };
            db.Carts.Add(cart);
            await db.SaveChangesAsync();
            return Results.Created($"/store/carts/{cart.Id}", new CreatedCart(await ViewAsync(db, cart, store.Value), token));
        }).Produces<CreatedCart>(StatusCodes.Status201Created);

        MapOps(app.MapGroup("/store/carts/{id:guid}"),
            (http, db) => FindGuestAsync(db, Guid.Parse((string)http.GetRouteValue("id")!), http.Request.Headers[TokenHeader]));

        var me = app.MapCustomer().MapGroup("/cart");
        MapOps(me, async (http, db) => await MineAsync(db, http.User));

        // Spec §7.8: guest quantities are added to the customer's (capped at MaxQty) and the guest cart is marked Merged.
        // A wrong id or token is 404; an already Converted or Merged guest cart is 409 cart_closed.
        me.MapPost("/merge", async (CartMergeRequest req, ClaimsPrincipal user, AppDbContext db, IOptions<StoreOptions> store) =>
        {
            if (req.CartId is not { } guestId) return Problems.Invalid("cartId", "Required");
            var mine = await MineAsync(db, user); // first: it may reset the change tracker
            if (await FindGuestAsync(db, guestId, req.Token) is not { } guest) return Results.NotFound();
            if (guest.Status != CartStatus.Active) return CartClosed();
            foreach (var g in guest.Lines.OrderBy(l => l.AddedAt).ThenBy(l => l.VariantId))
            {
                if (mine.Lines.FirstOrDefault(l => l.VariantId == g.VariantId) is { } line) line.Qty = Math.Min(Checkout.MaxQty, line.Qty + g.Qty);
                // ponytail: lines past the 100-line limit are dropped; a guest cart that big is not a real shopper
                else if (mine.Lines.Count < Checkout.MaxLines) db.CartLines.Add(new CartLine { CartId = mine.Id, VariantId = g.VariantId, Qty = g.Qty, AddedAt = g.AddedAt });
            }
            mine.DiscountCode ??= guest.DiscountCode;
            mine.StateCode ??= guest.StateCode;
            guest.Status = CartStatus.Merged;
            guest.UpdatedAt = mine.UpdatedAt = DateTimeOffset.UtcNow;
            return await SaveAsync(db, guest.Id) ?? Results.Ok(await ViewAsync(db, mine, store.Value));
        }).Produces<CartView>();
    }

    private static void MapOps(RouteGroupBuilder g, Loader load)
    {
        g.MapGet("/", async (HttpContext http, AppDbContext db, IOptions<StoreOptions> store) =>
            await load(http, db) is { } cart ? Results.Ok(await ViewAsync(db, cart, store.Value)) : Results.NotFound()).Produces<CartView>();

        g.MapPut("/lines/{variantId:guid}", (Guid variantId, CartLineRequest req, HttpContext http, AppDbContext db, IOptions<StoreOptions> store) =>
        {
            if (req.Qty is not { } qty || qty is < 0 or > Checkout.MaxQty)
                return Task.FromResult(Problems.Invalid("qty", $"Quantity must be between 0 and {Checkout.MaxQty} (0 removes the line)"));
            return ChangeAsync(http, db, load, store.Value, async cart =>
            {
                var line = cart.Lines.FirstOrDefault(l => l.VariantId == variantId);
                if (qty == 0) { if (line is not null) db.CartLines.Remove(line); }
                else if (line is not null) line.Qty = qty;
                else if (cart.Lines.Count >= Checkout.MaxLines) return Problems.Invalid("lines", $"At most {Checkout.MaxLines} lines");
                else if (!await db.ProductVariants.AnyAsync(v => v.Id == variantId)) return Problems.Invalid("variantId", "No such product variant");
                else db.CartLines.Add(new CartLine { CartId = cart.Id, VariantId = variantId, Qty = qty });
                return null;
            });
        }).Produces<CartView>();

        g.MapDelete("/lines", (HttpContext http, AppDbContext db, IOptions<StoreOptions> store) =>
            ChangeAsync(http, db, load, store.Value, cart => { db.CartLines.RemoveRange(cart.Lines); return Task.FromResult<IResult?>(null); }))
            .Produces<CartView>();

        g.MapPut("/discount", (CartDiscountRequest req, HttpContext http, AppDbContext db, IOptions<StoreOptions> store) =>
        {
            var code = req.Code?.Trim().ToUpperInvariant() ?? ""; // codes are stored upper-case (M6)
            if (code.Length is 0 or > 50) return Task.FromResult(Problems.Invalid("code", "Enter a discount code of at most 50 characters"));
            return ChangeAsync(http, db, load, store.Value, cart => { cart.DiscountCode = code; return Task.FromResult<IResult?>(null); });
        }).Produces<CartView>();

        g.MapDelete("/discount", (HttpContext http, AppDbContext db, IOptions<StoreOptions> store) =>
            ChangeAsync(http, db, load, store.Value, cart => { cart.DiscountCode = null; return Task.FromResult<IResult?>(null); })).Produces<CartView>();

        g.MapPut("/state", (CartStateRequest req, HttpContext http, AppDbContext db, IOptions<StoreOptions> store) =>
        {
            var state = req.StateCode?.Trim();
            if (!IndianStates.IsValid(state)) return Task.FromResult(Problems.Invalid("stateCode", "Unknown state code"));
            return ChangeAsync(http, db, load, store.Value, cart => { cart.StateCode = state; return Task.FromResult<IResult?>(null); });
        }).Produces<CartView>();

        g.MapDelete("/state", (HttpContext http, AppDbContext db, IOptions<StoreOptions> store) =>
            ChangeAsync(http, db, load, store.Value, cart => { cart.StateCode = null; return Task.FromResult<IResult?>(null); })).Produces<CartView>();

        // The place-order path itself, with the cart's lines and discount. Before taking stock it converts the cart in the order's
        // transaction, guarded by Status = Active AND the xmin read with the lines: a concurrent checkout (blocks on the row lock, then
        // matches nothing: 409 cart_closed) or an edit that committed since the cart was read (409 concurrency) both refuse, and the
        // refusal rolls everything back. So one cart makes one order, and the order is exactly the cart that was converted.
        g.MapPost("/checkout", async (CartCheckoutRequest req, HttpContext http, AppDbContext db, IOptions<StoreOptions> store, Emails.Emails emails) =>
        {
            if (await load(http, db) is not { } cart) return Results.NotFound();
            if (cart.Status != CartStatus.Active) return CartClosed();
            var (id, version) = (cart.Id, cart.Version);
            var lines = cart.Lines.OrderBy(l => l.AddedAt).ThenBy(l => l.VariantId).Select(l => new QuoteLine(l.VariantId, l.Qty)).ToList();
            var order = new PlaceOrderRequest(lines, req.Email, req.Address, req.AddressId, req.PaymentMethod, cart.DiscountCode, req.BuyerGstin, req.Card);
            return await StoreOrderEndpoints.PlaceAsync(order, http.User, db, store.Value, emails,
                claim: async () =>
                {
                    if (await db.Carts.Where(c => c.Id == id && c.Status == CartStatus.Active && c.Version == version).ExecuteUpdateAsync(s => s
                            .SetProperty(c => c.Status, CartStatus.Converted).SetProperty(c => c.UpdatedAt, DateTimeOffset.UtcNow)) == 1)
                        return null;
                    return await db.Carts.AnyAsync(c => c.Id == id && c.Status != CartStatus.Active)
                        ? CartClosed()
                        : Problems.Conflict("concurrency", "Your cart changed while you were checking out. Review it and try again.");
                },
                numbered: number => db.Carts.Where(c => c.Id == id).ExecuteUpdateAsync(s => s.SetProperty(c => c.OrderNumber, number)));
        }).Produces<PlacedOrder>(StatusCodes.Status201Created);
    }

    /// <summary>Loads the cart (404), refuses a closed one (409 cart_closed), applies <paramref name="change"/> (a non-null result is returned as is), then saves.</summary>
    private static async Task<IResult> ChangeAsync(HttpContext http, AppDbContext db, Loader load, StoreOptions store, Func<Cart, Task<IResult?>> change)
    {
        if (await load(http, db) is not { } cart) return Results.NotFound();
        if (cart.Status != CartStatus.Active) return CartClosed();
        if (await change(cart) is { } refused) return refused;
        cart.UpdatedAt = DateTimeOffset.UtcNow;
        return await SaveAsync(db, cart.Id) ?? Results.Ok(await ViewAsync(db, cart, store));
    }

    /// <summary>Null when saved. A lost race (xmin, or the same line added twice at once) is 409: cart_closed if <paramref name="cartId"/> got closed meanwhile, else concurrency.</summary>
    private static async Task<IResult?> SaveAsync(AppDbContext db, Guid cartId)
    {
        try
        {
            await db.SaveChangesAsync();
            return null;
        }
        catch (DbUpdateException ex) when (ex is DbUpdateConcurrencyException || ex.InnerException is PostgresException { SqlState: PostgresErrorCodes.UniqueViolation })
        {
            return await db.Carts.AsNoTracking().AnyAsync(c => c.Id == cartId && c.Status != CartStatus.Active)
                ? CartClosed()
                : Problems.Conflict("concurrency", "This cart changed at the same time. Reload it and try again.");
        }
    }

    private static IResult CartClosed() => Problems.Conflict("cart_closed", "This cart has already been checked out or merged");

    private static byte[] Hash(string token) => SHA256.HashData(Encoding.UTF8.GetBytes(token));

    /// <summary>A guest cart (never one with a user) whose token hash matches, compared in constant time; otherwise null, so a wrong id and a wrong token look the same.</summary>
    private static async Task<Cart?> FindGuestAsync(AppDbContext db, Guid id, string? token)
    {
        if (string.IsNullOrEmpty(token)) return null;
        var cart = await db.Carts.Include(c => c.Lines).FirstOrDefaultAsync(c => c.Id == id && c.UserId == null);
        return cart?.TokenHash is { } hash && CryptographicOperations.FixedTimeEquals(hash, Hash(token)) ? cart : null;
    }

    /// <summary>The customer's Active cart, created on first use. Two first requests race on IX_Carts_UserId_Active; the loser re-reads the winner's cart.</summary>
    private static async Task<Cart> MineAsync(AppDbContext db, ClaimsPrincipal user)
    {
        var uid = user.UserId()!.Value;
        if (await db.Carts.Include(c => c.Lines).FirstOrDefaultAsync(c => c.UserId == uid && c.Status == CartStatus.Active) is { } cart) return cart;
        cart = new Cart { UserId = uid };
        db.Carts.Add(cart);
        try
        {
            await db.SaveChangesAsync();
            return cart;
        }
        catch (DbUpdateException ex) when (ex.InnerException is PostgresException { SqlState: PostgresErrorCodes.UniqueViolation })
        {
            db.ChangeTracker.Clear();
            return await db.Carts.Include(c => c.Lines).FirstAsync(c => c.UserId == uid && c.Status == CartStatus.Active);
        }
    }

    /// <summary>
    /// Reprices with the quote's code (<see cref="Checkout.PriceAsync"/>): totals, discount and its error, shipping and, with a state, the GST
    /// split. Every line is listed in the order added, with live names and prices; a line that can't be sold carries its quote error.
    /// </summary>
    private static async Task<CartView> ViewAsync(AppDbContext db, Cart cart, StoreOptions store)
    {
        var lines = cart.Lines.OrderBy(l => l.AddedAt).ThenBy(l => l.VariantId).ToList();
        var ids = lines.Select(l => l.VariantId).ToList();
        var info = await db.ProductVariants.AsNoTracking().Where(v => ids.Contains(v.Id))
            .Join(db.Products, v => v.ProductId, p => p.Id, (v, p) => new { Variant = v, p.Name, p.Slug, p.Images })
            .ToDictionaryAsync(x => x.Variant.Id);
        var q = (await Checkout.PriceAsync(db, lines.Select(l => new QuoteLine(l.VariantId, l.Qty)).ToList(), cart.DiscountCode, cart.StateCode,
            store, DateTimeOffset.UtcNow)).Quote;
        var errors = q.Errors.ToDictionary(e => e.VariantId, e => e.Code);
        var views = lines.Select(l => info.TryGetValue(l.VariantId, out var x)
            ? new CartLineView(l.VariantId, l.Qty, x.Name, x.Variant.Name, x.Slug, x.Images.FirstOrDefault(), x.Variant.Price, x.Variant.Price * l.Qty,
                StockRules.Availability(x.Variant), errors.GetValueOrDefault(l.VariantId), x.Variant.Options)
            : new CartLineView(l.VariantId, l.Qty, "", "", "", null, 0m, 0m, "OutOfStock", "not_found", new JsonObject())).ToList();
        return new CartView(cart.Id, cart.Status, views, q.DiscountCode, q.DiscountError, cart.StateCode, q.Subtotal, q.DiscountTotal, q.ShippingTotal,
            q.Total, q.Tax, q.Errors);
    }
}

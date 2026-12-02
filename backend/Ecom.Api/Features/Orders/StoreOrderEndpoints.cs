using System.Net.Mail;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using Ecom.Api.Auth;
using Ecom.Api.Common;
using Ecom.Api.Data;
using Ecom.Api.Features.Customers;
using Ecom.Api.Features.Emails;
using Ecom.Api.Features.Invoices;
using Ecom.Api.Features.Reviews;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace Ecom.Api.Features.Orders;

/// <summary>
/// Exactly one of <c>Address</c> and <c>AddressId</c>; <c>AddressId</c> needs a signed-in customer and must be theirs. <c>Card</c> is
/// required for the Online method and ignored for the others.
/// </summary>
public record PlaceOrderRequest(List<QuoteLine>? Lines, string? Email, AddressInput? Address, Guid? AddressId, string? PaymentMethod,
    string? DiscountCode, string? BuyerGstin, CardInput? Card = null);
public record PlacedOrder(string Number, string AccessToken, decimal Total);

public record OrderLineDto(Guid VariantId, string ProductName, string VariantName, string Sku, decimal UnitPrice, int Quantity, decimal LineTotal,
    decimal LineDiscount, string? HsnCode, decimal GstRate, decimal TaxableValue, decimal Cgst, decimal Sgst, decimal Igst,
    string ProductSlug, string? Image, JsonObject Options);
public record OrderTaxDto(decimal TaxableTotal, decimal CgstTotal, decimal SgstTotal, decimal IgstTotal,
    decimal ShippingTaxable, decimal ShippingCgst, decimal ShippingSgst, decimal ShippingIgst);
public record OrderDetail(string Number, DateTimeOffset CreatedAt, string Email, OrderStatus Status, PaymentStatus PaymentStatus, string PaymentMethod,
    List<OrderLineDto> Lines, decimal Subtotal, string? DiscountCode, decimal DiscountTotal, decimal ShippingTotal, decimal Total,
    decimal AmountPaid, decimal AmountRefunded, decimal ReturnedTotal, decimal BalanceDue,
    ShippingAddress ShippingAddress, string? BuyerGstin, string PlaceOfSupply, OrderTaxDto Tax, string? UpiLink = null,
    InvoiceRef? Invoice = null, List<Guid>? ReviewedVariantIds = null);
public record OrderSummary(string Number, DateTimeOffset CreatedAt, OrderStatus Status, PaymentStatus PaymentStatus, decimal Total, decimal BalanceDue, int ItemCount);

/// <summary>Storefront checkout (spec §7.2 "Pricing", "Guest checkout", §7.7): quote, place order, guest lookup and the customer's own orders.</summary>
public static partial class StoreOrderEndpoints
{
    public static void Map(WebApplication app)
    {
        app.MapPost("/store/checkout/quote", async (QuoteRequest req, AppDbContext db, IOptions<StoreOptions> store) =>
        {
            if (Checkout.LinesError(req.Lines, required: false) is { } bad) return Problems.Invalid("lines", bad);
            var state = string.IsNullOrWhiteSpace(req.StateCode) ? null : req.StateCode.Trim();
            if (state is not null && !IndianStates.IsValid(state)) return Problems.Invalid("stateCode", "Unknown state code");
            var priced = await Checkout.PriceAsync(db, req.Lines ?? [], req.DiscountCode, state, store.Value, DateTimeOffset.UtcNow);
            if (Checkout.TooLarge(priced.Quote)) return Problems.Invalid("lines", "This order is too large");
            return Results.Ok(priced.Quote);
        });

        app.MapPost("/store/orders", (PlaceOrderRequest req, ClaimsPrincipal user, AppDbContext db, IOptions<StoreOptions> store, Emails.Emails emails) =>
            PlaceAsync(req, user, db, store.Value, emails));

        // A wrong number and a wrong token give the same 404.
        app.MapGet("/store/orders/{number}", async (string number, string? token, AppDbContext db, IOptions<StoreOptions> store) =>
        {
            var o = await db.Orders.AsNoTracking().Include(x => x.Lines).FirstOrDefaultAsync(x => x.Number == number);
            return o is not null && TokenMatches(o.AccessToken, token)
                ? Results.Ok(Detail(o) with
                {
                    UpiLink = UpiLink.Of(o, store.Value), Invoice = await InvoiceEndpoints.RefAsync(db, o.Id),
                    ReviewedVariantIds = await ReviewEndpoints.ReviewedAsync(db, o),
                })
                : Results.NotFound();
        });

        // Spec §7.8: a guest cancels with the order's token; a wrong number and a wrong token give the same 404.
        app.MapPost("/store/orders/{number}/cancel", async (string number, string? token, AppDbContext db, IOptions<StoreOptions> store, Emails.Emails emails) =>
        {
            var o = await db.Orders.Include(x => x.Lines).FirstOrDefaultAsync(x => x.Number == number);
            return o is not null && TokenMatches(o.AccessToken, token) ? await CustomerCancelAsync(db, o, null, store.Value, emails) : Results.NotFound();
        });

        var me = app.MapCustomer();
        me.MapGet("/orders", async (OrderStatus? status, int? page, int? pageSize, ClaimsPrincipal user, AppDbContext db) =>
        {
            var uid = user.UserId();
            var (pg, size) = Paging.Clamp(page, pageSize);
            var q = db.Orders.AsNoTracking().Where(o => o.UserId == uid);
            if (status is { } s) q = q.Where(o => o.Status == s);
            var total = await q.CountAsync();
            var rows = await q.OrderByDescending(o => o.CreatedAt).ThenByDescending(o => o.Id).Skip((pg - 1) * size).Take(size)
                .Select(o => new { o.Number, o.CreatedAt, o.Status, o.PaymentStatus, o.Total, o.ReturnedTotal, o.AmountPaid, Items = o.Lines.Sum(l => l.Quantity) })
                .ToListAsync();
            return new Paged<OrderSummary>(rows.Select(o => new OrderSummary(o.Number, o.CreatedAt, o.Status, o.PaymentStatus, o.Total,
                Order.Due(o.Status, o.Total, o.ReturnedTotal, o.AmountPaid), o.Items)).ToList(), total, pg, size);
        });
        me.MapGet("/orders/{number}", async (string number, ClaimsPrincipal user, AppDbContext db, IOptions<StoreOptions> store) =>
        {
            var uid = user.UserId();
            var o = await db.Orders.AsNoTracking().Include(x => x.Lines).FirstOrDefaultAsync(x => x.Number == number && x.UserId == uid);
            return o is null ? Results.NotFound()
                : Results.Ok(Detail(o) with
                {
                    UpiLink = UpiLink.Of(o, store.Value), Invoice = await InvoiceEndpoints.RefAsync(db, o.Id),
                    ReviewedVariantIds = await ReviewEndpoints.ReviewedAsync(db, o),
                });
        });
        me.MapPost("/orders/{number}/cancel", async (string number, ClaimsPrincipal user, AppDbContext db, IOptions<StoreOptions> store, Emails.Emails emails) =>
        {
            var uid = user.UserId();
            var o = await db.Orders.Include(x => x.Lines).FirstOrDefaultAsync(x => x.Number == number && x.UserId == uid);
            return o is null ? Results.NotFound() : await CustomerCancelAsync(db, o, uid, store.Value, emails);
        });    }

    /// <summary>
    /// Spec §7.8 "Customer order actions": only a Pending order holding no money (409 invalid_transition / money_held; staff handle the
    /// rest). Restocks through StockRules, adds the "Cancelled by the customer" Status event and saves under the order's xmin in one
    /// SaveChanges, so a racing staff action or second cancel gets 409 concurrency and nothing is restocked twice.
    /// </summary>
    private static async Task<IResult> CustomerCancelAsync(AppDbContext db, Order o, Guid? byUserId, StoreOptions store, Emails.Emails emails)
    {
        if (o.Status != OrderStatus.Pending)
            return Problems.Conflict("invalid_transition", $"A {o.Status} order can't be cancelled online. Contact the store.");
        if (OrderMoney.Held(o) > 0)
            return Problems.Conflict("money_held", "A payment has been recorded on this order. Contact the store to cancel it and get a refund.");
        await StockTaker.RestockAsync(db, o);
        OrderEvents.Add(db, o, OrderEventKind.Status, "Cancelled by the customer", byUserId);
        o.Status = OrderStatus.Cancelled;
        try { await db.SaveChangesAsync(); }
        catch (DbUpdateConcurrencyException)
        {
            return Problems.Conflict("concurrency", "This order changed at the same time. Reload it and try again.");
        }
        await emails.OrderAsync(EmailKeys.OrderCancelled, o);
        return Results.Ok(Detail(o) with { UpiLink = UpiLink.Of(o, store), Invoice = await InvoiceEndpoints.RefAsync(db, o.Id) });
    }

    /// <summary>
    /// The one place-order path (<c>POST /store/orders</c> and cart checkout). Validates, then in ONE transaction: reprices (409 on line or
    /// discount errors), runs <paramref name="claim"/> (cart checkout: converts the cart, or refuses with 409), takes stock line by line
    /// with the conditional UPDATE (409 out_of_stock), uses the discount (409 discount_invalid), draws the order number and passes it to
    /// <paramref name="numbered"/>, snapshots address, names, prices and the GST split, and adds the "Order placed" event. After the commit it sends the order confirmation. The claim comes
    /// before the stock take, so a refused checkout locks no variant rows and uses no order number. Any early return or exception disposes
    /// the transaction uncommitted, so nothing is written, the claim included.
    /// </summary>
    internal static async Task<IResult> PlaceAsync(PlaceOrderRequest req, ClaimsPrincipal user, AppDbContext db, StoreOptions store, Emails.Emails emails,
        Func<Task<IResult?>>? claim = null, Func<string, Task>? numbered = null)
    {
        var authed = user.Identity?.IsAuthenticated == true;
        if (authed && user.IsStaff()) return Results.Problem(statusCode: StatusCodes.Status403Forbidden, title: "Staff accounts can't place store orders");
        var userId = authed ? user.UserId() : null; // the caller, never an account found by email

        var errors = new Dictionary<string, string[]>();
        if (Checkout.LinesError(req.Lines, required: true) is { } badLines) errors["lines"] = [badLines];
        var email = req.Email?.Trim() ?? "";
        if (email.Length is 0 or > 256 || !MailAddress.TryCreate(email, out var parsed) || parsed.Address != email) errors["email"] = ["Enter a valid email address"];
        var method = store.PaymentMethods.FirstOrDefault(m => m == req.PaymentMethod?.Trim());
        if (method is null) errors["paymentMethod"] = [$"Payment method must be one of {string.Join(", ", store.PaymentMethods)}"];
        var card = method == OnlinePayment.Method ? req.Card : null;
        if (method == OnlinePayment.Method) OnlinePayment.Validate(card, errors);
        var gstin = string.IsNullOrWhiteSpace(req.BuyerGstin) ? null : req.BuyerGstin.Trim().ToUpperInvariant();
        if (gstin is not null && !GstinPattern().IsMatch(gstin)) errors["buyerGstin"] = ["GSTIN must be 15 characters, e.g. 29ABCDE1234F1Z5"];
        ShippingAddress? ship = null;
        if ((req.Address is null) == (req.AddressId is null)) errors["address"] = ["Send exactly one of address and addressId"];
        else if (req.Address is not null) ship = AddressEndpoints.Validate(req.Address, "address.", errors);
        if (errors.Count > 0) return Results.ValidationProblem(errors);

        if (req.AddressId is { } addressId)
        {
            if (userId is null) return Results.Problem(statusCode: StatusCodes.Status401Unauthorized, title: "Sign in to use a saved address");
            var saved = await db.CustomerAddresses.AsNoTracking().FirstOrDefaultAsync(a => a.Id == addressId && a.UserId == userId);
            if (saved is null) return Results.NotFound();
            ship = AddressEndpoints.ToShipping(saved);
        }

        await using var tx = await db.Database.BeginTransactionAsync();
        var now = DateTimeOffset.UtcNow;
        var priced = await Checkout.PriceAsync(db, req.Lines!, req.DiscountCode, ship!.StateCode, store, now);
        var quote = priced.Quote;
        if (quote.Errors.Count > 0)
            return Results.Problem(statusCode: StatusCodes.Status409Conflict, title: "Some items can't be ordered",
                extensions: new Dictionary<string, object?>
                {
                    ["code"] = quote.Errors.All(e => e.Code is "out_of_stock" or "insufficient_stock") ? "out_of_stock" : "unavailable",
                    ["lines"] = quote.Errors,
                });
        if (quote.DiscountError is { } reason) return DiscountInvalid(reason);
        if (Checkout.TooLarge(quote))
            return Problems.Invalid("lines", "This order is too large");

        if (claim is not null && await claim() is { } refused) return refused;

        // Fixed order (by variant id) so two multi-line orders can't deadlock on each other's rows.
        foreach (var l in quote.Lines.OrderBy(l => l.VariantId))
            if (!await StockTaker.TryTakeAsync(db, l.VariantId, l.Qty))
                return Problems.Conflict("out_of_stock", "An item sold out while you were checking out");
        if (priced.DiscountId is { } discountId && !await StockTaker.TryUseDiscountAsync(db, discountId))
            return DiscountInvalid("used_up");
        // Charged last, once the order can be made; a decline returns before the commit, so stock, discount and cart roll back.
        var charging = card is not null && quote.Total > 0;
        if (charging && OnlinePayment.IsDeclined(card!))
            return Results.Problem(statusCode: StatusCodes.Status402PaymentRequired, title: "Your card was declined. Try another card",
                extensions: new Dictionary<string, object?> { ["code"] = "payment_declined" });

        var tax = priced.Tax!;
        var number = (await db.Database.SqlQueryRaw<long>(NextOrderNumberSql).SingleAsync()).ToString();
        if (numbered is not null) await numbered(number);
        // Line ids are sorted so ORDER BY Id (in SQL or in memory: v7 GUIDs compare the same way) gives the cart order back.
        var lineIds = quote.Lines.Select(_ => Guid.CreateVersion7()).Order().ToArray();
        var order = new Order
        {
            Number = number, UserId = userId, Email = email, AccessToken = Base64Url(RandomNumberGenerator.GetBytes(32)), PaymentMethod = method!,
            Subtotal = quote.Subtotal, DiscountCode = priced.DiscountId is null ? null : quote.DiscountCode, DiscountTotal = quote.DiscountTotal,
            ShippingTotal = quote.ShippingTotal, Total = quote.Total, ShippingAddress = ship, BuyerGstin = gstin, PlaceOfSupply = ship.StateCode,
            TaxableTotal = tax.TaxableTotal, CgstTotal = tax.CgstTotal, SgstTotal = tax.SgstTotal, IgstTotal = tax.IgstTotal,
            ShippingTaxable = tax.Shipping.Taxable, ShippingCgst = tax.Shipping.Cgst, ShippingSgst = tax.Shipping.Sgst, ShippingIgst = tax.Shipping.Igst,
            CreatedAt = now,
            Lines = quote.Lines.Select((l, i) => new OrderLine
            {
                Id = lineIds[i], VariantId = l.VariantId, ProductName = l.ProductName, VariantName = l.VariantName, Sku = l.Sku, UnitPrice = l.UnitPrice,
                Quantity = l.Qty, LineTotal = l.LineTotal, LineDiscount = tax.Lines[i].LineDiscount, HsnCode = priced.HsnCodes[i], GstRate = priced.Rates[i],
                TaxableValue = tax.Lines[i].Tax.Taxable, Cgst = tax.Lines[i].Tax.Cgst, Sgst = tax.Lines[i].Tax.Sgst, Igst = tax.Lines[i].Tax.Igst,
                ProductSlug = priced.Slugs[i], Image = priced.Images[i], Options = (JsonObject)priced.Options[i].DeepClone(),
            }).ToList(),
        };
        foreach (var l in order.Lines) l.OrderId = order.Id;
        db.Orders.Add(order);
        OrderEvents.Add(db, order, OrderEventKind.Status, "Order placed", userId);
        if (charging)
        {
            var charge = OnlinePayment.Charge(order, card!, order.Total, userId);
            db.OrderPayments.Add(charge);
            OrderMoney.Recalculate(order, [charge]);
            OrderEvents.Add(db, order, OrderEventKind.Payment,
                $"Payment received: {IndianMoney.Format(charge.Amount)} by {OnlinePayment.Method} (ref {charge.Reference})", userId);
        }
        await db.SaveChangesAsync();
        await tx.CommitAsync();
        await emails.OrderAsync(EmailKeys.OrderConfirmation, order); // after the commit: a rolled-back order sends nothing
        return Results.Created($"/store/orders/{number}", new PlacedOrder(number, order.AccessToken, order.Total));
    }

    private const string NextOrderNumberSql = "SELECT nextval('" + AppDbContext.OrderNumberSequence + "') AS \"Value\"";

    private static IResult DiscountInvalid(string reason) =>
        Results.Problem(statusCode: StatusCodes.Status409Conflict, title: "This discount code can't be used",
            extensions: new Dictionary<string, object?> { ["code"] = "discount_invalid", ["reason"] = reason });

    /// <summary>Constant-time compare (length aside), so response timing doesn't leak how much of a token was right.</summary>
    internal static bool TokenMatches(string expected, string? given) =>
        !string.IsNullOrEmpty(given) && CryptographicOperations.FixedTimeEquals(Encoding.UTF8.GetBytes(expected), Encoding.UTF8.GetBytes(given));

    internal static string Base64Url(byte[] bytes) => Convert.ToBase64String(bytes).TrimEnd('=').Replace('+', '-').Replace('/', '_');

    public static OrderDetail Detail(Order o) => new(o.Number, o.CreatedAt, o.Email, o.Status, o.PaymentStatus, o.PaymentMethod,
        o.Lines.OrderBy(l => l.Id).Select(l => new OrderLineDto(l.VariantId, l.ProductName, l.VariantName, l.Sku, l.UnitPrice, l.Quantity, l.LineTotal,
            l.LineDiscount, l.HsnCode, l.GstRate, l.TaxableValue, l.Cgst, l.Sgst, l.Igst, l.ProductSlug, l.Image, l.Options)).ToList(),
        o.Subtotal, o.DiscountCode, o.DiscountTotal, o.ShippingTotal, o.Total, o.AmountPaid, o.AmountRefunded, o.ReturnedTotal, o.BalanceDue,
        o.ShippingAddress, o.BuyerGstin, o.PlaceOfSupply,
        new OrderTaxDto(o.TaxableTotal, o.CgstTotal, o.SgstTotal, o.IgstTotal, o.ShippingTaxable, o.ShippingCgst, o.ShippingSgst, o.ShippingIgst));

    /// <summary>2-digit state code, 10-character PAN, entity digit (1-9 or A-Z), the fixed 'Z', and a check character.</summary>
    [GeneratedRegex("^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$")]
    private static partial Regex GstinPattern();
}

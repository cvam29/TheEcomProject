using System.Security.Claims;
using Ecom.Api.Auth;
using Ecom.Api.Common;
using Ecom.Api.Data;
using Ecom.Api.Features.Customers;
using Ecom.Api.Features.Emails;
using Ecom.Api.Features.Invoices;
using Microsoft.AspNetCore.Authorization;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using Microsoft.Extensions.Options;

namespace Ecom.Api.Features.Orders;

public record CustomerRef(Guid Id, string Email, string FullName, string? Phone);
public record OrderPaymentDto(Guid Id, PaymentKind Kind, string Method, decimal Amount, PaymentResult Result, string? Reference, string? Note,
    Guid? ReturnId, Guid? RecordedByUserId, string? RecordedByEmail, DateTimeOffset CreatedAt);
public record OrderEventDto(Guid Id, DateTimeOffset At, OrderEventKind Kind, string Text, Guid? ByUserId, string? ByEmail);

/// <summary>The store's <see cref="OrderDetail"/> (flat, same fields) plus what staff need.</summary>
public record AdminOrderDetail : OrderDetail
{
    public AdminOrderDetail(OrderDetail d) : base(d) { }
    public Guid Id { get; init; }
    public CustomerRef? Customer { get; init; }
    /// <summary>Total − ReturnedTotal.</summary>
    public decimal NetTotal { get; init; }
    /// <summary>AmountPaid − AmountRefunded: what a cancellation must refund.</summary>
    public decimal Held { get; init; }
    public OrderStatus[] NextStatuses { get; init; } = [];
    /// <summary>Payments and refunds, newest first.</summary>
    public List<OrderPaymentDto> Payments { get; init; } = [];
    /// <summary>The timeline, newest first.</summary>
    public List<OrderEventDto> Events { get; init; } = [];
    /// <summary>The customer's saved addresses (empty for a guest), for the Shipping tab.</summary>
    public List<AddressItem> SavedAddresses { get; init; } = [];
}

public record StatusRequest(OrderStatus? Status, string? Note);
/// <param name="ExpectedHeld">What the staff member was shown and confirmed; when it no longer matches, 409 concurrency.</param>
public record CancelRefund(string? Method, string? Reference, decimal? ExpectedHeld = null);
public record CancelRequest(string? Note, CancelRefund? Refund);
public record PaymentRequest(string? Method, decimal? Amount, PaymentResult? Result, string? Reference, string? Note);
public record RefundRequest(decimal? Amount, string? Method, string? Reference, string? Note);
public record ShippingAddressRequest(AddressInput? Address, Guid? AddressId);
public record NoteRequest(string? Text);

/// <summary>
/// /admin/orders/{number}: detail, status, cancel, payments, refunds, delivery address and notes (spec §7.2 "Orders and payment",
/// "Money on the order", "Cancelling an order that holds money", "Customer addresses"). Every mutation loads the order, changes it, adds an
/// OrderEvent and saves under the order's xmin in one SaveChanges (one transaction); a lost race is 409 <c>concurrency</c>.
/// Each mutation returns the updated detail.
/// </summary>
public static class AdminOrderEndpoints
{
    private const int MaxNote = 1000;

    public static void Map(RouteGroupBuilder admin)
    {
        var g = admin.MapGroup("/orders/{number}");

        g.MapGet("/", async (string number, ClaimsPrincipal me, IAuthorizationService auth, AppDbContext db, IOptions<StoreOptions> store) =>
        {
            // Saved addresses are customer data: only for staff who may see customers or change the delivery address.
            var addresses = (await auth.AuthorizeAsync(me, Permissions.AnyOf(Permissions.CustomersView, Permissions.OrdersManage))).Succeeded;
            return await Build(db, number, store.Value, addresses) is { } d ? Results.Ok(d) : Results.NotFound();
        })
            .Produces<AdminOrderDetail>().RequireAuthorization(Permissions.OrdersView);

        g.MapGet("/upi-qr.svg", async (string number, AppDbContext db, IOptions<StoreOptions> store) =>
            await db.Orders.AsNoTracking().FirstOrDefaultAsync(o => o.Number == number) is { } o ? UpiLink.Qr(UpiLink.Of(o, store.Value)) : Results.NotFound())
            .RequireAuthorization(Permissions.OrdersView);

        g.MapPatch("/status", async (string number, StatusRequest req, ClaimsPrincipal me, AppDbContext db, IOptions<StoreOptions> store,
            IOptions<TaxOptions> tax, Emails.Emails emails) =>
        {
            var errors = new Dictionary<string, string[]>();
            if (req.Status is null) errors["status"] = ["Pick a status"];
            var note = Text(req.Note, "note", MaxNote, errors);
            if (errors.Count > 0) return Results.ValidationProblem(errors);
            if (await Load(db, number) is not { } o) return Results.NotFound();
            var to = req.Status!.Value;
            if (to == OrderStatus.Cancelled) return await CancelAsync(db, o, null, note, me, store.Value, emails);
            if (!OrderTransitions.CanMove(o.Status, to)) return InvalidTransition(o.Status, to);
            OrderEvents.Add(db, o, OrderEventKind.Status, StatusText(o.Status, to, note), me.UserId());
            o.Status = to;
            // Spec §7.7: shipping issues the invoice in the same transaction, so a lost race or rollback consumes no number.
            await using var tx = to == OrderStatus.Shipped ? await db.Database.BeginTransactionAsync() : null;
            if (tx is not null) await InvoiceNumbering.IssueAsync(db, o, DateTimeOffset.UtcNow, store.Value, tax.Value, me.UserId());
            var key = to switch { OrderStatus.Shipped => EmailKeys.OrderShipped, OrderStatus.Delivered => EmailKeys.OrderDelivered, _ => null };
            return await SaveAsync(db, o, store.Value, StatusCodes.Status200OK, tx, key is null ? null : () => emails.OrderAsync(key, o));
        }).Produces<AdminOrderDetail>().RequireAuthorization(Permissions.OrdersManage);

        g.MapPost("/cancel", async (string number, CancelRequest? req, ClaimsPrincipal me, AppDbContext db, IOptions<StoreOptions> store, Emails.Emails emails) =>
        {
            var errors = new Dictionary<string, string[]>();
            var note = Text(req?.Note, "note", MaxNote, errors);
            if (errors.Count > 0) return Results.ValidationProblem(errors);
            return await Load(db, number) is { } o ? await CancelAsync(db, o, req?.Refund, note, me, store.Value, emails) : Results.NotFound();
        }).Produces<AdminOrderDetail>().RequireAuthorization(Permissions.OrdersManage);

        g.MapPost("/payments", async (string number, PaymentRequest req, ClaimsPrincipal me, AppDbContext db, IOptions<StoreOptions> store, Emails.Emails emails) =>
        {
            var errors = new Dictionary<string, string[]>();
            var amount = Amount(req.Amount, errors);
            var method = Required(req.Method, "method", 50, errors);
            if (req.Result is null) errors["result"] = ["Pick Successful or Failed"];
            var reference = Text(req.Reference, "reference", 200, errors);
            var note = Text(req.Note, "note", MaxNote, errors);
            if (errors.Count > 0) return Results.ValidationProblem(errors);
            if (await Load(db, number) is not { } o) return Results.NotFound();
            if (o.Status == OrderStatus.Cancelled) return Problems.Conflict("invalid_transition", "Payments can't be recorded on a cancelled order");
            var result = req.Result!.Value;
            if (result == PaymentResult.Successful && amount > OrderMoney.BalanceDue(o))
                return Problems.Conflict("over_balance", $"The balance due is {IndianMoney.Format(OrderMoney.BalanceDue(o))}");
            await AddRowAsync(db, o, new OrderPayment
            {
                OrderId = o.Id, Kind = PaymentKind.Payment, Method = method, Amount = amount, Result = result, Reference = reference, Note = note,
                RecordedByUserId = me.UserId(),
            });
            OrderEvents.Add(db, o, OrderEventKind.Payment,
                $"Payment {(result == PaymentResult.Successful ? "received" : "failed")}: {IndianMoney.Format(amount)} by {method}{Ref(reference)}", me.UserId());
            return await SaveAsync(db, o, store.Value, StatusCodes.Status201Created, after: result == PaymentResult.Successful
                ? () => emails.OrderAsync(EmailKeys.PaymentReceived, o, amount) : null);
        }).Produces<AdminOrderDetail>(StatusCodes.Status201Created).RequireAuthorization(Permissions.OrdersManage);

        g.MapPost("/refunds", async (string number, RefundRequest req, ClaimsPrincipal me, AppDbContext db, IOptions<StoreOptions> store) =>
        {
            var errors = new Dictionary<string, string[]>();
            var amount = Amount(req.Amount, errors);
            var method = Required(req.Method, "method", 50, errors);
            var reference = Text(req.Reference, "reference", 200, errors);
            var note = Text(req.Note, "note", MaxNote, errors);
            if (errors.Count > 0) return Results.ValidationProblem(errors);
            if (await Load(db, number) is not { } o) return Results.NotFound();
            if (amount > OrderMoney.Held(o))
                return Problems.Conflict("over_refund", $"At most {IndianMoney.Format(OrderMoney.Held(o))} can be refunded");
            await AddRefundAsync(db, o, amount, method, reference, note, me.UserId());
            return await SaveAsync(db, o, store.Value, StatusCodes.Status201Created);
        }).Produces<AdminOrderDetail>(StatusCodes.Status201Created).RequireAuthorization(Permissions.OrdersManage);

        g.MapPut("/shipping-address", async (string number, ShippingAddressRequest req, ClaimsPrincipal me, AppDbContext db, IOptions<StoreOptions> options) =>
        {
            var store = options.Value;
            var errors = new Dictionary<string, string[]>();
            ShippingAddress? ship = null;
            if ((req.Address is null) == (req.AddressId is null)) errors["address"] = ["Send exactly one of address and addressId"];
            else if (req.Address is not null) ship = AddressEndpoints.Validate(req.Address, "address.", errors);
            if (errors.Count > 0) return Results.ValidationProblem(errors);
            if (await Load(db, number) is not { } o) return Results.NotFound();
            if (req.AddressId is { } addressId)
            {
                // only one of this order's customer's own saved addresses; a guest order has none
                var saved = o.UserId is null ? null
                    : await db.CustomerAddresses.AsNoTracking().FirstOrDefaultAsync(a => a.Id == addressId && a.UserId == o.UserId);
                if (saved is null) return Results.NotFound();
                ship = AddressEndpoints.ToShipping(saved);
            }
            if (o.Status is not (OrderStatus.Pending or OrderStatus.Confirmed))
                return Problems.Conflict("invalid_transition", "The delivery address can only be changed before the order ships");

            // Same snapshot rates, discount and shipping; only the place of supply moves, so the total never changes (spec §7.7).
            var lines = o.Lines.OrderBy(l => l.Id).ToList();
            var tax = GstCalculator.ForOrder(lines.Select(l => (l.LineTotal, l.GstRate)).ToList(), o.DiscountTotal, o.ShippingTotal,
                intraState: ship!.StateCode == store.StateCode, gstEnabled: store.Gstin is not null);
            var splitChanged = (o.CgstTotal, o.SgstTotal, o.IgstTotal) != (tax.CgstTotal, tax.SgstTotal, tax.IgstTotal);
            for (var i = 0; i < lines.Count; i++)
            {
                var (l, t) = (lines[i], tax.Lines[i]);
                (l.LineDiscount, l.TaxableValue, l.Cgst, l.Sgst, l.Igst) = (t.LineDiscount, t.Tax.Taxable, t.Tax.Cgst, t.Tax.Sgst, t.Tax.Igst);
            }
            (o.TaxableTotal, o.CgstTotal, o.SgstTotal, o.IgstTotal) = (tax.TaxableTotal, tax.CgstTotal, tax.SgstTotal, tax.IgstTotal);
            (o.ShippingTaxable, o.ShippingCgst, o.ShippingSgst, o.ShippingIgst) = (tax.Shipping.Taxable, tax.Shipping.Cgst, tax.Shipping.Sgst, tax.Shipping.Igst);
            OrderEvents.Add(db, o, OrderEventKind.Address,
                $"Delivery address changed (state {o.PlaceOfSupply} → {ship.StateCode}; tax split {(splitChanged ? "changed" : "unchanged")})", me.UserId());
            o.ShippingAddress = ship;
            o.PlaceOfSupply = ship.StateCode;
            return await SaveAsync(db, o, store, StatusCodes.Status200OK);
        }).Produces<AdminOrderDetail>().RequireAuthorization(Permissions.OrdersManage);

        // Append-only: there is no route to edit or delete a note.
        g.MapPost("/notes", async (string number, NoteRequest req, ClaimsPrincipal me, AppDbContext db, IOptions<StoreOptions> store) =>
        {
            var errors = new Dictionary<string, string[]>();
            var text = Required(req.Text, "text", 2000, errors);
            if (errors.Count > 0) return Results.ValidationProblem(errors);
            if (await Load(db, number) is not { } o) return Results.NotFound();
            OrderEvents.Add(db, o, OrderEventKind.Note, text, me.UserId());
            return await SaveAsync(db, o, store.Value, StatusCodes.Status201Created);
        }).Produces<AdminOrderDetail>(StatusCodes.Status201Created).RequireAuthorization(Permissions.OrdersManage);
    }

    /// <summary>
    /// Cancels in one SaveChanges: refuses unless the status allows it (409 invalid_transition, so a second cancel never restocks again);
    /// when money is held, requires <paramref name="refund"/> and records a Refund row for all of it (else 409 money_held), refusing with
    /// 409 concurrency when the refund's ExpectedHeld (the amount the staff member confirmed) differs from what is held now;
    /// then restocks every line through StockRules (untracked variants are unchanged).
    /// </summary>
    private static async Task<IResult> CancelAsync(AppDbContext db, Order o, CancelRefund? refund, string? note, ClaimsPrincipal me, StoreOptions store,
        Emails.Emails emails)
    {
        if (!OrderTransitions.CanMove(o.Status, OrderStatus.Cancelled)) return InvalidTransition(o.Status, OrderStatus.Cancelled);
        var held = OrderMoney.Held(o);
        if (held > 0)
        {
            if (refund is null)
                return Problems.Conflict("money_held", $"This order holds {IndianMoney.Format(held)}. Record its refund with the cancellation.");
            if (refund.ExpectedHeld is { } expected && expected != held)
                return Problems.Conflict("concurrency", $"This order now holds {IndianMoney.Format(held)}. Reload it and try again.");
            var errors = new Dictionary<string, string[]>();
            var method = Required(refund.Method, "refund.method", 50, errors);
            var reference = Text(refund.Reference, "refund.reference", 200, errors);
            if (errors.Count > 0) return Results.ValidationProblem(errors);
            await AddRefundAsync(db, o, held, method, reference, note, me.UserId());
        }
        await StockTaker.RestockAsync(db, o);
        OrderEvents.Add(db, o, OrderEventKind.Status, StatusText(o.Status, OrderStatus.Cancelled, note), me.UserId());
        o.Status = OrderStatus.Cancelled;
        return await SaveAsync(db, o, store, StatusCodes.Status200OK, after: () => emails.OrderAsync(EmailKeys.OrderCancelled, o, held));
    }

    private static async Task AddRefundAsync(AppDbContext db, Order o, decimal amount, string method, string? reference, string? note, Guid? by)
    {
        await AddRowAsync(db, o, new OrderPayment
        {
            OrderId = o.Id, Kind = PaymentKind.Refund, Result = PaymentResult.Successful, Method = method, Amount = amount, Reference = reference, Note = note,
            RecordedByUserId = by,
        });
        OrderEvents.Add(db, o, OrderEventKind.Refund, $"Refund: {IndianMoney.Format(amount)} by {method}{Ref(reference)}", by);
    }

    /// <summary>Adds the row and recomputes the order's money from all its rows (spec: same transaction as the payment or refund).</summary>
    private static async Task AddRowAsync(AppDbContext db, Order o, OrderPayment row)
    {
        var rows = await db.OrderPayments.Where(p => p.OrderId == o.Id).ToListAsync();
        db.OrderPayments.Add(row);
        rows.Add(row);
        OrderMoney.Recalculate(o, rows);
    }

    private static Task<Order?> Load(AppDbContext db, string number) =>
        db.Orders.Include(o => o.Lines).FirstOrDefaultAsync(o => o.Number == number);

    /// <summary>
    /// Saves everything in one SaveChanges. The order row is always written (even for a note or a failed payment), so the UPDATE carries
    /// <c>WHERE xmin = @loaded</c> and two actions on the same order can't both pass their checks; the loser gets 409 concurrency.
    /// <paramref name="after"/> (an email) runs only once everything is committed.
    /// </summary>
    private static async Task<IResult> SaveAsync(AppDbContext db, Order o, StoreOptions store, int status, IDbContextTransaction? tx = null,
        Func<Task>? after = null)
    {
        db.Entry(o).Property(x => x.PaymentStatus).IsModified = true;
        try
        {
            await db.SaveChangesAsync();
            if (tx is not null) await tx.CommitAsync(); // a 409 below leaves tx uncommitted: disposed = rolled back
        }
        catch (Exception ex) when (ex is DbUpdateConcurrencyException
            // a racing ship can also lose on the one-invoice-per-order index first; same race, same answer
            || ex.InnerException is Npgsql.PostgresException { SqlState: Npgsql.PostgresErrorCodes.UniqueViolation, ConstraintName: "IX_Invoices_OrderId" })
        {
            return Problems.Conflict("concurrency", "Someone else changed this order at the same time. Reload it and try again.");
        }
        if (after is not null) await after();
        var d = await Build(db, o.Number, store);
        return status == StatusCodes.Status201Created ? Results.Created($"/admin/orders/{o.Number}", d) : Results.Ok(d);
    }

    /// <param name="withAddresses">Every mutation requires orders.manage, so only the GET can pass false.</param>
    private static async Task<AdminOrderDetail?> Build(AppDbContext db, string number, StoreOptions store, bool withAddresses = true)
    {
        var o = await db.Orders.AsNoTracking().Include(x => x.Lines).FirstOrDefaultAsync(x => x.Number == number);
        if (o is null) return null;
        var payments = await db.OrderPayments.AsNoTracking().Where(p => p.OrderId == o.Id).OrderByDescending(p => p.CreatedAt).ThenByDescending(p => p.Id)
            .Select(p => new OrderPaymentDto(p.Id, p.Kind, p.Method, p.Amount, p.Result, p.Reference, p.Note, p.ReturnId, p.RecordedByUserId,
                db.Users.Where(u => u.Id == p.RecordedByUserId).Select(u => u.Email).FirstOrDefault(), p.CreatedAt))
            .ToListAsync();
        var events = await db.OrderEvents.AsNoTracking().Where(e => e.OrderId == o.Id).OrderByDescending(e => e.At).ThenByDescending(e => e.Id)
            .Select(e => new OrderEventDto(e.Id, e.At, e.Kind, e.Text, e.ByUserId, db.Users.Where(u => u.Id == e.ByUserId).Select(u => u.Email).FirstOrDefault()))
            .ToListAsync();
        CustomerRef? customer = null;
        List<AddressItem> saved = [];
        if (o.UserId is { } uid)
        {
            customer = await db.Users.Where(u => u.Id == uid).Select(u => new CustomerRef(u.Id, u.Email!, u.FullName, u.Phone)).FirstOrDefaultAsync();
            if (withAddresses) saved = await db.CustomerAddresses.AsNoTracking().Where(a => a.UserId == uid).OrderByDescending(a => a.IsDefault).ThenBy(a => a.Id)
                .Select(a => new AddressItem(a.Id, a.Label, a.FullName, a.Phone, a.Line1, a.Line2, a.City, a.StateCode, a.Pincode, a.IsDefault))
                .ToListAsync();
        }
        return new AdminOrderDetail(StoreOrderEndpoints.Detail(o) with { UpiLink = UpiLink.Of(o, store), Invoice = await InvoiceEndpoints.RefAsync(db, o.Id) })
        {
            Id = o.Id, Customer = customer, NetTotal = o.Total - o.ReturnedTotal, Held = OrderMoney.Held(o), NextStatuses = OrderTransitions.Next(o.Status),
            Payments = payments, Events = events, SavedAddresses = saved,
        };
    }

    private static IResult InvalidTransition(OrderStatus from, OrderStatus to) =>
        Problems.Conflict("invalid_transition", $"A {from} order can't be marked {to}");

    private static string StatusText(OrderStatus from, OrderStatus to, string? note) =>
        $"Status changed: {from} → {to}" + (note is null ? "" : $". Note: {note}");

    private static string Ref(string? reference) => reference is null ? "" : $" (ref {reference})";

    /// <summary>Positive, at most 2 decimals, within numeric(12,2). Money input is never rounded silently.</summary>
    private static decimal Amount(decimal? amount, Dictionary<string, string[]> errors)
    {
        if (amount is not { } a || a <= 0 || a > Checkout.MaxMoney) errors["amount"] = ["Enter an amount above 0"];
        else if (a != Math.Round(a, 2, MidpointRounding.AwayFromZero)) errors["amount"] = ["Use at most 2 decimals"];
        return amount ?? 0m;
    }

    private static string Required(string? v, string field, int max, Dictionary<string, string[]> errors)
    {
        var t = v?.Trim() ?? "";
        if (t.Length == 0) errors[field] = ["Required"];
        else if (t.Length > max) errors[field] = [$"At most {max} characters"];
        return t;
    }

    /// <summary>Optional text: trimmed, blank becomes null.</summary>
    private static string? Text(string? v, string field, int max, Dictionary<string, string[]> errors)
    {
        var t = string.IsNullOrWhiteSpace(v) ? null : v.Trim();
        if (t?.Length > max) errors[field] = [$"At most {max} characters"];
        return t;
    }
}

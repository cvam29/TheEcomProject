using Ecom.Api.Common;
using Ecom.Api.Data;
using Microsoft.EntityFrameworkCore;

namespace Ecom.Api.Features.Invoices;

/// <summary>Spec §7.7 "When the invoice is issued": gapless numbers per financial year and prefix.</summary>
public static class InvoiceNumbering
{
    /// <summary>
    /// <c>{prefix}{yy-yy}-{seq:D6}</c>, e.g. <c>INV26-27-000123</c>. The atomic upsert is safe for the first number of a series, holds the
    /// series row lock until the caller commits (so numbers are handed out in commit order), and a rollback consumes nothing.
    /// It must run inside the caller's transaction: outside one it would commit on its own and a later failure would leave a gap.
    /// </summary>
    public static async Task<string> NextAsync(AppDbContext db, DateOnly istDate, string prefix)
    {
        if (db.Database.CurrentTransaction is null)
            throw new InvalidOperationException("Invoice numbers must be taken inside the caller's transaction (gapless numbering).");
        var series = prefix + IndiaTime.FinancialYear(istDate);
        // ToListAsync, not SingleAsync: EF would wrap the INSERT in a sub-select to compose LIMIT, which Postgres rejects.
        var seq = (await db.Database.SqlQuery<long>(
            $"INSERT INTO invoice_sequences(series, next) VALUES ({series}, 2) ON CONFLICT (series) DO UPDATE SET next = invoice_sequences.next + 1 RETURNING next - 1 AS \"Value\"")
            .ToListAsync()).Single();
        if (seq > 999_999) throw new InvalidOperationException($"Series {series} is full (999999 numbers).");
        return $"{series}-{seq:D6}";
    }

    /// <summary>
    /// Adds the order's tax invoice (store has a GSTIN) or receipt, dated today in IST, plus its "Invoice" event. Runs in the caller's
    /// transaction; the caller's SaveChanges and commit make it real. The unique partial index on OrderId backs "exactly one per order".
    /// </summary>
    public static async Task<Invoice> IssueAsync(AppDbContext db, Order o, DateTimeOffset now, StoreOptions store, TaxOptions tax, Guid? byUserId)
    {
        var date = IndiaTime.Today(now);
        var kind = store.Gstin is null ? InvoiceKind.Receipt : InvoiceKind.TaxInvoice;
        var invoice = new Invoice
        {
            OrderId = o.Id, Kind = kind, Number = await NextAsync(db, date, tax.InvoicePrefix), InvoiceDate = date,
            FinancialYear = IndiaTime.FinancialYear(date), TaxableTotal = o.TaxableTotal, CgstTotal = o.CgstTotal, SgstTotal = o.SgstTotal,
            IgstTotal = o.IgstTotal, Total = o.Total, CreatedAt = now,
            SupplierLegalName = store.LegalName ?? store.Name, SupplierAddress = store.Address, SupplierGstin = store.Gstin,
            SupplierStateCode = store.StateCode,
        };
        db.Invoices.Add(invoice);
        OrderEvents.Add(db, o, OrderEventKind.Invoice,
            $"{(kind == InvoiceKind.Receipt ? "Receipt" : "Tax invoice")} {invoice.Number} issued ({IndianMoney.Format(o.Total)})", byUserId);
        return invoice;
    }
}

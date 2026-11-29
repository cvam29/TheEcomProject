namespace Ecom.Api.Data;

public enum InvoiceKind { TaxInvoice, Receipt, CreditNote }

/// <summary>
/// An issued GST tax invoice, receipt (store without a GSTIN) or credit note (spec §7.2, §7.7). Exactly one non-credit-note row per order
/// (unique partial index). The amounts are a copy of what the document covers; the document itself is rebuilt from the order snapshot.
/// </summary>
public class Invoice
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid OrderId { get; set; }
    /// <summary>Credit notes only (M8.6).</summary>
    public Guid? ReturnId { get; set; }
    public InvoiceKind Kind { get; set; }
    /// <summary><c>{prefix}{yy-yy}-{seq:D6}</c>, at most 16 characters, gapless per series.</summary>
    public string Number { get; set; } = "";
    /// <summary>The IST calendar day it was issued.</summary>
    public DateOnly InvoiceDate { get; set; }
    /// <summary>"26-27".</summary>
    public string FinancialYear { get; set; } = "";
    public decimal TaxableTotal { get; set; }
    public decimal CgstTotal { get; set; }
    public decimal SgstTotal { get; set; }
    public decimal IgstTotal { get; set; }
    public decimal Total { get; set; }
    /// <summary>The supplier as it was at issue (Store:LegalName/Name, Address, Gstin, StateCode): an issued document never changes (only its dated "Payment status on" line is live).</summary>
    public string SupplierLegalName { get; set; } = "";
    public string? SupplierAddress { get; set; }
    public string? SupplierGstin { get; set; }
    /// <summary>Decides CGST+SGST vs IGST on the issued document (against the order's PlaceOfSupply).</summary>
    public string? SupplierStateCode { get; set; }
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
}

/// <summary>One gapless counter per series (<c>INV26-27</c>, <c>CN26-27</c>). Table <c>invoice_sequences(series, next)</c>.</summary>
public class InvoiceSequence
{
    public string Series { get; set; } = "";
    /// <summary>The next number to hand out.</summary>
    public long Next { get; set; }
}

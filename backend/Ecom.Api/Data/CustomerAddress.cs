namespace Ecom.Api.Data;

/// <summary>A customer's saved address. At most one default per user (partial unique index). Orders keep their own copy.</summary>
public class CustomerAddress
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid UserId { get; set; }
    public string Label { get; set; } = "";
    public string FullName { get; set; } = "";
    public string Phone { get; set; } = "";
    public string Line1 { get; set; } = "";
    public string? Line2 { get; set; }
    public string City { get; set; } = "";
    /// <summary>GST state code (see <see cref="IndianStates"/>).</summary>
    public string StateCode { get; set; } = "";
    public string Pincode { get; set; } = "";
    public bool IsDefault { get; set; }
}

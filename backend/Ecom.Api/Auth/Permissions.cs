namespace Ecom.Api.Auth;

/// <summary>Permission names, stored as role claims of type "permission". One authorization policy per name.</summary>
public static class Permissions
{
    public const string ClaimType = "permission";

    public const string ProductsView = "products.view";
    public const string ProductsManage = "products.manage";
    public const string CategoriesView = "categories.view";
    public const string CategoriesManage = "categories.manage";
    public const string DiscountsView = "discounts.view";
    public const string DiscountsManage = "discounts.manage";
    public const string CustomersView = "customers.view";
    public const string CustomersManage = "customers.manage";
    public const string OrdersView = "orders.view";
    public const string OrdersManage = "orders.manage";
    public const string StaffManage = "staff.manage";
    public const string SettingsManage = "settings.manage";

    public static readonly string[] All =
    [
        ProductsView, ProductsManage, CategoriesView, CategoriesManage, DiscountsView, DiscountsManage,
        CustomersView, CustomersManage, OrdersView, OrdersManage, StaffManage, SettingsManage,
    ];

    public const string OwnerRole = "Owner";

    /// <summary>Seeded roles, per the spec's permission table (§7.2).</summary>
    public static readonly IReadOnlyDictionary<string, string[]> DefaultRoles = new Dictionary<string, string[]>
    {
        [OwnerRole] = All,
        ["Manager"] = All.Except([StaffManage]).ToArray(),
        ["Staff"] = [ProductsView, CategoriesView, CustomersView, OrdersView, OrdersManage],
    };
}

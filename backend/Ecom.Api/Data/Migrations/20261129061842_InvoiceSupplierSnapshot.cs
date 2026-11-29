using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Ecom.Api.Data.Migrations
{
    /// <inheritdoc />
    public partial class InvoiceSupplierSnapshot : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "SupplierAddress",
                table: "Invoices",
                type: "character varying(500)",
                maxLength: 500,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "SupplierGstin",
                table: "Invoices",
                type: "character varying(15)",
                maxLength: 15,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "SupplierLegalName",
                table: "Invoices",
                type: "character varying(200)",
                maxLength: 200,
                nullable: false,
                defaultValue: "");

            migrationBuilder.AddColumn<string>(
                name: "SupplierStateCode",
                table: "Invoices",
                type: "character varying(2)",
                maxLength: 2,
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "SupplierAddress",
                table: "Invoices");

            migrationBuilder.DropColumn(
                name: "SupplierGstin",
                table: "Invoices");

            migrationBuilder.DropColumn(
                name: "SupplierLegalName",
                table: "Invoices");

            migrationBuilder.DropColumn(
                name: "SupplierStateCode",
                table: "Invoices");
        }
    }
}

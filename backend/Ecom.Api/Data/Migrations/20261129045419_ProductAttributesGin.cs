using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Ecom.Api.Data.Migrations
{
    /// <inheritdoc />
    public partial class ProductAttributesGin : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateIndex(
                name: "IX_Products_Attributes",
                table: "Products",
                column: "Attributes")
                .Annotation("Npgsql:IndexMethod", "gin");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_Products_Attributes",
                table: "Products");
        }
    }
}

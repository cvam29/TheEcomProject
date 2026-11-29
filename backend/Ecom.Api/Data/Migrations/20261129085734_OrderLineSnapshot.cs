using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Ecom.Api.Data.Migrations
{
    /// <inheritdoc />
    public partial class OrderLineSnapshot : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "Image",
                table: "OrderLines",
                type: "character varying(2000)",
                maxLength: 2000,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "Options",
                table: "OrderLines",
                type: "jsonb",
                nullable: false,
                defaultValueSql: "'{}'::jsonb"); // hand-edited: the scaffolded defaultValue "" is not valid jsonb

            migrationBuilder.AddColumn<string>(
                name: "ProductSlug",
                table: "OrderLines",
                type: "character varying(200)",
                maxLength: 200,
                nullable: false,
                defaultValue: "");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "Image",
                table: "OrderLines");

            migrationBuilder.DropColumn(
                name: "Options",
                table: "OrderLines");

            migrationBuilder.DropColumn(
                name: "ProductSlug",
                table: "OrderLines");
        }
    }
}

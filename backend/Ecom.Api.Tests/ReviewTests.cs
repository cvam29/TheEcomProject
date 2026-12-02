using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Ecom.Api.Data;
using Ecom.Api.Features.Reviews;
using Microsoft.EntityFrameworkCore;
using static Ecom.Api.Tests.CartHelpers;
using static Ecom.Api.Tests.CatalogHelpers;
using static Ecom.Api.Tests.OrderHelpers;

namespace Ecom.Api.Tests;

[Collection("api")]
public class ReviewTests(ApiFactory f)
{
    private static string GuestPath(string number, string token) => $"/store/orders/{number}/reviews?token={Uri.EscapeDataString(token)}";

    private Task<int> Deliver(string number) =>
        Db(f, db => db.Orders.Where(o => o.Number == number).ExecuteUpdateAsync(s => s.SetProperty(o => o.Status, OrderStatus.Delivered)));

    private Task<string> Slug(Guid variant) =>
        Db(f, db => db.Products.Where(p => p.Variants.Any(v => v.Id == variant)).Select(p => p.Slug).SingleAsync());

    /// <summary>A guest COD order of <paramref name="variants"/> (one each); returns its number and token.</summary>
    private async Task<(string Number, string Token)> GuestOrder(string email, params Guid[] variants)
    {
        var o = await Place(f.Anonymous(), Body(variants.Select(v => Line(v)).ToArray(), email: email));
        return (o.GetProperty("number").GetString()!, o.GetProperty("accessToken").GetString()!);
    }

    private Task<HttpResponseMessage> Post(HttpClient c, string path, Guid variantId, int rating = 5, string? body = "Mixes well") =>
        c.PostAsJsonAsync(path, new { variantId, rating, body });

    private async Task<JsonElement> ProductReviews(Guid variant) => await Ok(f.Anonymous().GetAsync($"/store/products/{await Slug(variant)}/reviews"));

    [Fact]
    public async Task GuestReview_Delivered_Posts_AndShowsOnProduct()
    {
        var v = await OneVariant(f);
        var email = GuestEmail();
        var (number, token) = await GuestOrder(email, v);
        await Deliver(number);

        var res = await Post(f.Anonymous(), GuestPath(number, token), v, rating: 5);
        await Expect(res, HttpStatusCode.Created);
        Assert.Equal("Asha R.", (await res.Json()).GetProperty("name").GetString());

        var list = await ProductReviews(v);
        Assert.Equal((1, 5m), (list.GetProperty("count").GetInt32(), list.GetProperty("average").GetDecimal()));
        var item = Assert.Single(list.GetProperty("reviews").GetProperty("items").EnumerateArray());
        Assert.Equal(("Asha R.", 5, "Mixes well"), (item.GetProperty("name").GetString(), item.GetProperty("rating").GetInt32(), item.GetProperty("body").GetString()));
        var raw = list.GetRawText();
        Assert.DoesNotContain(email, raw);
        Assert.DoesNotContain("Asha Rao", raw);

        var order = await Ok(f.Anonymous().GetAsync($"/store/orders/{number}?token={Uri.EscapeDataString(token)}"));
        Assert.Contains(v, order.GetProperty("reviewedVariantIds").EnumerateArray().Select(x => x.GetGuid()));
    }

    [Fact]
    public async Task Review_OtherVariantOfSameProduct_AlsoMarkedReviewed()
    {
        var vs = await Product(f, [100m, 200m]);
        var (number, token) = await GuestOrder(GuestEmail(), vs);
        await Deliver(number);
        await Expect(await Post(f.Anonymous(), GuestPath(number, token), vs[0]), HttpStatusCode.Created);
        var order = await Ok(f.Anonymous().GetAsync($"/store/orders/{number}?token={Uri.EscapeDataString(token)}"));
        Assert.Equal(vs.Order(), order.GetProperty("reviewedVariantIds").EnumerateArray().Select(x => x.GetGuid()).Order());
    }

    [Fact]
    public async Task Review_NotDelivered_409_not_delivered()
    {
        var v = await OneVariant(f);
        var (number, token) = await GuestOrder(GuestEmail(), v);
        await AssertConflict(await Post(f.Anonymous(), GuestPath(number, token), v), "not_delivered");
        var order = await Ok(f.Anonymous().GetAsync($"/store/orders/{number}?token={Uri.EscapeDataString(token)}"));
        Assert.Empty(order.GetProperty("reviewedVariantIds").EnumerateArray());
    }

    [Fact]
    public async Task Review_WrongToken_404()
    {
        var v = await OneVariant(f);
        var (number, _) = await GuestOrder(GuestEmail(), v);
        await Deliver(number);
        await Expect(await Post(f.Anonymous(), GuestPath(number, "wrong"), v), HttpStatusCode.NotFound);
        await Expect(await Post(f.Anonymous(), $"/store/orders/{number}/reviews", v), HttpStatusCode.NotFound);
        await Expect(await Post(f.Anonymous(), GuestPath("999999999", "wrong"), v), HttpStatusCode.NotFound);
    }

    [Fact]
    public async Task Review_Twice_409_already_reviewed()
    {
        var v = await OneVariant(f);
        var email = GuestEmail();
        var (first, t1) = await GuestOrder(email, v);
        var (second, t2) = await GuestOrder(email.ToUpperInvariant(), v);
        await Deliver(first);
        await Deliver(second);
        await Expect(await Post(f.Anonymous(), GuestPath(first, t1), v), HttpStatusCode.Created);
        await AssertConflict(await Post(f.Anonymous(), GuestPath(second, t2), v), "already_reviewed");
        Assert.Equal(1, (await ProductReviews(v)).GetProperty("count").GetInt32());
    }

    [Theory]
    [InlineData(0)]
    [InlineData(6)]
    public async Task Review_BadRating_400(int rating)
    {
        var v = await OneVariant(f);
        var (number, token) = await GuestOrder(GuestEmail(), v);
        await Deliver(number);
        await Expect(await Post(f.Anonymous(), GuestPath(number, token), v, rating: rating), HttpStatusCode.BadRequest);
    }

    [Fact]
    public async Task Review_VariantNotOnOrder_400_and_BodyTooLong_400()
    {
        var v = await OneVariant(f);
        var other = await OneVariant(f);
        var (number, token) = await GuestOrder(GuestEmail(), v);
        await Deliver(number);
        await Expect(await Post(f.Anonymous(), GuestPath(number, token), other), HttpStatusCode.BadRequest);
        await Expect(await Post(f.Anonymous(), GuestPath(number, token), v, body: new string('x', 2001)), HttpStatusCode.BadRequest);
        // a blank body is fine: stars alone are a review
        await Expect(await Post(f.Anonymous(), GuestPath(number, token), v, body: "   "), HttpStatusCode.Created);
        var item = Assert.Single((await ProductReviews(v)).GetProperty("reviews").GetProperty("items").EnumerateArray());
        Assert.Equal(JsonValueKind.Null, item.GetProperty("body").ValueKind);
    }

    [Fact]
    public async Task CustomerReview_Delivered_Posts_OtherCustomersOrder_404()
    {
        var v = await OneVariant(f);
        var (c, email) = await NewCustomer(f);
        var number = (await Place(c, Body([Line(v)], email: email))).GetProperty("number").GetString()!;
        await Deliver(number);
        var (other, _) = await NewCustomer(f);
        await Expect(await Post(other, $"/store/me/orders/{number}/reviews", v), HttpStatusCode.NotFound);
        // a guest order sent to the customer's email isn't theirs either
        var (guest, _) = await GuestOrder(email, v);
        await Deliver(guest);
        await Expect(await Post(c, $"/store/me/orders/{guest}/reviews", v), HttpStatusCode.NotFound);

        await Expect(await Post(c, $"/store/me/orders/{number}/reviews", v, rating: 4), HttpStatusCode.Created);
        var order = await Ok(c.GetAsync($"/store/me/orders/{number}"));
        Assert.Contains(v, order.GetProperty("reviewedVariantIds").EnumerateArray().Select(x => x.GetGuid()));
    }

    [Fact]
    public async Task ProductReviews_InactiveProduct_404()
    {
        var v = await OneVariant(f, status: "Draft");
        await Expect(await f.Anonymous().GetAsync($"/store/products/{await Slug(v)}/reviews"), HttpStatusCode.NotFound);
    }

    /// <summary>A delivered guest order of a new product, reviewed with <paramref name="rating"/>; returns the variant and the review id.</summary>
    private async Task<(Guid Variant, Guid ReviewId)> Reviewed(int rating = 5)
    {
        var v = await OneVariant(f);
        var (number, token) = await GuestOrder(GuestEmail(), v);
        await Deliver(number);
        var res = await Post(f.Anonymous(), GuestPath(number, token), v, rating: rating);
        await Expect(res, HttpStatusCode.Created);
        return (v, (await res.Json()).GetProperty("id").GetGuid());
    }

    [Fact]
    public async Task AdminHide_RemovesFromStoreAndAverage_UnhideRestores()
    {
        var (v, low) = await Reviewed(rating: 1);
        var (number, token) = await GuestOrder(GuestEmail(), v);
        await Deliver(number);
        await Expect(await Post(f.Anonymous(), GuestPath(number, token), v, rating: 5), HttpStatusCode.Created);
        Assert.Equal(3m, (await ProductReviews(v)).GetProperty("average").GetDecimal());

        var owner = await f.ClientAs("owner@demo.local");
        await Expect(await owner.PostAsync($"/admin/reviews/{low}/hide", null), HttpStatusCode.NoContent);
        var after = await ProductReviews(v);
        Assert.Equal((1, 5m), (after.GetProperty("count").GetInt32(), after.GetProperty("average").GetDecimal()));
        var listed = (await Ok(owner.GetAsync("/admin/reviews?pageSize=100"))).GetProperty("items").EnumerateArray().Single(r => r.GetProperty("id").GetGuid() == low);
        Assert.True(listed.GetProperty("hidden").GetBoolean());
        Assert.Equal(await Slug(v), listed.GetProperty("productSlug").GetString());

        await Expect(await owner.PostAsync($"/admin/reviews/{low}/unhide", null), HttpStatusCode.NoContent);
        Assert.Equal(2, (await ProductReviews(v)).GetProperty("count").GetInt32());
    }

    [Fact]
    public async Task AdminReviews_ViewOnlyCanList_ButNotHide_403()
    {
        var (_, id) = await Reviewed();
        var viewer = await UserWith(f, "products.view");
        await Expect(await viewer.GetAsync("/admin/reviews"), HttpStatusCode.OK);
        await Expect(await viewer.PostAsync($"/admin/reviews/{id}/hide", null), HttpStatusCode.Forbidden);
        var none = await UserWith(f, "orders.view");
        await Expect(await none.GetAsync("/admin/reviews"), HttpStatusCode.Forbidden);
    }

    [Fact]
    public async Task AdminHide_UnknownId_404()
    {
        var owner = await f.ClientAs("owner@demo.local");
        await Expect(await owner.PostAsync($"/admin/reviews/{Guid.NewGuid()}/hide", null), HttpStatusCode.NotFound);
    }

    [Theory]
    [InlineData("Asha Rao", "Asha R.")]
    [InlineData("Asha", "Asha")]
    [InlineData("  Asha  K  rao ", "Asha R.")]
    [InlineData("Asha 😀", "Asha 😀.")] // a whole emoji, never half of one (a lone surrogate fails the insert)
    public void ShortName_FirstNameAndLastInitial(string full, string expected) => Assert.Equal(expected, ReviewEndpoints.ShortName(full));
}

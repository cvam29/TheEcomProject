import { expect, test } from "@playwright/test";
import { API_KEY, API_URL, createProduct, ownerApi, storeApi } from "./helpers";

// Product reviews (docs/superpowers/specs/2026-12-02-product-reviews-design.md): a buyer rates a delivered item from
// the order page, and the product page shows it. Each test makes its own product, so reviews never collide.

/** A guest COD order of one unit of each product's first variant, placed through the store API; its number and token. */
async function guestOrder(...slugs: string[]) {
  const lines = [];
  for (const slug of slugs) lines.push({ variantId: (await storeApi<{ variants: { id: string }[] }>(`/store/products/${slug}`)).variants[0].id, qty: 1 });
  const res = await fetch(`${API_URL}/store/orders`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Api-Key": API_KEY },
    body: JSON.stringify({
      lines,
      email: `rev-${test.info().project.name}-${Date.now()}@example.com`,
      address: { fullName: "Asha Test", phone: "9820014471", line1: "14 Lake View Road", city: "Bengaluru", stateCode: "29", pincode: "560038" },
      paymentMethod: "COD",
    }),
  });
  if (res.status !== 201) throw new Error(`place order: ${res.status} ${await res.text()}`);
  const { number, accessToken } = await res.json();
  return { number: number as string, token: accessToken as string };
}

const deliver = async (number: string) => {
  for (const status of ["Confirmed", "Shipped", "Delivered"]) await ownerApi(`/admin/orders/${number}/status`, { status }, "PATCH");
};

test("buyer_reviews_a_delivered_item_and_it_shows_on_the_product_page", async ({ page }) => {
  const { slug } = await createProduct("Review Tonic");
  const { number, token } = await guestOrder(slug);

  await page.goto(`/orders/${number}?token=${token}`);
  await expect(page.getByText("Rate Review Tonic")).toHaveCount(0); // not delivered yet

  await deliver(number);
  await page.reload();
  await page.getByText("Rate Review Tonic").click();
  await page.getByLabel("4 stars").check();
  await page.getByLabel("Your review (optional)").fill("Tastes fine, works well.");
  await page.getByRole("button", { name: "Post review" }).click();
  await expect(page.locator("main")).toContainText("You reviewed this");
  await expect(page.getByText("Rate Review Tonic")).toHaveCount(0);

  await page.goto(`/products/${slug}`);
  await expect(page.getByLabel("Average rating 4 out of 5")).toBeVisible();
  const reviews = page.getByRole("region", { name: "Reviews" });
  await expect(reviews.getByLabel("Rated 4 out of 5")).toBeVisible();
  await expect(reviews).toContainText("Asha T.");
  await expect(reviews).toContainText("Tastes fine, works well.");
  await expect(page.locator("main")).not.toContainText("@example.com");

  const { items } = await ownerApi<{ items: { id: string; productSlug: string }[] }>("/admin/reviews?pageSize=100");
  await ownerApi(`/admin/reviews/${items.find((r) => r.productSlug === slug)!.id}/hide`, {});
  await page.reload();
  await expect(reviews).toContainText("No reviews yet");
});

test("review_without_stars_shows_the_reason_and_keeps_the_text", async ({ page }) => {
  const { slug } = await createProduct("Review Syrup");
  const { number, token } = await guestOrder(slug);
  await deliver(number);

  await page.goto(`/orders/${number}?token=${token}`);
  await page.getByText("Rate Review Syrup").click();
  await page.getByLabel("Your review (optional)").fill("Forgot the stars");
  await page.getByRole("button", { name: "Post review" }).click();
  await expect(page.locator("main").getByRole("alert")).toHaveText("Choose 1 to 5 stars");
  await expect(page.getByLabel("Your review (optional)")).toHaveValue("Forgot the stars");
});

test("two_products_with_the_same_name_each_get_a_rate_box", async ({ page }) => {
  const first = await createProduct("Twin Tonic");
  const second = await createProduct("Twin Tonic");
  const { number, token } = await guestOrder(first.slug, second.slug);
  await deliver(number);

  await page.goto(`/orders/${number}?token=${token}`);
  await expect(page.getByText("Rate Twin Tonic")).toHaveCount(2);
});

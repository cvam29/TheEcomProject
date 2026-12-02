import { expect, test } from "@playwright/test";
import { API_KEY, API_URL, loginAs, ownerApi, productAndOrder } from "./helpers";

// Product reviews (docs/superpowers/specs/2026-12-02-product-reviews-design.md): staff hide a review from the Reviews page.

test("owner_hides_a_review_and_it_leaves_the_product_page", async ({ page }) => {
  const { product, variantId, number, ...placed } = await productAndOrder();
  const token = (placed as unknown as { accessToken: string }).accessToken;
  for (const status of ["Confirmed", "Shipped", "Delivered"]) await ownerApi(`/admin/orders/${number}/status`, { status }, "PATCH");
  const res = await fetch(`${API_URL}/store/orders/${number}/reviews?token=${encodeURIComponent(token)}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Api-Key": API_KEY },
    body: JSON.stringify({ variantId, rating: 2, body: "Arrived late" }),
  });
  expect(res.status).toBe(201);
  const count = async () => {
    const r = await fetch(`${API_URL}/store/products/${product.slug}/reviews`, { headers: { "X-Api-Key": API_KEY } });
    return ((await r.json()) as { count: number }).count;
  };
  expect(await count()).toBe(1);

  await loginAs(page, "owner@demo.local");
  await page.getByRole("navigation").getByRole("link", { name: "Reviews" }).click();
  const row = page.getByRole("row").filter({ hasText: product.name });
  await expect(row).toContainText("Arrived late");
  await expect(row).toContainText("Shown");
  await row.getByRole("button", { name: "Hide" }).click();
  await expect(page.getByText("Review hidden. It no longer shows on the product page.")).toBeVisible();
  await expect(row).toContainText("Hidden");
  expect(await count()).toBe(0);

  await row.getByRole("button", { name: "Unhide" }).click();
  await expect(row).toContainText("Shown");
  expect(await count()).toBe(1);
});

import { test, expect } from "@playwright/test";
import { loginAs, uniq } from "./helpers";

test("create_category_and_child", async ({ page }) => {
  const parent = uniq("Par");
  const child = uniq("Kid");
  const main = page.getByRole("main");
  await loginAs(page, "owner@demo.local");
  await page.getByRole("navigation").getByRole("link", { name: "Categories" }).click();
  await page.getByRole("link", { name: "New category" }).first().click();
  await main.getByLabel("Name").fill(parent);
  await main.getByRole("button", { name: "Create category" }).click();
  await expect(page).toHaveURL("/categories");
  await expect(main.getByRole("status")).toHaveText("Category created.");
  await expect(main.getByRole("row", { name: parent })).toContainText(parent.toLowerCase()); // the generated slug

  await page.getByRole("link", { name: "New category" }).first().click();
  await main.getByLabel("Name").fill(child);
  await main.getByLabel("Parent category").selectOption({ label: parent });
  await main.getByRole("button", { name: "Create category" }).click();
  await expect(page).toHaveURL("/categories");
  const names = await main.getByRole("row").evaluateAll((rows) => rows.map((r) => r.textContent ?? ""));
  const p = names.findIndex((t) => t.includes(parent));
  expect(p).toBeGreaterThan(0);
  expect(names.findIndex((t) => t.includes(child))).toBe(p + 1); // the child sits right under its parent
});

test("duplicate_slug_shows_the_field", async ({ page }) => {
  const slug = uniq("dup");
  const main = page.getByRole("main");
  await loginAs(page, "owner@demo.local");
  for (const name of [uniq("A"), uniq("B")]) {
    await page.goto("/categories/new");
    await main.getByLabel("Name").fill(name);
    await main.getByLabel("Slug").fill(slug);
    await main.getByRole("button", { name: "Create category" }).click();
  }
  await expect(page).toHaveURL("/categories/new");
  await expect(main.getByLabel("Slug")).toHaveAccessibleDescription(/slug is already in use/i);
  await expect(main.getByLabel("Slug")).toHaveValue(slug); // input survives the error
});

test("category_with_children_cannot_be_deleted", async ({ page }) => {
  const parent = uniq("Par");
  const main = page.getByRole("main");
  await loginAs(page, "owner@demo.local");
  await page.goto("/categories/new");
  await main.getByLabel("Name").fill(parent);
  await main.getByRole("button", { name: "Create category" }).click();
  await page.getByRole("link", { name: "New category" }).first().click();
  await main.getByLabel("Name").fill(uniq("Kid"));
  await main.getByLabel("Parent category").selectOption({ label: parent });
  await main.getByRole("button", { name: "Create category" }).click();
  await main.getByRole("link", { name: parent, exact: true }).click();
  await main.getByRole("button", { name: "Delete category" }).click();
  await expect(main.getByRole("alert")).toContainText("sub-categories");
});

// No JavaScript: Move up / Move down are plain submit buttons posting the new order.
test("reorder_categories_persists", async ({ browser, baseURL }) => {
  const context = await browser.newContext({ javaScriptEnabled: false, baseURL });
  const page = await context.newPage();
  const [a, b] = [uniq("Ord"), uniq("Ord")];
  const main = page.getByRole("main");
  await loginAs(page, "owner@demo.local");
  for (const name of [a, b]) {
    await page.goto("/categories/new");
    await main.getByLabel("Name").fill(name);
    await main.getByRole("button", { name: "Create category" }).click();
    await expect(page).toHaveURL(/\/categories(\?|$)/);
  }
  const order = async () => {
    const rows = await main.getByRole("row").allTextContents();
    return [rows.findIndex((t) => t.includes(a)), rows.findIndex((t) => t.includes(b))];
  };
  let [ia, ib] = await order();
  expect(ia).toBeLessThan(ib);
  await main.getByRole("button", { name: `Move ${b} up` }).click();
  await page.reload();
  [ia, ib] = await order();
  expect(ib).toBeLessThan(ia);
  await context.close();
});

test("staff_sees_categories_read_only", async ({ page }) => {
  const main = page.getByRole("main");
  await loginAs(page, "owner@demo.local");
  const name = uniq("Seen");
  await page.goto("/categories/new");
  await main.getByLabel("Name").fill(name);
  await main.getByRole("button", { name: "Create category" }).click();
  await page.getByRole("button", { name: "Log out" }).click();

  await loginAs(page, "staff@demo.local"); // categories.view only
  await page.goto("/categories");
  await expect(main.getByRole("heading", { level: 1, name: "Categories" })).toBeVisible();
  await expect(main.getByRole("row", { name })).toBeVisible();
  await expect(main.getByRole("link", { name: "New category" })).toHaveCount(0);
  await expect(main.getByRole("button", { name: /Move/ })).toHaveCount(0);
  await expect(main.getByRole("link", { name })).toHaveCount(0);
  await page.goto("/categories/new");
  await expect(page).toHaveURL("/403");
});

// No JavaScript: the delete card is a real POST to its Server Action, so deleting works and a refusal is shown.
test("delete_category_without_javascript", async ({ browser, baseURL }) => {
  const context = await browser.newContext({ javaScriptEnabled: false, baseURL });
  const page = await context.newPage();
  const main = page.getByRole("main");
  const [parent, child, lone] = [uniq("Par"), uniq("Kid"), uniq("Lone")];
  await loginAs(page, "owner@demo.local");
  for (const [name, under] of [[parent], [child, parent], [lone]]) {
    await page.goto("/categories/new");
    await main.getByLabel("Name").fill(name!);
    if (under) await main.getByLabel("Parent category").selectOption({ label: under });
    await main.getByRole("button", { name: "Create category" }).click();
    await expect(page).toHaveURL(/\/categories(\?|$)/);
  }

  await main.getByRole("link", { name: parent, exact: true }).click();
  await main.getByRole("button", { name: "Delete category" }).click();
  await expect(main.getByRole("alert")).toContainText("sub-categories");

  await page.goto("/categories");
  await main.getByRole("link", { name: lone, exact: true }).click();
  await main.getByRole("button", { name: "Delete category" }).click();
  await expect(page).toHaveURL(/\/categories(\?|$)/);
  await expect(main.getByRole("status")).toHaveText("Category deleted.");
  await expect(main.getByRole("row", { name: lone })).toHaveCount(0);
  await context.close();
});

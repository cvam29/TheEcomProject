import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { COMPOSE, noJs, ownerApi, ROOT, storeApi } from "./helpers";

// SF1a: the app foundation and the home page. The listing and product tests arrive with SF1b.
// Runs with one worker, phone project first (playwright.config.ts): the first test here must make the build's first
// catalog calls, and the last one changes shared data.

const HEADLINE = "Read the label before you buy";
const only = (project: string) => test.skip(test.info().project.name !== project, `${project} project only`);
const wordmark = (page: Page) => page.getByRole("banner").getByRole("link", { name: "Demo Store", exact: true });

test("shopper_ip_is_forwarded", async ({ browser }) => {
  only("phone");
  const since = new Date(Date.now() - 2000).toISOString();
  const context = await browser.newContext({ extraHTTPHeaders: { "X-Forwarded-For": "203.0.113.9" } });
  const page = await context.newPage();
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(HEADLINE);
  await context.close();

  // The e2e API logs the client IP it saw for each request at Debug.
  const logs = execFileSync("docker", [...COMPOSE, "logs", "api", "--no-log-prefix", "--since", since], { cwd: ROOT }).toString();
  expect(logs).toMatch(/Client IP 203\.0\.113\.9 for GET \/store\//);
});

test("home_shows_hero_product_collection_and_category_tree", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(HEADLINE);

  const hero = page.locator("a.hero-p");
  await expect(hero).toHaveAttribute("href", "/products/whey-protein-isolate");
  const panel = hero.locator(".facts");
  await expect(panel.locator("h3")).toHaveText("Label facts");
  const row = (label: string) => panel.locator("dl > div").filter({ has: page.locator("dt", { hasText: label }) });
  await expect(row("Servings").locator("dd")).toHaveText("30");
  await expect(row("Diet").locator("dd")).toHaveText("Veg");
  await expect(row("Diet").locator('[data-mark="veg"]')).toHaveCount(1);

  await expect(page.getByRole("region", { name: "Shop by goal" }).getByRole("link", { name: "Muscle gain" })).toHaveAttribute(
    "href",
    "/products?goal=Muscle+gain",
  );

  const best = page.getByRole("region", { name: "Bestsellers" });
  await expect(best.locator(".pcard .name")).toHaveText(["Whey Protein Isolate", "Creatine Monohydrate", "Daily Multivitamin", "Pre-Workout Energy"]);
  const first = best.locator(".pcard").first();
  await expect(first).toContainText("From");
  await expect(first).toContainText("₹3,499");
  await expect(first.locator(".was")).toHaveText("₹3,999");
  await expect(first.locator(".save")).toHaveText("Save ₹500");

  const cats = page.getByRole("region", { name: "Categories" });
  for (const [name, slug] of [
    ["Protein", "protein"],
    ["Whey protein", "whey-protein"],
    ["Plant protein", "plant-protein"],
    ["Vitamins", "vitamins"],
    ["Pre and post workout", "pre-post-workout"],
  ])
    await expect(cats.getByRole("link", { name, exact: true })).toHaveAttribute("href", `/products?category=${slug}`);

  await expect(wordmark(page)).toBeVisible();
  await expect(page.getByRole("banner")).toContainText("Free delivery on orders over ₹999");
  await expect(page.locator(".promise")).toContainText("Delivery ₹79");
  await expect(page.locator(".promise")).toContainText("Free on orders over ₹999");
  const footer = page.getByRole("contentinfo");
  await expect(footer).toContainText("Demo Store Private Limited");
  await expect(footer).toContainText("GSTIN 29ABCDE1234F1Z5");
});

test("unknown_product_slug_is_the_not_found_page", async ({ page }) => {
  const res = await page.goto("/products/no-such-thing");
  expect(res?.status()).toBe(404);
  await expect(wordmark(page)).toBeVisible();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("We can't find that page");
  await expect(page.getByRole("main")).toContainText("The link may be old, or the product may no longer be sold.");
  await expect(page.getByRole("main").getByRole("link", { name: "Shop all supplements" })).toHaveAttribute("href", "/products");
});

test("no_api_key_in_client_bundles", async ({ request }) => {
  only("phone");
  const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(dir, e.name)) : [join(dir, e.name)]));
  const statics = files(resolve(__dirname, "../.next-e2e/static"));
  expect(statics.length).toBeGreaterThan(0);
  for (const f of statics) {
    const text = readFileSync(f, "latin1");
    expect(text.includes("e2e-key"), f).toBe(false);
    expect(text.includes("NEXT_PUBLIC_"), f).toBe(false);
  }
  const html = await (await request.get("/")).text();
  expect(html).not.toContain("e2e-key");
  expect(html).not.toContain("NEXT_PUBLIC_");
});

test("no_sideways_scroll_and_44px_targets", async ({ page }) => {
  only("phone");
  for (const width of [375, 768, 1024]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(HEADLINE);
    const { scrollWidth, innerWidth, small } = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
      small: [...document.querySelectorAll("a, button, input, select, summary")]
        .map((el) => ({ el, r: el.getBoundingClientRect() }))
        .filter(({ el, r }) => r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== "hidden")
        .filter(({ r }) => r.width < 44 || r.height < 44)
        .map(({ el, r }) => `${el.outerHTML.slice(0, 80)} ${Math.round(r.width)}x${Math.round(r.height)}`),
    }));
    expect(scrollWidth, `sideways scroll at ${width}`).toBeLessThanOrEqual(innerWidth);
    expect(small, `targets under 44px at ${width}`).toEqual([]);
  }
});

test("reduced_motion_shows_the_final_state_at_once", async ({ browser }) => {
  const context = await browser.newContext({ reducedMotion: "reduce", viewport: test.info().project.use.viewport });
  const page = await context.newPage();
  await page.goto("/missing");
  await wordmark(page).click(); // a client-side navigation, which is when blocks would animate in
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(HEADLINE);
  let at = 0;
  for (const ms of [0, 100, 300]) {
    await page.waitForTimeout(ms - at);
    at = ms;
    const styles = await page.evaluate(() =>
      [...document.querySelectorAll("main [data-page] > *, .hero-p svg, .hero-p .facts, .hero-p .facts .bar")].map((el) => {
        const s = getComputedStyle(el);
        return `${el.tagName}.${el.getAttribute("class") ?? ""}: ${s.opacity} ${s.transform}`;
      }),
    );
    expect(styles.length).toBeGreaterThan(4);
    expect(styles.filter((s) => !s.endsWith(": 1 none")), `at ${ms}ms`).toEqual([]);
  }
  await context.close();
});

test("home_works_with_javascript_off", async ({ browser }) => {
  only("phone");
  const context = await noJs(browser);
  const page = await context.newPage();
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(HEADLINE);
  await expect(page.locator("a.hero-p")).toBeVisible();
  await expect(page.getByRole("region", { name: "Bestsellers" }).locator(".pcard")).toHaveCount(4);
  await expect(page.getByRole("region", { name: "Categories" }).getByRole("link", { name: "Vitamins" })).toBeVisible();
  await expect(page.getByRole("contentinfo")).toContainText("Demo Store Private Limited");

  // Page elements, not the shapes inside the drawn tub (its ground shadow is a translucent ellipse).
  const faded = await page.evaluate(() =>
    [...document.querySelectorAll("main, main *")]
      .filter((el) => !el.parentElement?.closest("svg") && parseFloat(getComputedStyle(el).opacity) < 1)
      .map((el) => el.outerHTML.slice(0, 80)),
  );
  expect(faded).toEqual([]);
  await expect(page.locator("main [hidden]")).toHaveCount(0);

  await page.locator("summary", { hasText: "Menu" }).click();
  await expect(page.locator(".menu nav").getByRole("link", { name: "Whey protein" })).toBeVisible();

  const search = page.locator('form[role="search"]');
  await expect(search).toHaveAttribute("method", "get");
  await expect(search).toHaveAttribute("action", "/products");
  await expect(search.locator('input[name="q"]')).toHaveCount(1);

  // The server HTML itself: nothing starts hidden.
  const html = await (await page.request.get("/")).text();
  expect(html).not.toMatch(/style="[^"]*opacity:\s*0/);
  await context.close();
});

test("home_without_collections_shows_newest_products", async ({ page }) => {
  only("desktop");
  test.setTimeout(120_000);
  const collections = await ownerApi<{ id: string; slug: string }[]>("/admin/collections");
  const id = collections.find((c) => c.slug === "bestsellers")!.id;
  const c = await ownerApi<{ name: string; slug: string; description: string | null; imageUrl: string | null }>(`/admin/collections/${id}`);
  const setActive = (isActive: boolean) =>
    ownerApi(`/admin/collections/${id}`, { name: c.name, slug: c.slug, description: c.description, imageUrl: c.imageUrl, isActive }, "PUT");
  const newest = (await storeApi<{ items: { name: string }[] }>("/store/products?sort=newest&pageSize=4")).items.map((p) => p.name);

  await setActive(false);
  try {
    // The catalog is cached for up to 60 seconds.
    await expect(async () => {
      await page.goto("/");
      await expect(page.getByRole("heading", { name: "Bestsellers" })).toHaveCount(0);
      await expect(page.getByRole("region", { name: "New in" }).locator(".pcard .name")).toHaveText(newest);
    }).toPass({ timeout: 90_000, intervals: [5_000] });
  } finally {
    await setActive(true);
  }
});

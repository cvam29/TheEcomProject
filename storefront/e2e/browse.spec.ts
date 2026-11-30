import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { addToCart, COMPOSE, createProduct, noJs, ownerApi, ROOT, storeApi } from "./helpers";

// SF1: browse. SF1a built the app foundation and the home page; SF1b the listing (/products) and the product page.
// Runs with one worker, phone project first (playwright.config.ts): the first test here must make the build's first
// catalog calls, and the last one changes shared data. Products made here (Vitamins, ₹999, no goal) get a unique slug
// per project and stay in the catalog, so listing counts are only asserted for filtered views.

const HEADLINE = "Read the label before you buy";
const only = (project: string) => test.skip(test.info().project.name !== project, `${project} project only`);
const wordmark = (page: Page) => page.getByRole("banner").getByRole("link", { name: "Demo Store", exact: true });
const h1 = (page: Page) => page.getByRole("heading", { level: 1 });
/** The listing's "<n> products" line under its title. */
const count = (page: Page) => page.locator(".page-t + p");
const names = async (page: Page) => (await page.locator(".grid .pcard .name").allTextContents()).sort();
/** Opens "Filter and sort" where it is a closed <details> (phone widths); on desktop the form always shows. */
async function openFilters(page: Page) {
  const details = page.locator("details.filters");
  if ((await details.locator("> summary").isVisible()) && !(await details.evaluate((d) => (d as HTMLDetailsElement).open)))
    await details.locator("> summary").click();
}
/** The product page's top block: gallery, price, picker, availability, buy row. */
const top = (page: Page) => page.locator("div.pdp");

test("shopper_ip_is_forwarded", async ({ browser }) => {
  only("phone");
  const since = new Date(Date.now() - 2000).toISOString();
  const context = await browser.newContext({ extraHTTPHeaders: { "X-Forwarded-For": "203.0.113.9" } });
  const page = await context.newPage();
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(HEADLINE);
  // The catalog getters are cached for 60s, so another spec may have made their calls already; the cart's calls are
  // never cached, so the IP is seen on a GET /store/ whatever ran first.
  await addToCart(page, "/products/daily-multivitamin");
  await page.goto("/cart");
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

test("listing_filters_by_attribute_and_category_through_the_url", async ({ page }) => {
  await page.goto("/products");
  await expect(h1(page)).toHaveText("All supplements");
  const all = await count(page).textContent();
  const phone = test.info().project.name === "phone";
  const summary = page.locator(".filters > summary");
  await expect(summary).toBeVisible({ visible: phone });

  await openFilters(page);
  const muscle = page.locator(".filters").getByRole("checkbox", { name: "Muscle gain" });
  await muscle.check(); // with JavaScript the form submits itself
  await expect(page).toHaveURL(/[?&]goal=Muscle\+gain/);
  await expect(count(page)).toHaveText("4 products");
  expect(await names(page)).toEqual(["Creatine Monohydrate", "Pea and Rice Protein", "Whey Protein Concentrate", "Whey Protein Isolate"]);
  const chip = page.getByRole("link", { name: "Remove filter Muscle gain" });
  await expect(chip).toHaveText("Muscle gain");
  if (phone) await expect(summary).toHaveText("Filter and sort (1)");

  await chip.click();
  await expect(page).not.toHaveURL(/goal=/);
  await expect(count(page)).toHaveText(all!);
  await expect(muscle).not.toBeChecked(); // the form follows the URL
  await expect(page.locator(".chips")).toHaveCount(0);

  await openFilters(page);
  const whey = page.locator(".filters").getByRole("link", { name: "Whey protein", exact: true });
  await expect(whey).toHaveAttribute("href", "/products?category=whey-protein");
  await whey.click();
  await expect(page).toHaveURL(/\/products\?category=whey-protein$/);
  await expect(h1(page)).toHaveText("Whey protein");
  await expect(whey).toHaveAttribute("aria-current", "page");
});

test("listing_price_and_sort_params_reach_the_api", async ({ page }) => {
  await page.goto("/products?sort=price_asc");
  await expect(page.locator(".grid .pcard .name").first()).toHaveText("Daily Multivitamin");
  await expect(page.locator('select[name="sort"]')).toHaveValue("price_asc");

  await page.goto("/products?minPrice=800&maxPrice=900");
  await expect(count(page)).toHaveText("2 products");
  expect(await names(page)).toEqual(["Creatine Monohydrate", "Fish Oil Omega-3"]);
  await expect(page.getByRole("link", { name: "Remove filter From ₹800" })).toHaveText("From ₹800");
  await expect(page.getByRole("link", { name: "Remove filter Up to ₹900" })).toHaveText("Up to ₹900");
  await expect(page.locator('input[name="minPrice"]')).toHaveValue("800");
  await expect(page.locator('input[name="maxPrice"]')).toHaveValue("900");
  await expect(page.locator(".chips").getByRole("link", { name: "Clear all" })).toHaveAttribute("href", "/products");
  await expect(page.getByRole("main")).toContainText("Showing 1 to 2 of 2");
});

test("listing_search_no_results_shows_the_empty_state", async ({ page }) => {
  await page.goto("/products?q=zinc");
  await expect(h1(page)).toHaveText("Results for “zinc”");
  await expect(count(page)).toHaveText("0 products");
  const notice = page.locator(".notice");
  await expect(notice.locator("b")).toHaveText("Nothing matches these filters");
  await expect(notice.getByRole("link", { name: "see all supplements" })).toHaveAttribute("href", "/products");
  await expect(page.locator('input[type="hidden"][name="q"]')).toHaveValue("zinc"); // a filter keeps the search
});

test("listing_unknown_filter_key_is_ignored_not_an_error", async ({ page }) => {
  // The catalog cache serves a stale entry once after 60 seconds while it refreshes, and another spec may have added
  // products since a key was last filled: compare the counts again until both entries are fresh.
  let all: string | null = null;
  for (const url of [
    "/products?nope=1",
    "/products?brand=Demo+Labs&goal=&sort=bogus&minPrice=abc&page=-3",
    // numbers the API can't bind (int32 overflow, exponent form) are dropped too, not sent for a 400
    "/products?page=3000000000&minPrice=1e30&maxPrice=0.0000001",
    "/products?page=1e21",
  ]) {
    await expect(async () => {
      await page.goto("/products");
      all = await count(page).textContent();
      const res = await page.goto(url);
      expect(res?.status(), url).toBe(200);
      await expect(h1(page)).toHaveText("All supplements");
      await expect(page.locator(".chips")).toHaveCount(0);
      await expect(count(page)).toHaveText(all!, { timeout: 1_000 });
    }).toPass({ timeout: 30_000 });
  }
  // a page past the last one keeps the count, has no 'Nothing matches' notice and links back to the last page
  await expect(async () => {
    await page.goto("/products");
    all = await count(page).textContent();
    await page.goto("/products?page=9");
    await expect(count(page)).toHaveText(all!, { timeout: 1_000 });
  }).toPass({ timeout: 30_000 });
  await expect(page.locator(".notice")).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Previous", exact: true })).toHaveAttribute("href", "/products");
});

test("product_option_links_change_url_price_and_image_tint", async ({ page }) => {
  await page.goto("/products/whey-protein-isolate");
  await expect(h1(page)).toHaveText("Whey Protein Isolate");
  const price = top(page).locator(".price").first();
  const gallery = page.locator(".gallery");
  const opt = (name: string) => top(page).locator(".opts").getByRole("link", { name, exact: true });
  await expect(price).toContainText("₹3,499");
  await expect(price.locator(".was")).toHaveText("₹3,999");
  await expect(price.locator(".save")).toHaveText("Save ₹500");
  await expect(gallery).toHaveAttribute("data-tint", "#6b3f2a");
  await expect(opt("Chocolate")).toHaveAttribute("aria-current", "true");
  await expect(opt("1 kg")).toHaveAttribute("aria-current", "true");
  await expect(opt("Mango")).not.toHaveAttribute("aria-current");

  await gallery.evaluate((el) => el.setAttribute("data-kept", "1"));
  await opt("Mango").click();
  await expect(page).toHaveURL(/\?Size=1\+kg&Flavour=Mango$/);
  await expect(gallery).toHaveAttribute("data-tint", "#f2a20c");
  // The page stays mounted across option links, so the tile and the price change from their old values.
  await expect(gallery).toHaveAttribute("data-kept", "1");

  await opt("Chocolate").click();
  await expect(gallery).toHaveAttribute("data-tint", "#6b3f2a");
  await opt("2 kg").click();
  await expect(page).toHaveURL(/\?Size=2\+kg&Flavour=Chocolate$/);
  await expect(price).toContainText("₹6,499");
  await expect(price.locator(".was")).toHaveCount(0);

  await page.goto("/products/whey-protein-isolate?Size=1+kg&Flavour=Kesar+pista");
  await expect(opt("2 kg")).toHaveAttribute("href", /\?Size=2\+kg&Flavour=Chocolate$/); // 2 kg Kesar pista doesn't exist
  await expect(top(page).locator(".lbl", { hasText: "Flavour" })).toHaveText("Flavour: Kesar pista");
});

test("product_out_of_stock_variant_disables_add_to_cart", async ({ page }) => {
  const buy = top(page).locator("form.buy");
  await page.goto("/products/whey-protein-isolate?Size=2+kg&Flavour=Mango");
  await expect(top(page).locator(".dot")).toHaveText("Out of stock");
  await expect(buy.locator(".btn")).toHaveText("Out of stock");
  await expect(buy.locator(".btn")).toBeDisabled();

  await page.goto("/products/bcaa-recovery");
  await expect(buy.locator(".btn")).toHaveText("Out of stock");
  await expect(buy.locator(".btn")).toBeDisabled();

  await page.goto("/products/whey-protein-isolate?Size=1+kg&Flavour=Kesar+pista");
  await expect(top(page).locator(".dot")).toHaveText("Only a few left");

  await page.goto("/products/whey-protein-isolate");
  await expect(top(page).locator(".dot")).toHaveText("In stock");
  await expect(buy.getByRole("button", { name: "Add to cart" })).toBeEnabled();
});

test("product_label_panel_lists_public_attributes_only", async ({ page }) => {
  const type = (await ownerApi<{ id: string; name: string }[]>("/admin/product-types")).find((t) => t.name === "Supplement")!;
  // A private attribute on the type (added once per stack), with a value on a product: never on the page.
  const { attributes } = await ownerApi<{ attributes: { key: string }[] }>(`/admin/product-types/${type.id}`);
  if (!attributes.some((a) => a.key === "batch_code"))
    await ownerApi(`/admin/product-types/${type.id}/attributes`, { key: "batch_code", label: "Batch code", kind: "Text", isFilterable: false, isPublic: false });
  const { slug } = await createProduct("Batch Check", { brand: "Demo Labs", diet: "Veg", servings: 10, batch_code: "BATCH-SECRET-42" });

  await page.goto(`/products/${slug}`);
  await expect(page.locator(".facts dt")).toHaveText(["Brand", "Diet", "Servings"]);
  expect(await (await page.request.get(`/products/${slug}`)).text()).not.toContain("BATCH-SECRET-42");

  await page.goto("/products/whey-protein-isolate");
  const facts = page.locator(".facts");
  await expect(facts.locator("dt")).toHaveText(["Brand", "Goal", "Diet", "Servings", "Expiry"]);
  await expect(facts.locator("dl > div", { has: page.locator("dt", { hasText: "Diet" }) }).locator('[data-mark="veg"]')).toHaveCount(1);
  await expect(facts.locator(".foot")).toHaveText("Check the pack for the full ingredient list");
});

test("product_without_variants_or_images_renders", async ({ page }) => {
  // The API refuses a product with no variants, so this is the barest one it takes: one variant with an uncoloured
  // option, no images and no diet (so no mark).
  const { slug } = await createProduct("Plain Powder");
  const res = await page.goto(`/products/${slug}`);
  expect(res?.status()).toBe(200);
  await expect(h1(page)).toHaveText("Plain Powder");
  await expect(page.locator(".gallery").getByRole("img", { name: "Plain Powder" })).toBeVisible();
  await expect(page.locator(".gallery")).toHaveAttribute("data-tint", "#b9bdd0");
  await expect(page.locator(".pdp [data-mark]")).toHaveCount(0);
  await expect(page.locator(".opts")).toHaveCount(0);
  await expect(top(page).locator(".price").first()).toContainText("₹999");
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
  await addToCart(page, "/products/whey-protein-isolate"); // so /cart and /checkout have a line, a stepper and forms
  for (const width of [375, 768, 1024])
    for (const path of ["/", "/products", "/products/whey-protein-isolate", "/cart", "/checkout"]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(path);
      await expect(h1(page)).toBeVisible();
      await openFilters(page); // measure the filter form too where it starts folded
      const { scrollWidth, innerWidth, small } = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
        small: [...document.querySelectorAll("a, button, input, select, summary")]
          // A checkbox's or radio's target is its whole label.
          .map((el) => (el.matches("input[type=checkbox], input[type=radio]") ? (el.closest("label.check, label.pick") ?? el) : el))
          .map((el) => ({ el, r: el.getBoundingClientRect() }))
          .filter(({ el, r }) => r.width > 0 && r.height > 0 && el.checkVisibility() && getComputedStyle(el).visibility !== "hidden")
          .filter(({ r }) => r.width < 44 || r.height < 44)
          .map(({ el, r }) => `${el.outerHTML.slice(0, 80)} ${Math.round(r.width)}x${Math.round(r.height)}`),
      }));
      expect(scrollWidth, `sideways scroll on ${path} at ${width}`).toBeLessThanOrEqual(innerWidth);
      expect(small, `targets under 44px on ${path} at ${width}`).toEqual([]);
      if (path === "/products" && width >= 900) await expect(page.locator(".filters > summary")).toBeHidden();
    }
});

test("reduced_motion_shows_the_final_state_at_once", async ({ browser }) => {
  const context = await browser.newContext({ reducedMotion: "reduce", viewport: test.info().project.use.viewport });
  const page = await context.newPage();
  /** Every page block (and the hero's parts) fully opaque and untransformed at 0, 100 and 300ms. */
  const settled = async (min: number) => {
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
      expect(styles.length).toBeGreaterThanOrEqual(min);
      expect(styles.filter((s) => !s.endsWith(": 1 none")), `${page.url()} at ${ms}ms`).toEqual([]);
    }
  };
  await page.goto("/missing");
  await wordmark(page).click(); // a client-side navigation, which is when blocks would animate in
  await expect(h1(page)).toHaveText(HEADLINE);
  await settled(5);

  await page.getByRole("main").getByRole("link", { name: "Shop all supplements" }).click();
  await expect(h1(page)).toHaveText("All supplements");
  await settled(2);

  await page.locator(".pcard", { hasText: "Whey Protein Isolate" }).click();
  await expect(h1(page)).toHaveText("Whey Protein Isolate");
  await settled(4);

  await top(page).locator(".opts").getByRole("link", { name: "2 kg" }).click();
  await expect(top(page).locator(".lbl").first()).toHaveText("Size: 2 kg"); // the new variant is on the page
  // No retrying from here: the figure and the tile colour must already be final.
  expect(await top(page).locator(".price").first().textContent()).toContain("₹6,499");
  const tint = await page.locator(".gallery").evaluate((el) => ({ c: (el as HTMLElement).style.getPropertyValue("--c"), t: el.getAttribute("data-tint") }));
  expect(tint.c).toBe(tint.t);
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

test("browse_works_with_javascript_off", async ({ browser }) => {
  only("phone");
  const context = await noJs(browser);
  const page = await context.newPage();
  await page.goto("/");
  await page.getByRole("main").getByRole("link", { name: "Shop all supplements" }).click();
  await expect(page).toHaveURL(/\/products$/);
  await expect(h1(page)).toHaveText("All supplements");

  await page.locator(".filters > summary").click();
  await page.locator(".filters").getByRole("checkbox", { name: "Muscle gain" }).check();
  await expect(page).toHaveURL(/\/products$/); // nothing submits by itself
  await page.getByRole("button", { name: "Apply filters" }).click();
  await expect(page).toHaveURL(/[?&]goal=Muscle\+gain/);
  await expect(count(page)).toHaveText("4 products");

  await page.locator(".pcard", { hasText: "Whey Protein Isolate" }).click();
  await expect(h1(page)).toHaveText("Whey Protein Isolate");
  await top(page).locator(".opts").getByRole("link", { name: "Mango" }).click();
  await expect(page).toHaveURL(/Flavour=Mango/);
  await expect(page.locator(".gallery")).toHaveAttribute("data-tint", "#f2a20c");

  // Page elements, not the shapes inside the drawn tub; a disabled button is meant to look faded.
  for (const url of ["/products?goal=Muscle+gain", "/products/whey-protein-isolate?Size=2+kg&Flavour=Mango"]) {
    await page.goto(url);
    const faded = await page.evaluate(() =>
      [...document.querySelectorAll("main, main *")]
        .filter((el) => !el.parentElement?.closest("svg") && !el.matches("button:disabled") && parseFloat(getComputedStyle(el).opacity) < 1)
        .map((el) => el.outerHTML.slice(0, 80)),
    );
    expect(faded, url).toEqual([]);
    expect(await (await page.request.get(url)).text()).not.toMatch(/style="[^"]*opacity:\s*0/);
  }
  await context.close();

  // Wide screens show the form in the sidebar without opening anything, even with no JavaScript.
  const wide = await noJs(browser, { width: 1024, height: 900 });
  const desk = await wide.newPage();
  await desk.goto("/products");
  await expect(desk.locator(".filters > summary")).toBeHidden();
  await expect(desk.locator(".filters").getByRole("checkbox", { name: "Muscle gain" })).toBeVisible();
  await expect(desk.getByRole("button", { name: "Apply filters" })).toBeVisible();
  await wide.close();
});

test("cards_are_tinted_by_flavour", async ({ page }) => {
  // A listing item carries its cheapest variant's options, so a card shows that variant's flavour colour.
  const tint = (name: string) => page.locator(".pcard", { hasText: name }).first().locator(".shot").evaluate((el) => getComputedStyle(el).getPropertyValue("--c").trim());
  await page.goto("/");
  await expect(page.getByRole("region", { name: "Bestsellers" }).locator(".pcard").first()).toContainText("Whey Protein Isolate");
  expect(await tint("Whey Protein Isolate")).toBe("#6b3f2a"); // 1 kg Chocolate
  await page.goto("/products?category=whey-protein");
  expect(await tint("Whey Protein Isolate")).toBe("#6b3f2a");
  await page.goto("/products?category=vitamins");
  expect(await tint("Daily Multivitamin")).toBe("#b9bdd0"); // a Pack option and no Flavour: the grey fallback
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

test("slugs_that_could_leave_the_api_path_are_not_found", async ({ page }) => {
  for (const path of ["/products/%2e%2e%2f", "/products/a%2Fb", "/products/50%25", "/products/x%2f..%2f..%2fadmin"]) {
    const res = await page.goto(path);
    expect(res?.status(), path).toBe(404);
  }
});

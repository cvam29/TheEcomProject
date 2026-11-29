import { test, expect, type Page } from "@playwright/test";
import { DEMO_PASSWORD, loginAs, uniq } from "./helpers";

test("primary_button_uses_brand_accent", async ({ page }) => {
  await page.goto("/login");
  const button = page.getByRole("main").getByRole("button", { name: "Log in" });
  // Resolve --brand-accent to rgb() the same way the browser resolves the button's background.
  const accent = await page.evaluate(() => {
    const probe = document.createElement("div");
    probe.style.backgroundColor = "var(--brand-accent)";
    document.body.append(probe);
    const color = getComputedStyle(probe).backgroundColor;
    probe.remove();
    return color;
  });
  expect(accent).not.toBe("rgba(0, 0, 0, 0)"); // the token exists
  await expect(button).toHaveCSS("background-color", accent);
});

test("active_nav_item_is_marked", async ({ page }) => {
  await loginAs(page, "owner@demo.local");
  await page.goto("/staff");
  const nav = page.getByRole("navigation");
  await expect(nav.getByRole("link", { name: "Staff" })).toHaveAttribute("aria-current", "page");
  await expect(nav.getByRole("link", { name: "Roles" })).not.toHaveAttribute("aria-current");
});

test("manage_ticks_view_in_role_editor", async ({ page }) => {
  await loginAs(page, "owner@demo.local");
  await page.goto("/roles/new");
  const main = page.getByRole("main");
  const view = main.getByLabel("Products: view");
  await expect(view).not.toBeChecked();
  await main.getByLabel("Products: manage").check();
  await expect(view).toBeChecked();
  await expect(view).toBeDisabled(); // can't untick View while Manage is ticked
  await main.getByLabel("Products: manage").uncheck();
  await expect(view).toBeChecked(); // stays ticked, but can be unticked again
  await expect(view).toBeEnabled();
  await view.uncheck();
  await expect(view).not.toBeChecked();
});

test.describe("mobile", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("mobile_menu_reveals_nav", async ({ page }) => {
    await loginAs(page, "owner@demo.local");
    await page.goto("/staff");
    const nav = page.getByRole("navigation");
    await expect(nav.getByRole("link", { name: "Roles" })).toBeHidden();
    await page.locator("summary", { hasText: "Menu" }).click();
    await expect(nav.getByRole("link", { name: "Roles" })).toBeVisible();
    await expect(nav.getByRole("link", { name: "Staff" })).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });
});

test("save_shows_confirmation", async ({ page }) => {
  await loginAs(page, "owner@demo.local");
  await page.goto("/roles/new");
  const main = page.getByRole("main");
  await main.getByLabel("Name").fill(uniq("Flash"));
  await main.getByRole("button", { name: "Create role" }).click();
  await expect(page).toHaveURL("/roles");
  await expect(main.getByRole("status")).toHaveText("Role created.");
});

// --- Step 2b-1: quiet-chrome shell (spec 7.3) ---

/** Resolves a CSS colour expression to the rgb() string the browser computes. */
const resolveColor = (page: Page, value: string) =>
  page.evaluate((v) => {
    const probe = document.createElement("div");
    probe.style.backgroundColor = v;
    document.body.append(probe);
    const color = getComputedStyle(probe).backgroundColor;
    probe.remove();
    return color;
  }, value);

test("rail_is_pale_with_selected_pill", async ({ page }) => {
  await loginAs(page, "owner@demo.local");
  await page.goto("/staff");
  const panel = await resolveColor(page, "var(--brand-panel)");
  const accent = await resolveColor(page, "var(--brand-accent)");
  const aside = page.locator("aside");
  await expect(aside).not.toHaveCSS("background-color", panel);
  await expect(aside).toHaveCSS("border-right-width", "1px");
  const staff = aside.getByRole("link", { name: "Staff" });
  await expect(staff).toHaveAttribute("aria-current", "page");
  const pill = staff.locator("[data-nav-pill]");
  await expect(pill).toHaveCSS("background-color", "rgb(255, 255, 255)");
  const bar = pill.locator("span");
  await expect(bar).toHaveCSS("background-color", panel);
  await expect(bar).not.toHaveCSS("background-color", accent);
});

test("nav_is_grouped", async ({ page }) => {
  await loginAs(page, "owner@demo.local");
  const nav = page.getByRole("navigation");
  for (const label of ["Catalog", "Sales", "Team"]) await expect(nav.getByText(label, { exact: true })).toBeVisible();
  await expect(nav.getByText("Settings")).toHaveCount(0);
  const links = nav.getByRole("link");
  await expect(links).toHaveText(["Dashboard", "Products", "Inventory", "Categories", "Attributes", "Orders", "Customers", "Discounts", "Staff", "Roles"]);
  for (const link of await links.all()) {
    const icon = link.locator("svg");
    await expect(icon).toHaveCount(1);
    await expect(icon).toHaveCSS("width", "16px");
    await expect(icon).toHaveAttribute("stroke-width", "1.5");
  }
});

test("account_row_shows_name_and_logout", async ({ page }) => {
  await loginAs(page, "owner@demo.local");
  const aside = page.locator("aside");
  await expect(aside.getByText("Demo Owner", { exact: true })).toBeVisible(); // the seeded owner's full name
  await expect(aside.getByText("owner@demo.local", { exact: true })).toBeVisible();
  await expect(page.locator("aside, header").locator("[role=menu], [aria-haspopup]")).toHaveCount(0); // scoped: Next's dev badge has one
  const out = page.getByRole("button", { name: "Log out" });
  await expect(out).toHaveAttribute("type", "submit");
  await expect(out.locator("xpath=ancestor::form")).toHaveCount(1);
  await expect(out.locator("svg")).toHaveCount(1);
  await expect(out).toHaveText("");
  await out.click();
  await expect(page).toHaveURL("/login");
});

// The HTML the server sent: nothing starts at opacity 0, and the page, the selected pill and the menu are all in it.
test("shell_html_has_no_hidden_start_state", async ({ browser, baseURL }) => {
  const context = await browser.newContext({ javaScriptEnabled: false, baseURL });
  const page = await context.newPage();
  await loginAs(page, "owner@demo.local"); // the login form and its redirect work without JavaScript
  await page.goto("/staff");
  await expect(page.locator("main [data-page]")).toHaveCSS("opacity", "1");
  await expect(page.locator("main [data-page]")).not.toHaveAttribute("style");
  const html = await page.content();
  expect(html).not.toMatch(/opacity:\s*0/);
  await expect(page.locator("h1", { hasText: "Staff" })).toHaveCount(1);
  await expect(page.locator('a[href="/staff"][aria-current="page"] [data-nav-pill]')).toHaveCount(2); // sidebar + mobile menu
  await expect(page.locator('details a[href="/roles"]')).toHaveCount(1);
  await context.close();
});

// The signed-in layout and pages have no <Suspense> around request-time data, so nothing waits for a script.
test("shell_renders_without_javascript", async ({ browser, baseURL }) => {
  const context = await browser.newContext({ javaScriptEnabled: false, baseURL });
  const page = await context.newPage();
  await loginAs(page, "owner@demo.local");
  await page.goto("/staff");
  const main = page.getByRole("main");
  await expect(main.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(main.locator("[data-page]")).toHaveCSS("opacity", "1");
  await expect(page.locator("aside").getByRole("link", { name: "Staff" }).locator("[data-nav-pill]")).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  const roles = page.getByRole("navigation").getByRole("link", { name: "Roles" });
  await expect(roles).toBeHidden();
  await page.locator("summary", { hasText: "Menu" }).click();
  await expect(roles).toBeVisible();
  await context.close();
});

/** Records every opacity animation started on the page wrapper, with the URL at that moment. */
const recordFades = (page: Page) =>
  page.evaluate(() => {
    const w = window as unknown as { fades: string[] };
    w.fades = [];
    const original = Element.prototype.animate;
    Element.prototype.animate = function (keyframes, options) {
      if (this.matches("[data-page]") && JSON.stringify(keyframes).includes("opacity")) w.fades.push(location.pathname);
      return original.call(this, keyframes, options);
    };
  });
const fades = (page: Page) => page.evaluate(() => (window as unknown as { fades: string[] }).fades.length);

test("page_fades_on_navigation_but_not_on_search_params", async ({ page }) => {
  await loginAs(page, "owner@demo.local");
  await page.goto("/roles");
  await recordFades(page);
  const main = page.getByRole("main");
  await main.getByRole("link", { name: "New role" }).click();
  await expect(page).toHaveURL("/roles/new");
  await expect.poll(() => fades(page)).toBe(1); // list to form inside one section fades
  await main.getByLabel("Name").fill(uniq("Fade"));
  await main.getByRole("button", { name: "Create role" }).click();
  await expect(main.getByRole("status")).toHaveText("Role created.");
  await expect(page).toHaveURL("/roles"); // ?saved= has been removed
  await page.waitForTimeout(500);
  expect(await fades(page)).toBe(2); // one fade for the page change, none for the search-param change
  await expect(main.locator("[data-page]")).toHaveCSS("opacity", "1");
});

test("first_page_after_login_fades", async ({ page }) => {
  await page.goto("/login");
  await recordFades(page);
  const main = page.getByRole("main");
  await main.getByLabel("Email").fill("owner@demo.local");
  await main.getByLabel("Password").fill(DEMO_PASSWORD);
  await main.getByRole("button", { name: "Log in" }).click();
  await expect(page).toHaveURL("/");
  await expect.poll(() => fades(page)).toBe(1); // mounted after hydration (a client redirect), so it fades
  await page.reload();
  await recordFades(page);
  await expect(page.getByRole("main").getByRole("heading", { level: 1 })).toBeVisible();
  await page.waitForTimeout(500);
  expect(await fades(page)).toBe(0); // a full load is already on screen from the server HTML
});

/**
 * Clicks Roles from /staff (with the page scrolled down first when scrollY is given) and samples the sidebar pill
 * each frame. Returns how many frames it was mid-slide and the farthest it was from its resting place, in px.
 */
async function pillSlides(page: Page, scrollY = 0) {
  await page.goto("/staff");
  await recordFades(page);
  await page.evaluate((y) => {
    const w = window as unknown as { slid: number; far: number };
    w.slid = w.far = 0;
    if (y) {
      // A long page: the rail is sticky, so it stays in view. The next page is short, so the scroll goes back to 0.
      document.querySelector<HTMLElement>("main [data-page]")!.style.minHeight = `${innerHeight + y}px`;
      scrollTo(0, y);
    }
    const end = performance.now() + 1500;
    const tick = () => {
      const pill = document.querySelector("aside [data-nav-pill]");
      const transform = pill ? getComputedStyle(pill).transform : "none";
      if (transform !== "none") {
        w.slid++;
        w.far = Math.max(w.far, Math.abs(new DOMMatrix(transform).m42));
      }
      if (performance.now() < end) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }, scrollY);
  const roles = page.locator("aside").getByRole("link", { name: "Roles" });
  await roles.click();
  await expect(roles.locator("[data-nav-pill]")).toBeVisible();
  await page.waitForTimeout(600);
  return page.evaluate(() => {
    const { slid, far } = window as unknown as { slid: number; far: number };
    return { slid, far };
  });
}

test("nav_pill_slides_between_items", async ({ page }) => {
  await loginAs(page, "owner@demo.local");
  expect((await pillSlides(page)).slid).toBeGreaterThan(5); // 0.28s is about 17 frames
  await expect.poll(() => fades(page)).toBe(1); // the Roles page fades once its content is in
});

test("nav_pill_slide_ignores_page_scroll", async ({ page }) => {
  await loginAs(page, "owner@demo.local");
  const { slid, far } = await pillSlides(page, 600);
  expect(slid).toBeGreaterThan(5);
  expect(far).toBeLessThanOrEqual(40); // Staff and Roles are 36px apart: it starts from the Staff row, not 600px off
});

test.describe("reduced motion", () => {
  test.use({ reducedMotion: "reduce" });

  test("reduced_motion_skips_slide_and_fade", async ({ page }) => {
    await loginAs(page, "owner@demo.local");
    expect((await pillSlides(page)).slid).toBeLessThanOrEqual(2); // it jumps: at most a frame of layout correction
    await expect(page.getByRole("main").getByRole("heading", { name: "Roles" })).toBeVisible();
    expect(await fades(page)).toBe(0);
  });
});

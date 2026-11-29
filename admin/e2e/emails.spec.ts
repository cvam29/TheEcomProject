import { test, expect, type Page } from "@playwright/test";
import { createStaffWith, loginAs, mailTo, ownerApi, productAndOrder, createProduct, firstVariant, placeGuestOrder, uniq, waitForMail } from "./helpers";

// One file, in order: disabled_template_sends_nothing turns the order confirmation off for a moment.
test.describe.configure({ mode: "serial" });

type Tpl = { subject: string; heading: string; body: string; buttonLabel: string | null; isEnabled: boolean };
const restore = async (key: string, t: Tpl) => ownerApi(`/admin/email-templates/${key}`, t, "PUT");

const preview = (page: Page) => page.getByRole("main").frameLocator('iframe[title="Email preview"]');

test("edit_template_live_preview_updates", async ({ page }) => {
  const before = await ownerApi<Tpl>("/admin/email-templates/OrderDelivered");
  const main = page.getByRole("main");
  try {
    await loginAs(page, "owner@demo.local");
    await page.getByRole("navigation").getByRole("link", { name: "Email templates" }).click();
    await expect(main.getByRole("row", { name: /Order confirmation/ })).toContainText("A shopper places an order");
    await main.getByRole("link", { name: "Order delivered" }).click();
    await expect(page).toHaveURL("/email-templates/OrderDelivered");

    // the preview is the rendered sample order, in a frame that can't run scripts
    const frame = main.locator('iframe[title="Email preview"]');
    await expect(frame).toHaveAttribute("sandbox", "allow-same-origin");
    await expect(preview(page).getByRole("heading", { name: "Delivered" })).toBeVisible();
    await expect(preview(page).getByText("Order #1042 has reached you.")).toBeVisible();

    await main.getByLabel("Heading").fill("It's at your door, {{customer_name}}");
    await main.getByLabel("Subject").fill("<b>{{order_number}}</b> arrived");
    await expect(preview(page).getByRole("heading", { name: "It's at your door, Ananya Rao" })).toBeVisible();
    await expect(main.getByTestId("preview-subject")).toHaveText("<b>#1042</b> arrived"); // shown as typed, never as markup
    await main.getByLabel("Button label").fill("");
    await expect(preview(page).getByRole("link")).toHaveCount(0);

    await main.getByRole("button", { name: "Save changes" }).click();
    await expect(page).toHaveURL("/email-templates");
    await expect(main.getByRole("status")).toHaveText("Email template saved.");
    await expect(main.getByRole("row", { name: /Order delivered/ })).toContainText("<b>{{order_number}}</b> arrived");
  } finally {
    await restore("OrderDelivered", before);
  }
});

test("preview_without_javascript_posts", async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  const main = page.getByRole("main");
  await loginAs(page, "owner@demo.local");
  await page.goto("/email-templates/OrderShipped");
  await expect(preview(page).getByRole("heading", { name: "Your order is on its way" })).toBeVisible();
  await main.getByLabel("Heading").fill("Packed and sent");
  await main.getByRole("button", { name: "Update preview" }).click();
  await expect(preview(page).getByRole("heading", { name: "Packed and sent" })).toBeVisible();
  await expect(main.getByLabel("Heading")).toHaveValue("Packed and sent"); // what was typed comes back
  await context.close();
});

test("test_send_arrives_in_mailpit", async ({ page }) => {
  const email = await createStaffWith(["settings.manage"]);
  const main = page.getByRole("main");
  await loginAs(page, email, "/product-types");
  await page.goto("/email-templates/OrderShipped");
  await main.getByLabel("Heading").fill("Test heading for you");
  await main.getByRole("button", { name: `Send a test to ${email}` }).click();
  await expect(main.getByRole("status")).toHaveText(`Test email sent to ${email}.`);
  const mail = await waitForMail(email, "Order #1042 is on its way");
  expect(mail.HTML).toContain("Test heading for you"); // the words as typed, not yet saved
  expect(mail.HTML).toContain("http://localhost:3000/orders/1042?token=");
});

test("disabled_template_sends_nothing", async ({ page }) => {
  const before = await ownerApi<Tpl>("/admin/email-templates/OrderConfirmation");
  const main = page.getByRole("main");
  const p = await createProduct(uniq("Mailed"), 10, "Active");
  const variant = await firstVariant(p.id);
  try {
    await loginAs(page, "owner@demo.local");
    await page.goto("/email-templates/OrderConfirmation");
    await main.getByLabel("Send this email").uncheck();
    await main.getByRole("button", { name: "Save changes" }).click();
    await expect(main.getByRole("row", { name: /Order confirmation/ })).toContainText("Off");

    const quiet = `${uniq("quiet")}@example.com`;
    await placeGuestOrder(variant, quiet); // the API sends (or not) before it answers
    await page.waitForTimeout(1500);
    expect(await mailTo(quiet)).toHaveLength(0);

    await main.getByRole("link", { name: "Order confirmation" }).click();
    await main.getByLabel("Send this email").check();
    await main.getByRole("button", { name: "Save changes" }).click();
    await expect(main.getByRole("row", { name: /Order confirmation/ })).toContainText("On");
    const loud = `${uniq("loud")}@example.com`;
    const { number } = await placeGuestOrder(variant, loud);
    await waitForMail(loud, `order #${number} is confirmed`);
  } finally {
    await restore("OrderConfirmation", before);
  }
});

test("order_confirmation_arrives_after_api_order", async () => {
  const { number } = await productAndOrder(10, 2, "UPI");
  const orders = await ownerApi<{ items: { number: string; email: string }[] }>(`/admin/orders?q=%23${number}`);
  const email = orders.items[0].email;
  const mail = await waitForMail(email, `Your Demo Store order #${number} is confirmed`);
  expect(mail.HTML).toContain("Thanks, Guest Buyer. Your order is in");
  expect(mail.HTML).toContain(`http://localhost:3000/orders/${number}?token=`);
  expect(mail.HTML).toContain("upi://pay?pa=demostore@okhdfcbank");
  expect(mail.HTML).not.toContain("18080"); // never a link to the API
  expect(mail.Text).toContain("Delivering to");
});

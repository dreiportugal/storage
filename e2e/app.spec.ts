import { expect, test } from "@playwright/test";

test("the app renders with security headers and no browser errors", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  page.on("pageerror", (error) => errors.push(error.message));

  const response = await page.goto("/app");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await page.waitForLoadState("networkidle");

  const headers = response?.headers() ?? {};
  expect(headers["content-security-policy"]).toContain("default-src 'self'");
  expect(headers["x-content-type-options"]).toBe("nosniff");
  expect(headers["x-powered-by"]).toBeUndefined();
  expect(errors).toEqual([]);
});

test("unknown routes return 404 and link home", async ({ page }) => {
  const response = await page.goto("/does-not-exist");
  expect(response?.status()).toBe(404);

  await page.getByRole("link", { name: "Go to the home page" }).click();
  await expect(page).toHaveURL("/app");
});

test("health check is live and never cached", async ({ request }) => {
  const response = await request.get("/api/health");
  expect(response.ok()).toBe(true);
  expect(await response.json()).toEqual({ status: "ok" });
  expect(response.headers()["cache-control"]).toContain("no-store");
});

test("a person can design a table, fill it in and undo a deletion", async ({
  page,
}) => {
  await page.goto("/");
  await page
    .getByRole("main")
    .getByRole("button", { name: "New table" })
    .click();
  await page.getByRole("textbox", { name: "Name" }).fill("Tools");
  await page.getByRole("button", { name: "Create table" }).click();
  await expect(page.getByRole("heading", { name: "Tools" })).toBeVisible();

  await page.getByRole("button", { name: "Add your first column" }).click();
  await page.getByRole("textbox", { name: "Name" }).fill("Item");
  await page.getByRole("button", { name: "Add column" }).click();
  await expect(page.getByRole("dialog")).toBeHidden();
  await page.getByRole("button", { name: "Add column" }).click();
  await page.getByRole("textbox", { name: "Name" }).fill("How many");
  await page.getByText("Number", { exact: true }).click();
  await expect(page.getByRole("radio", { name: /Number/ })).toBeChecked();
  // The same choice has to work from the keyboard.
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("radio", { name: /Money/ })).toBeChecked();
  await page.keyboard.press("ArrowLeft");
  await expect(page.getByRole("radio", { name: /Number/ })).toBeChecked();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Add column" })
    .click();
  await expect(page.getByRole("dialog")).toBeHidden();

  await page.getByRole("button", { name: "Add your first row" }).click();
  const item = page.getByRole("button", { name: /^Item, row 1/ });
  await expect(item).toBeFocused();
  await page.keyboard.type("Hammer");
  await page.keyboard.press("Enter");
  await expect(item).toHaveText("Hammer");
  await expect(item).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.type("lots");
  await page.keyboard.press("Enter");
  await expect(
    page.getByText("Enter a number, such as 1250.50."),
  ).toBeVisible();
  await page.getByLabel("How many, row 1").fill("1,200");
  await page.keyboard.press("Enter");

  await page.reload();
  const amount = page.getByRole("button", { name: /^How many, row 1/ });
  await expect(amount).toHaveText("1,200");

  await page.getByRole("button", { name: "Options for row 1" }).click();
  await page.getByRole("menuitem", { name: "Delete row" }).click();
  await expect(amount).toBeHidden();
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(amount).toHaveText("1,200");

  await page.getByRole("button", { name: "Table options" }).click();
  await page.getByRole("menuitem", { name: "Delete table" }).click();
  await expect(page).toHaveURL("/app");
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(
    page.getByRole("main").getByRole("link", { name: /Tools/ }),
  ).toContainText("1 row, 2 columns");
});

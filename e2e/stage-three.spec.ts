import { expect, test, type Page } from "@playwright/test";

const errors: string[] = [];
test.beforeEach(({ page }) => {
  errors.length = 0;
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  page.on("pageerror", (error) => errors.push(error.message));
});
test.afterEach(() => expect(errors).toEqual([]));

const id = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const items = id(1);
const sales = id(2);

/** A shop with items, and sales that link to them. */
async function openShop(page: Page) {
  const column = (
    n: number,
    tableId: string,
    name: string,
    type: string,
    options: object = {},
  ) => ({ id: id(n), tableId, name, type, options, position: n });
  const table = (tableId: string, name: string, position: number) => ({
    id: tableId,
    workspaceId: id(9),
    name,
    icon: "box",
    color: "green",
    position,
  });
  const row = (n: number, values: object) => ({
    id: id(n),
    tableId: items,
    seq: n,
    values,
  });
  const shop = {
    version: 1,
    workspace: { id: id(9), name: "Shop" },
    tables: [table(items, "Items", 1), table(sales, "Sales", 2)],
    columns: [
      column(10, items, "Item", "text"),
      column(11, items, "On shelf", "number"),
      column(12, items, "Reorder at", "number"),
      column(13, items, "Price", "currency", { currency: "USD" }),
      column(20, sales, "Note", "text"),
      column(21, sales, "Product", "link", { tableId: items }),
      column(22, sales, "Qty", "number"),
    ],
    views: [],
    rows: [
      row(100, { [id(10)]: "Hammer", [id(11)]: 6, [id(12)]: 5, [id(13)]: 20 }),
      row(101, { [id(10)]: "Drill", [id(11)]: 30, [id(12)]: 5, [id(13)]: 80 }),
    ],
    lastSeq: 200,
  };
  await page.goto("/app");
  await page.evaluate(
    (data) => localStorage.setItem("storage:workspace", data),
    JSON.stringify(shop),
  );
  await page.goto(`/app/tables/${items}`);
  await expect(page.getByRole("button", { name: /^Item, row 1/ })).toHaveText(
    "Hammer",
  );
}

test("links a sale to an item and works out its total", async ({ page }) => {
  await openShop(page);
  await page.goto(`/app/tables/${sales}`);
  await page.getByRole("button", { name: "Add column" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("textbox", { name: "Name" }).fill("Total");
  await dialog.getByText("Formula", { exact: true }).click();
  await dialog
    .getByRole("textbox", { name: "Formula" })
    .fill("{Product.Price} * {Qty}");
  await dialog.getByRole("button", { name: "Add column" }).click();
  await expect(dialog).toBeHidden();

  await page.getByRole("button", { name: "Add row" }).first().click();
  await page.getByRole("button", { name: /^Product, row 1/ }).click();
  await page.keyboard.type("dril");
  await page.getByRole("button", { name: "Drill", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Product, row 1: Drill" }),
  ).toBeVisible();
  await page.getByRole("button", { name: /^Qty, row 1/ }).click();
  await page.keyboard.type("3");
  await page.keyboard.press("Enter");
  await expect(
    page.getByRole("textbox", { name: "Total, row 1: 240" }),
  ).toBeVisible();

  // Searching finds the sale by the linked item's name.
  await page.getByLabel("Search this table").fill("drill");
  await expect(page.getByText("1 of 1 row")).toBeVisible();
  await page.getByLabel("Search this table").fill("hammer");
  await expect(page.getByText("0 of 1 row")).toBeVisible();
});

test("a sell button lowers stock, records the sale and sets off a low-stock alert", async ({
  page,
}) => {
  await openShop(page);

  // Low stock is the person's own rule, comparing two of their columns.
  await page.getByRole("button", { name: "Table options" }).click();
  await page.getByRole("menuitem", { name: "Add alert" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Column of filter 1").selectOption("On shelf");
  await dialog.getByLabel("Condition of filter 1").selectOption("is at most");
  await dialog
    .getByLabel("Value of filter 1: compare with")
    .selectOption("Reorder at");
  await dialog.getByRole("textbox", { name: "Name" }).fill("Low stock");
  await dialog.locator('button[type="submit"]').click();
  await expect(dialog).toBeHidden();

  await page.getByRole("button", { name: "Add column" }).click();
  await dialog.getByRole("textbox", { name: "Name" }).fill("Sell");
  await dialog.getByText("Button", { exact: true }).click();
  await dialog.getByLabel("Column of change 1").selectOption("On shelf");
  await dialog
    .getByRole("combobox", { name: "Change 1", exact: true })
    .selectOption("Subtract from");
  await dialog
    .getByRole("combobox", { name: "Value of change 1", exact: true })
    .selectOption("The number asked for");
  await dialog.getByLabel("Don't let it go below zero").check();
  await dialog.getByLabel("Also add a row to").selectOption("Sales");
  await dialog
    .getByRole("combobox", { name: "New row, Qty", exact: true })
    .selectOption("The number asked for");
  await dialog.getByRole("button", { name: "Add column" }).click();
  await expect(dialog).toBeHidden();

  const stock = page.getByRole("button", { name: /^On shelf, row 1/ });
  const sell = async (amount: string) => {
    await page.getByRole("button", { name: "Sell, row 1" }).click();
    await page.getByRole("textbox", { name: "How many?" }).fill(amount);
    await dialog.getByRole("button", { name: "Sell", exact: true }).click();
  };
  await sell("7");
  await expect(page.getByText(/isn't enough left/)).toBeVisible();
  await expect(stock).toHaveText("6");
  await page.keyboard.press("Escape");

  await sell("2");
  await expect(stock).toHaveText("4");
  const alerts = page.getByRole("link", { name: "Alerts 1 unread" });
  await expect(alerts).toBeVisible();

  await page.getByRole("link", { name: "Sales" }).click();
  await expect(
    page.getByRole("button", { name: "Product, row 1: Hammer" }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Qty, row 1: 2" }),
  ).toBeVisible();

  await alerts.click();
  await page.getByRole("main").getByText("Low stock").first().click();
  await expect(page.getByRole("dialog", { name: "Hammer" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("link", { name: "Alerts" })).not.toContainText(
    "unread",
  );
});

test("a reminder goes off at its time", async ({ page }) => {
  await openShop(page);
  await page.getByRole("button", { name: "Options for row 1" }).click();
  await page.getByRole("menuitem", { name: "Remind me" }).click();
  const dialog = page.getByRole("dialog");
  await dialog
    .getByRole("textbox", { name: "Remind me to" })
    .fill("Order more");
  await dialog.locator('button[type="submit"]').click();
  await expect(dialog).toBeHidden();

  // It is due tomorrow at 9:00, so open the app again after that.
  const later = new Date();
  later.setDate(later.getDate() + 1);
  later.setHours(9, 1, 0, 0);
  await page.clock.setFixedTime(later);
  await page.goto("/app/alerts");
  await expect(page.getByRole("main").getByText("Order more")).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Alerts 1 unread" }),
  ).toBeVisible();
});

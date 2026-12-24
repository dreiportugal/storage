import { readFile } from "node:fs/promises";

import { expect, test, type Page } from "@playwright/test";

const csv = [
  "Item,Qty,Status,Bought",
  '"Hammer, claw",24,In stock,2026-12-02',
  "Drill,3,Low,2026-12-10",
  "Tape,lots,Low,",
].join("\r\n");

const errors: string[] = [];
test.beforeEach(({ page }) => {
  errors.length = 0;
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  page.on("pageerror", (error) => errors.push(error.message));
});
test.afterEach(() => expect(errors).toEqual([]));

/** Imports the CSV as a new "Tools" table, with Status as a choice column. */
async function importTools(page: Page) {
  await page.goto("/app");
  await page.getByRole("button", { name: "Import from Excel or CSV" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.locator('input[type="file"]').setInputFiles({
    name: "Tools.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(csv),
  });
  await dialog
    .getByRole("combobox", { name: /Status/ })
    .selectOption({ label: "Choice" });
  await dialog
    .getByRole("combobox", { name: /Qty/ })
    .selectOption({ label: "Number" });
  await expect(dialog.getByText("lots").last()).toBeVisible();
  await dialog.getByRole("button", { name: /^Import/ }).click();
  await expect(page.getByRole("heading", { name: "Tools" })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Item, row 1/ })).toHaveText(
    "Hammer, claw",
  );
}

test("imports a CSV, then filters and sorts it in a saved view", async ({
  page,
}) => {
  await importTools(page);
  await expect(page.getByRole("button", { name: /^Qty, row 3/ })).toHaveText(
    "",
  );

  await page.getByLabel("Search this table").fill("drill");
  await expect(page.getByText("1 of 3 rows")).toBeVisible();
  await page.getByLabel("Search this table").fill("");
  await expect(page.getByText("3 rows", { exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Filter" }).click();
  await page.getByRole("button", { name: "Add filter" }).click();
  await page.getByLabel("Column of filter 1").selectOption({ label: "Status" });
  await page.getByLabel("Value of filter 1").selectOption({ label: "Low" });
  await expect(page.getByText("2 of 3 rows")).toBeVisible();
  await page.keyboard.press("Escape");

  await page.getByRole("button", { name: "Save as view" }).click();
  await page.getByRole("textbox", { name: "Name" }).fill("Running low");
  await page.getByRole("button", { name: "Create view" }).click();
  await expect(page).toHaveURL(/view=/);
  await page.reload();
  await expect(page.getByText("2 of 3 rows")).toBeVisible();

  // A new row starts inside the view's filter.
  await page.getByRole("button", { name: "Add row" }).first().click();
  await expect(page.getByText("3 of 4 rows")).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Status, row 3: Low" }),
  ).toBeVisible();

  await page.getByRole("button", { name: "All rows" }).click();
  await expect(page.getByText("4 rows", { exact: true })).toBeVisible();
});

test("moves a card on a board and shows dates on a calendar", async ({
  page,
}) => {
  await importTools(page);
  const newView = async (name: string, layout: string) => {
    await page.getByRole("button", { name: "New view" }).click();
    await page.getByRole("textbox", { name: "Name" }).fill(name);
    await page.getByRole("dialog").getByText(layout, { exact: true }).click();
    await page.getByRole("button", { name: "Create view" }).click();
    await expect(page.getByRole("dialog")).toBeHidden();
  };

  await newView("By status", "Board");
  const lane = page.getByRole("region", { name: /In stock/ });
  await page.getByRole("button", { name: /Drill/ }).dragTo(lane);
  await expect(lane.getByRole("button", { name: /Drill/ })).toBeVisible();
  await page.reload();
  await expect(lane.getByRole("button", { name: /Drill/ })).toBeVisible();

  await page.clock.setFixedTime(new Date("2026-12-15T12:00:00"));
  await page.reload();
  await newView("Bought on", "Calendar");
  await expect(page.getByText("December 2026").first()).toBeVisible();
  await page
    .getByRole("main")
    .getByRole("button", { name: /Hammer, claw/ })
    .filter({ visible: true })
    .click();
  await expect(
    page.getByRole("dialog", { name: "Hammer, claw" }),
  ).toBeVisible();
  await page.goBack();
  await expect(page.getByRole("dialog")).toBeHidden();
});

test("uploads a file, keeps it, and downloads it again", async ({ page }) => {
  await importTools(page);
  await page.getByRole("button", { name: "Add column" }).click();
  await page.getByRole("textbox", { name: "Name" }).fill("Receipts");
  await page.getByText("Files", { exact: true }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Add column" })
    .click();
  await expect(page.getByRole("dialog")).toBeHidden();

  const cell = page.getByRole("button", { name: /^Receipts, row 1/ });
  await cell.click();
  await page
    .locator('input[type="file"]')
    .last()
    .setInputFiles({
      name: "receipt.html",
      mimeType: "text/html",
      buffer: Buffer.from("<script>alert(1)</script>"),
    });
  await expect(cell).toContainText("receipt.html");

  await page.reload();
  await cell.click();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: /Download/ }).click();
  const saved = await download;
  expect(saved.suggestedFilename()).toBe("receipt.html");
  expect(await readFile(await saved.path(), "utf8")).toContain("alert(1)");
});

test("finds a row from anywhere and opens it", async ({ page }) => {
  await importTools(page);
  await page.goto("/app/settings");
  await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible();
  await page.keyboard.press("Control+k");
  await page.keyboard.type("claw");
  await expect(
    page.getByRole("dialog").getByRole("link", { name: /Hammer, claw/ }),
  ).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(
    page.getByRole("dialog", { name: "Hammer, claw" }),
  ).toBeVisible();
});

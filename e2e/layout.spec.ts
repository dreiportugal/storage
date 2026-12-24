import { expect, test, type Page } from "@playwright/test";

const id = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

/** One table with enough rows to scroll. */
async function openTools(page: Page) {
  const tools = {
    version: 1,
    workspace: { id: id(9), name: "Shed" },
    tables: [
      {
        id: id(1),
        workspaceId: id(9),
        name: "Tools",
        icon: "box",
        color: "green",
        position: 1,
      },
    ],
    columns: ["Item", "Shelf", "Owner", "Notes"].map((name, index) => ({
      id: id(10 + index),
      tableId: id(1),
      name,
      type: "text",
      options: {},
      position: index,
    })),
    views: [],
    rows: Array.from({ length: 60 }, (_, index) => ({
      id: id(100 + index),
      tableId: id(1),
      seq: index + 1,
      values: { [id(10)]: `Tool ${index + 1}` },
    })),
    lastSeq: 60,
  };
  await page.goto("/app");
  await page.evaluate(
    (data) => localStorage.setItem("storage:workspace", data),
    JSON.stringify(tools),
  );
  await page.goto("/app");
}

test("a phone gets a menu that closes itself, and nothing runs off the side", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await openTools(page);
  const menu = page.getByRole("button", { name: "Toggle sidebar" });
  const fits = () =>
    page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    );

  for (const name of ["Tools", "Alerts", "Settings", "Home"]) {
    await menu.click();
    const sheet = page.getByRole("dialog", { name: "Menu" });
    await sheet.getByRole("link", { name }).click();
    await expect(sheet).toBeHidden();
    await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
    expect(await fits(), `${name} fits`).toBe(true);
  }
});

test("the sidebar stays the way it was left", async ({ page }) => {
  await openTools(page);
  const toggle = page.getByRole("button", { name: "Toggle sidebar" });
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  await toggle.click();
  await page.reload();
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  // Icons alone still lead somewhere, by name.
  await page
    .getByRole("navigation", { name: "Main" })
    .getByRole("link", { name: "Tools" })
    .click();
  await expect(page.getByRole("heading", { name: "Tools" })).toBeVisible();
  await expect(page).toHaveTitle("Tools | Storage");
});

test("the column names never cover the cell being used", async ({ page }) => {
  await openTools(page);
  await page.goto(`/app/tables/${id(1)}`);
  const cell = (row: number) =>
    page.getByRole("button", { name: new RegExp(`^Item, row ${row}:`) });
  await cell(40).focus();
  for (let row = 39; row >= 10; row--) await page.keyboard.press("ArrowUp");
  await expect(cell(10)).toBeFocused();
  const header = await page
    .getByRole("columnheader", { name: "Item" })
    .boundingBox();
  const box = await cell(10).boundingBox();
  expect(box!.y).toBeGreaterThanOrEqual(header!.y + header!.height - 1);
});

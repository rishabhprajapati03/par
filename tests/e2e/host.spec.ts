import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { simulate } from "./media";

async function enter(page: Page, name: string, url: string) {
  await simulate(page);
  await page.goto(url);
  await page.getByPlaceholder("Your name").fill(name);
  await page.getByText(name === "Host" ? "Start call" : "Ask to join").click();
}
test("the host locks the call, mutes a guest and hears about someone waiting", async ({
  page,
  browser,
  context,
}) => {
  await context.grantPermissions(["notifications"]);
  await enter(page, "Host", "/call#create");
  const link = await page.getByLabel("Call link").inputValue();
  const hide = (hidden: boolean) =>
    page.evaluate((hidden) => {
      Object.defineProperty(document, "hidden", {
        value: hidden,
        configurable: true,
      });
    }, hidden);
  const shown = () =>
    page.evaluate(async () => {
      const worker = await navigator.serviceWorker.getRegistration();
      const all = (await worker?.getNotifications()) ?? [];
      return all.map((n) => n.body);
    });
  // The host looks at another tab when someone asks to join.
  await hide(true);
  const guest = await browser.newPage({
    viewport: { width: 320, height: 640 },
  });
  await enter(guest, "Guest", link);
  // It names nobody, because others may see the screen.
  await expect.poll(shown).toEqual(["Someone wants to join your call."]);
  await hide(false);
  await page.getByText("Let in").click();
  await expect.poll(shown).toEqual([]);
  for (const tab of [page, guest])
    await expect(tab.getByText("Connected", { exact: true })).toBeVisible();

  await page.getByLabel("People", { exact: true }).click();
  await page.getByLabel("Mute Guest").click();
  await expect(guest.getByText("The host muted you.")).toBeVisible();
  await expect(page.getByLabel("Mute Guest")).toHaveCount(0);
  await expect(page.locator("audio")).toHaveCount(0);
  await guest.getByRole("button", { name: "Unmute" }).click();
  await expect(page.getByLabel("Mute Guest")).toBeVisible();

  await page.getByText("Lock call").click();
  await expect(page.getByText("Unlock call")).toBeVisible();
  const late = await browser.newPage();
  await enter(late, "Late", link);
  await expect(late.getByText(/host locked this call/)).toBeVisible();
  // A refresh is not a new person, and keeps the lock.
  await guest.reload();
  await expect(guest.getByText("Connected", { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByText("Connected", { exact: true })).toBeVisible();
  await page.getByLabel("People", { exact: true }).click();
  await page.getByText("Unlock call").click();
  await enter(late, "Late", link);
  await expect(page.getByText("Late wants to join")).toBeVisible();

  // A guest has none of these buttons.
  await guest.getByLabel("People", { exact: true }).click();
  await expect(guest.locator(".person")).toHaveCount(2);
  await expect(guest.locator(".sheet button")).toHaveCount(0);
  await guest.close();
  await late.close();
});

import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { simulate } from "./media";

async function enter(page: Page, name: string, url: string) {
  await simulate(page);
  await page.goto(url);
  await page.getByPlaceholder("Your name").fill(name);
  await page.getByText(name === "Host" ? "Start call" : "Ask to join").click();
}
test("sends a photo and a file to everyone, and cancels one", async ({
  page,
  browser,
}) => {
  const frames: string[] = [];
  page.on("websocket", (s) =>
    s.on("framesent", ({ payload }) => frames.push(String(payload))),
  );
  await enter(page, "Host", "/call#create");
  const link = await page.getByLabel("Call link").inputValue();
  const guests = [];
  for (const name of ["Ann", "Ben"]) {
    const guest = await browser.newPage({
      viewport: { width: 320, height: 640 },
    });
    await enter(guest, name, link);
    await page.getByText("Let in").click();
    await expect(guest.getByText("Connected", { exact: true })).toBeVisible();
    guests.push(guest);
  }
  await expect(page.getByText("3 people")).toBeVisible();
  await page.getByRole("button", { name: "Chat" }).click();
  const choose = (name: string, mimeType: string, buffer: Buffer) =>
    page.getByLabel("Files").setInputFiles({ name, mimeType, buffer });

  const photo = await readFile("public/icon-512.png");
  await choose("Photo of us.png", "image/png", photo);
  for (const guest of guests) {
    // The closed chat announces it.
    await guest.locator(".incoming").click();
    const image = guest.getByAltText("Photo of us.png");
    await expect
      .poll(() => image.evaluate((i) => (i as HTMLImageElement).naturalWidth))
      .toBe(512);
  }
  await expect(page.locator(".messages .own")).toContainText("9 KB");

  const text = Buffer.from("<script>alert(1)</script>".repeat(20000));
  await choose("notes.html", "text/html", text);
  for (const guest of guests) {
    const waiting = guest.waitForEvent("download");
    await guest.getByLabel("Save notes.html").click();
    const download = await waiting;
    expect(download.suggestedFilename()).toBe("notes.html");
    expect((await readFile(await download.path())).equals(text)).toBe(true);
  }

  await choose("big.zip", "application/zip", Buffer.alloc(24 * 1024 * 1024));
  await expect(guests[0].getByLabel("Progress of big.zip")).toBeVisible();
  // One person may refuse what everyone else gets.
  await guests[0].getByLabel("Cancel big.zip").click();
  await expect(guests[0].getByText("Cancelled")).toBeVisible();
  await page.getByLabel("Cancel big.zip").click();
  await expect(guests[1].getByText("Couldn’t receive")).toBeVisible();

  await choose("huge.zip", "application/zip", Buffer.alloc(26 * 1024 * 1024));
  await expect(page.getByText("Files can be up to 25 MB.")).toBeVisible();
  // Chat still works, and neither files nor their names reach the server.
  await guests[1].getByLabel("Message", { exact: true }).fill("Thanks");
  await guests[1].getByLabel("Send message").click();
  await expect(page.getByText("Thanks")).toBeVisible();
  expect(frames.join("")).not.toMatch(/notes|Photo of us|big\.zip/);
  for (const tab of [page, ...guests])
    expect(
      await tab.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
  for (const guest of guests) await guest.close();
});

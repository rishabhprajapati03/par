import { expect, test, Page } from "@playwright/test";
import { camera, deny, simulate, stopped } from "./media";

async function preview(tab: Page, url: string, name: string, single = false) {
  await simulate(tab, single);
  await tab.addInitScript(() => {
    const pcs: RTCPeerConnection[] = [];
    window.RTCPeerConnection = class extends RTCPeerConnection {
      constructor(c?: RTCConfiguration) {
        super(c);
        pcs.push(this);
      }
    };
    Object.assign(window, { pcs });
  });
  await tab.goto(url);
  // Calls start with one camera, and people add the other.
  if (!single) await camera(tab, "Back", false).click();
  await tab.getByPlaceholder("Your name").fill(name);
  await expect(tab.getByPlaceholder("Your name")).toHaveValue(name);
  await tab
    .getByText(name === "Host" ? "Start call" : "Get reply code")
    .click();
}
// The red button always asks first.
async function leave(tab: Page) {
  await tab.getByRole("button", { name: "End call" }).click();
  await tab.getByText("Leave", { exact: true }).click();
}
async function sending(tab: Page) {
  return tab.evaluate(() =>
    window.pcs[0]
      ?.getSenders()
      .filter((s) => s.track)
      .map((s) => s.track!.kind),
  );
}
test("one link and reply connect two browsers without any shared server", async ({
  page,
  browser,
}) => {
  const guest = await browser.newPage({
    viewport: { width: 390, height: 844 },
  });
  const forbidden: string[] = [];
  for (const tab of [page, guest]) {
    tab.on("pageerror", (e) => forbidden.push(e.message));
    tab.on("request", (r) => {
      if (r.url().includes("/api/")) forbidden.push(r.url());
    });
    tab.on("websocket", (s) => {
      if (s.url().endsWith("/signal")) forbidden.push("ws");
    });
  }
  await preview(page, "/call#create", "Host");
  const link = await page
    .getByLabel("Call link")
    .inputValue({ timeout: 14000 });
  expect(link).toContain("/call#p1.");
  await preview(guest, link, "Guest");
  const code = await guest
    .getByLabel("Your reply code")
    .inputValue({ timeout: 14000 });
  expect(guest.url()).not.toContain("#");
  const input = page.getByLabel("Guest reply code");
  await input.fill(link.split("#")[1]);
  await page.getByText("Next", { exact: true }).click();
  await expect(page.getByText(/That code didn’t work/)).toBeVisible();
  for (let i = 0; i < 2; i++) {
    await input.fill(code);
    await page.getByText("Next", { exact: true }).click();
    await expect(page.getByText("Start the call with Guest?")).toBeVisible();
    expect(await sending(page)).toEqual([]);
    expect(await sending(guest)).toEqual([]);
    if (i === 0) await page.getByText("Decline").click();
  }
  await page.getByText("Start", { exact: true }).click();
  for (const tab of [page, guest]) {
    await expect(tab.getByText("Connected", { exact: true })).toBeVisible();
    await expect.poll(() => sending(tab)).toEqual(["video", "video", "audio"]);
    await expect
      .poll(() =>
        tab
          .locator("video")
          .evaluateAll(
            (items) =>
              items.filter(
                (v) =>
                  v instanceof HTMLVideoElement &&
                  v.videoWidth &&
                  v.currentTime > 0,
              ).length,
          ),
      )
      .toBe(4);
    await expect(tab.locator("audio")).toHaveCount(1);
  }
  await page.getByRole("button", { name: "Chat" }).click();
  await page.getByLabel("Message", { exact: true }).fill("Hello");
  await page.getByLabel("Send message").click();
  await expect(
    guest.getByRole("button", { name: "Chat, 1 new" }),
  ).toBeVisible();
  // Files need no server either.
  await page.getByLabel("Files").setInputFiles({
    name: "plan.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("Lunch"),
  });
  await expect(page.locator(".messages .own").last()).toContainText("1 KB");
  await guest.getByRole("button", { name: "Chat, 2 new" }).click();
  await expect(guest.getByLabel("Save plan.txt")).toBeVisible();
  await guest.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await camera(page, "Back", true).click();
  await expect(guest.locator("video")).toHaveCount(3);
  await guest.getByText("Mute", { exact: true }).click();
  await expect(page.locator("audio")).toHaveCount(0);
  await leave(page);
  await expect(guest.getByText("Call ended")).toBeVisible();
  expect(await stopped(page)).toBe(true);
  expect(await stopped(guest)).toBe(true);
  expect(forbidden).toEqual([]);
  await guest.close();
});
test("the join form rejects bad links and an invalid packet never starts sending", async ({
  page,
}) => {
  await page.goto("/call#join");
  await page
    .getByLabel("Call code or link")
    .fill("https://invalid.example/call#bad");
  await page.getByText("Continue").click();
  await expect(page.getByText(/Check the code or link/)).toBeVisible();
  await page.goto("/");
  await preview(page, "/call#p1." + "a".repeat(32), "Guest");
  await expect(page.getByText(/doesn’t work anymore/)).toBeVisible();
  expect(await stopped(page)).toBe(true);
});

test("a guest can switch cameras after the host replies slowly", async ({
  page,
  browser,
}) => {
  test.setTimeout(90000);
  const guest = await browser.newPage();
  await preview(page, "/call#create", "Host", true);
  await preview(
    guest,
    await page.getByLabel("Call link").inputValue(),
    "Guest",
    true,
  );
  const code = await guest.getByLabel("Your reply code").inputValue();
  // Long enough for idle network routes to expire while people swap codes.
  await page.waitForTimeout(40000);
  await page.getByLabel("Guest reply code").fill(code);
  await page.getByText("Next", { exact: true }).click();
  await page.getByText("Start", { exact: true }).click();
  await expect(guest.getByText("Connected", { exact: true })).toBeVisible();
  await guest.getByRole("button", { name: "Flip", exact: true }).click();
  await expect(
    page
      .locator(".tile")
      .filter({ has: page.getByLabel("Guest · Back") })
      .locator("video"),
  ).toHaveCount(1);
  await leave(guest);
  await expect(page.getByText("Call ended")).toBeVisible();
  await guest.close();
});

test("phone can share a manual invite and join without granting media access", async ({
  page,
  browser,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "share", {
      value: async (data: ShareData) => {
        const input = document.querySelector<HTMLInputElement>(
          '[aria-label="Call link"]',
        );
        document.body.dataset.shared = String(
          !!data.url && data.url === input?.value,
        );
      },
    });
  });
  await preview(page, "/call#create", "Host");
  await page.getByText("Share link").click();
  await expect(page.locator("body")).toHaveAttribute("data-shared", "true");
  const guest = await browser.newPage({
    viewport: { width: 360, height: 640 },
  });
  await deny(guest);
  await guest.goto(await page.getByLabel("Call link").inputValue());
  const field = guest.getByPlaceholder("Your name");
  await expect(field).toBeInViewport();
  await field.fill("Guest");
  await guest.getByText("Get reply code").click();
  await page
    .getByLabel("Guest reply code")
    .fill(await guest.getByLabel("Your reply code").inputValue());
  await page.getByText("Next", { exact: true }).click();
  await page.getByText("Start", { exact: true }).click();
  await expect(guest.getByText("Connected", { exact: true })).toBeVisible();
  await expect(guest.locator("video")).toHaveCount(2);
  await expect(page.locator("audio")).toHaveCount(0);
  await leave(guest);
  await guest.close();
});

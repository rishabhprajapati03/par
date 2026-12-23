import { expect, test, Page } from "@playwright/test";
import { simulate, stopped } from "./media";
async function prepare(page: Page, name: string, url: string, single = false) {
  await simulate(page, single);
  await page.addInitScript(() => {
    const sockets: WebSocket[] = [];
    const pcs: RTCPeerConnection[] = [];
    window.RTCPeerConnection = class extends RTCPeerConnection {
      constructor(config?: RTCConfiguration) {
        super(config);
        pcs.push(this);
      }
    };
    Object.assign(window, { pcs });
    window.WebSocket = class extends WebSocket {
      constructor(url: string | URL, p?: string | string[]) {
        super(url, p);
        if (String(url).endsWith("/signal")) sockets.push(this);
      }
    };
    Object.assign(window, { drop: () => sockets.at(-1)?.close() });
  });
  page.on("pageerror", (e) => console.error(e.message));
  await page.goto(url);
  await page.getByText("Enable cameras and mic").click();
  await page.getByPlaceholder("Your display name").fill(name);
  await page
    .getByText(name === "Host" ? "Create private room" : "Request to join")
    .click();
}
test("approval, dual media negotiation, controls, interruption and teardown", async ({
  page,
  browser,
}) => {
  const guest = await browser.newPage({
    viewport: { width: 390, height: 844 },
  });
  await prepare(page, "Host", "/call#create");
  const link = await page.getByLabel("Invitation link").inputValue();
  await prepare(guest, "Guest", link);
  await expect(guest.getByText("Waiting for host approval")).toBeVisible();
  await expect(guest.locator("audio")).toHaveCount(0);
  await page.getByText("Accept call").click();
  for (const tab of [page, guest]) {
    await expect(tab.getByText("Connected", { exact: true })).toBeVisible();
    await expect
      .poll(() =>
        tab
          .locator("video")
          .evaluateAll(
            (v) =>
              v.filter(
                (n) =>
                  n instanceof HTMLVideoElement &&
                  n.videoWidth &&
                  n.currentTime > 0,
              ).length,
          ),
      )
      .toBe(4);
    await expect(tab.locator("audio")).toHaveCount(1);
    await expect
      .poll(() =>
        tab
          .locator("audio")
          .evaluate((el) => (el as HTMLAudioElement).currentTime),
      )
      .toBeGreaterThan(0);
  }
  await guest.getByText("Mute", { exact: true }).click();
  await expect(page.locator("audio")).toHaveCount(0);
  await guest.getByText("Unmute").click();
  await expect(page.locator("audio")).toHaveCount(1);
  await page.getByText("Rear on").click();
  await expect(guest.locator("video")).toHaveCount(3);
  await expect(
    guest.locator(".tile").filter({ hasText: "Host · rear" }).locator("video"),
  ).toHaveCount(0);
  await page.getByText("Rear off").click();
  await expect(guest.locator("video")).toHaveCount(4);
  await guest.getByLabel("Focus layout").click();
  await guest.getByLabel("Grid layout").click();
  await guest.getByLabel("Video quality").selectOption("360");
  await guest.evaluate(() =>
    (window as unknown as Window & { drop: () => void }).drop(),
  );
  await expect(page.getByText("Reconnecting")).toBeVisible();
  await expect.poll(() => guest.evaluate(() => window.pcs.length)).toBe(2);
  await expect(guest.getByText("Connected", { exact: true })).toBeVisible();
  await expect
    .poll(() =>
      guest
        .locator("video")
        .evaluateAll(
          (v) =>
            v.filter((n) => n instanceof HTMLVideoElement && n.videoWidth)
              .length,
        ),
    )
    .toBe(4);
  await guest.getByText("End call").click();
  await expect(page.getByText("Call ended")).toBeVisible();
  expect(await stopped(guest)).toBe(true);
  expect(await stopped(page)).toBe(true);
  await guest.close();
});
test("home and invitation form fit narrow and wide screens", async ({
  page,
}) => {
  await page.goto("/");
  for (const [width, height] of [
    [1440, 900],
    [375, 812],
    [812, 375],
    [768, 1024],
  ]) {
    await page.setViewportSize({ width, height });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(width);
    if (process.env.SCREENSHOTS)
      await page.screenshot({
        path: "/tmp/parallax" + width + ".jpg",
        fullPage: true,
      });
  }
  await page.getByText("Join room").click();
  await page
    .getByLabel("Invitation link")
    .fill("https://invalid.example/call#bad");
  await page.getByText("Continue").click();
  await expect(page.getByText(/valid invitation/)).toBeVisible();
});

declare global {
  interface Window {
    pcs: RTCPeerConnection[];
  }
}
test("single camera switch and simultaneous ICE restarts preserve one audio sender", async ({
  page,
  browser,
}) => {
  const guest = await browser.newPage({
    viewport: { width: 844, height: 390 },
  });
  await prepare(page, "Host", "/call#create", true);
  await prepare(
    guest,
    "Guest",
    await page.getByLabel("Invitation link").inputValue(),
    true,
  );
  await page.getByText("Accept call").click();
  const tabs = [page, guest];
  for (const tab of tabs) {
    await expect(tab.getByText("Connected", { exact: true })).toBeVisible();
    await expect(tab.locator("video")).toHaveCount(2);
    expect(
      await tab.evaluate(
        () =>
          window.pcs[0].getSenders().filter((s) => s.track?.kind === "audio")
            .length,
      ),
    ).toBe(1);
  }
  await guest.getByRole("button", { name: "Switch", exact: true }).click();
  await expect(
    page.locator(".tile").filter({ hasText: "Guest · rear" }).locator("video"),
  ).toHaveCount(1);
  await Promise.all(
    tabs.map((tab) =>
      tab.evaluate(() => {
        const pc = window.pcs[0];
        const before = pc.localDescription?.sdp.match(/a=ice-ufrag:(\S+)/)?.[1];
        Object.assign(window, { before });
        pc.restartIce();
      }),
    ),
  );
  for (const tab of tabs) {
    await expect
      .poll(() =>
        tab.evaluate(() => {
          const pc = window.pcs[0];
          return (
            window.pcs.length === 1 &&
            pc.connectionState === "connected" &&
            pc.signalingState === "stable" &&
            pc.localDescription?.sdp.match(/a=ice-ufrag:(\S+)/)?.[1] !==
              Reflect.get(window, "before")
          );
        }),
      )
      .toBe(true);
    await tab.getByLabel("Call statistics").click();
    await expect(tab.getByText(/Jitter/)).toBeVisible();
    await tab.getByLabel("Call statistics").click();
  }
  await page.evaluate(() => Reflect.get(window, "drop")());
  await page.getByText("End call").click();
  await expect(guest.getByText("Call ended")).toBeVisible();
  await guest.close();
});
test("four callers join by code and link, mute, hide self and leave independently", async ({
  page,
  browser,
}) => {
  test.setTimeout(90000);
  await prepare(page, "Host", "/call#create");
  const link = await page.getByLabel("Invitation link").inputValue();
  const code = await page.getByLabel("Room code").inputValue();
  expect(code.length).toBe(6);
  const first = await browser.newPage({
    viewport: { width: 375, height: 812 },
  });
  await simulate(first);
  await first.goto("/call#join");
  await first.getByPlaceholder("Your display name").fill("First");
  await first.getByLabel("Invitation link").fill(code.toLowerCase());
  await first.getByText("Continue").click();
  await expect(first.getByPlaceholder("Your display name")).toHaveValue(
    "First",
  );
  await first.getByText("Enable cameras and mic").click();
  await first.getByText("Request to join").click();
  await page.getByText("Accept call").click();
  const second = await browser.newPage(),
    third = await browser.newPage();
  await Promise.all([
    prepare(second, "Second", link),
    prepare(third, "Third", link),
  ]);
  for (let n = 0; n < 2; n++) await page.getByText("Accept call").click();
  for (const tab of [page, first, second, third]) {
    await expect(tab.locator("video")).toHaveCount(8);
    await expect(tab.locator("audio")).toHaveCount(3);
    await expect(tab.getByText("Connected", { exact: true })).toBeVisible();
  }
  await first.getByText("Hide me").click();
  await expect(first.locator("video")).toHaveCount(6);
  await first.getByText("Sound on").click();
  await expect
    .poll(() =>
      first
        .locator("audio")
        .evaluateAll((els) =>
          els.every((el) => (el as HTMLAudioElement).muted),
        ),
    )
    .toBe(true);
  await second.getByText("Mute", { exact: true }).click();
  await expect(page.locator("audio")).toHaveCount(2);
  await expect(third.locator("audio")).toHaveCount(2);
  await third.getByText("End call").click();
  await expect(page.locator("video")).toHaveCount(6);
  await page.getByText("End call").click();
  for (const tab of [first, second, third]) {
    await expect(tab.getByText("Call ended")).toBeVisible();
    await tab.close();
  }
});

test("a mobile guest can enter a name before permissions and join after denial", async ({
  page,
  browser,
}) => {
  await prepare(page, "Host", "/call#create");
  const link = await page.getByLabel("Invitation link").inputValue();
  expect(new URL(link).origin === new URL(page.url()).origin).toBe(true);
  expect(new URL(link).hash.length).toBe(7);
  const guest = await browser.newPage({
    viewport: { width: 360, height: 640 },
  });
  await guest.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      throw new DOMException("Denied", "NotAllowedError");
    };
  });
  await guest.goto(link);
  const field = guest.getByPlaceholder("Your display name");
  await expect(field).toBeInViewport();
  await field.fill("Guest");
  await guest.getByText("Enable cameras and mic").click();
  await expect(guest.getByText(/Could not start capture/)).toBeVisible();
  await expect(field).toHaveValue("Guest");
  await guest.getByText("Request to join").click();
  await page.getByText("Accept call").click();
  await expect(guest.getByText("Connected", { exact: true })).toBeVisible();
  await expect(guest.locator("video")).toHaveCount(2);
  await expect(page.locator("audio")).toHaveCount(0);
  await guest.getByText("End call").click();
  await guest.close();
});

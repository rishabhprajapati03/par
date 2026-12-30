import { expect, test, Page } from "@playwright/test";
import { maxPeople } from "../../lib/protocol";
import { deny, simulate, stopped } from "./media";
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
  // Calls start with one camera, and people add the other.
  if (!single) await page.getByText("Rear off").click();
  await page.getByPlaceholder("Your display name").fill(name);
  await page
    .getByText(name === "Host" ? "Start call" : "Request to join")
    .click();
}
async function endForEveryone(host: Page) {
  await host.getByText("End call").click();
  await host.getByText("End for everyone").click();
  await expect(host.getByText("Call ended")).toBeVisible();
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
  await expect(page.getByLabel("Guest muted")).toHaveCount(2);
  await expect(guest.getByLabel("You muted")).toHaveCount(2);
  await guest.getByText("Unmute").click();
  await expect(page.locator("audio")).toHaveCount(1);
  await expect(page.getByLabel("Guest muted")).toHaveCount(0);
  await page.getByText("Rear on").click();
  await expect(guest.locator("video")).toHaveCount(3);
  await expect(
    guest.locator(".tile").filter({ hasText: "Host · rear" }).locator("video"),
  ).toHaveCount(0);
  await page.getByText("Rear off").click();
  await expect(guest.locator("video")).toHaveCount(4);
  await guest.getByLabel("Focus layout").click();
  await guest.getByLabel("Grid layout").click();
  await guest.getByText("More", { exact: true }).click();
  await guest.getByLabel("Video quality").selectOption("360");
  await guest.keyboard.press("Escape");
  await expect(guest.locator(".sheet")).toHaveCount(0);
  await guest.evaluate(() =>
    (window as unknown as Window & { drop: () => void }).drop(),
  );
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
  await expect(guest.getByText("Call ended")).toBeVisible();
  expect(await stopped(guest)).toBe(true);
  // The room outlives its last guest, so the same link works again.
  await expect(page.getByText("Your room is ready")).toBeVisible();
  await guest.goto(link);
  await guest.getByPlaceholder("Your display name").fill("Guest");
  await guest.getByText("Request to join").click();
  await page.getByText("Accept call").click();
  await expect(guest.getByText("Connected", { exact: true })).toBeVisible();
  await endForEveryone(page);
  await expect(guest.getByText("Call ended")).toBeVisible();
  expect(await stopped(page)).toBe(true);
  await guest.close();
});
test("starting a call needs only a name, then waits on the call screen", async ({
  page,
  browser,
}) => {
  await simulate(page);
  await page.goto("/");
  await page.getByText("Start call").click();
  // One camera opens by itself, with nothing to choose first.
  await expect(page.getByText("Rear off")).toBeEnabled();
  await expect(page.locator(".lens video")).toHaveCount(1);
  await expect(page.getByRole("checkbox")).toHaveCount(0);
  for (const [width, height] of [
    [1440, 900],
    [360, 640],
    [844, 390],
  ]) {
    await page.setViewportSize({ width, height });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(width);
    if (process.env.SCREENSHOTS)
      await page.screenshot({
        path: process.env.SCREENSHOTS + "/lobby" + width + ".png",
      });
  }
  await page.getByPlaceholder("Your display name").fill("Host");
  await page.getByText("Start call").click();
  await expect(page.getByText("Waiting for others to join")).toBeVisible();
  await expect(page.locator(".call video")).toHaveCount(1);
  await page.getByText("Rear off").click();
  await expect(page.locator(".call video")).toHaveCount(2);
  for (const [width, height] of [
    [1440, 900],
    [360, 640],
    [844, 390],
  ]) {
    await page.setViewportSize({ width, height });
    await expect(page.getByLabel("Room code")).toBeInViewport();
    await expect(page.getByText("End call")).toBeInViewport();
    expect(await fits(page)).toBe(true);
    if (process.env.SCREENSHOTS)
      await page.screenshot({
        path: process.env.SCREENSHOTS + "/waiting" + width + ".png",
      });
  }
  const link = await page.getByLabel("Invitation link").inputValue();
  await page.getByLabel("Close invitation").click();
  await expect(page.locator(".invitation")).toHaveCount(0);

  const guest = await browser.newPage();
  await prepare(guest, "Guest", link);
  await page.getByText("Accept call").click();
  await expect(guest.getByText("Connected", { exact: true })).toBeVisible();
  // Voice asks for more data, comes first, and repeats itself against loss.
  await expect
    .poll(() =>
      guest.evaluate(() => {
        const [front, , mic] = window.pcs[0].getSenders();
        const [voice] = mic.getParameters().encodings;
        return [
          voice.maxBitrate,
          voice.priority,
          front.getParameters().encodings[0].maxBitrate,
        ];
      }),
    )
    .toEqual([64000, "high", 3000000]);
  for (const side of ["localDescription", "remoteDescription"] as const) {
    const sdp = await guest.evaluate((s) => window.pcs[0][s]!.sdp, side);
    const first = sdp.match(/m=audio \d+ \S+ (\d+)/)![1];
    expect(sdp).toContain(`a=rtpmap:${first} red/`);
  }
  await guest.getByText("End call").click();
  await guest.close();
  // Alone, there is nobody to confirm with.
  await expect(page.getByText("Waiting for others to join")).toBeVisible();
  await page.getByText("End call").click();
  await expect(page.getByText("Call ended")).toBeVisible();
  expect(await stopped(page)).toBe(true);
});
test("explains when a phone cannot add its second camera during a call", async ({
  page,
  browser,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await prepare(page, "Host", "/call#create", true);
  const guest = await browser.newPage();
  await prepare(
    guest,
    "Guest",
    await page.getByLabel("Invitation link").inputValue(),
    true,
  );
  await page.getByText("Accept call").click();
  await expect(guest.locator("video")).toHaveCount(2);
  const popup = page.locator(".limit");
  await page.getByText("Rear off").click();
  await expect(popup).toContainText("Your front camera is still on");
  const shown = Date.now();
  if (process.env.SCREENSHOTS)
    await page.screenshot({ path: process.env.SCREENSHOTS + "/limit.png" });
  await expect(guest.locator("video")).toHaveCount(2);
  await expect(popup).toHaveCount(0);
  const waited = Date.now() - shown;
  expect(waited).toBeGreaterThan(6500);
  expect(waited).toBeLessThan(10000);
  // The button stays, so they can try again and close the message early.
  await page.getByText("Rear off").click();
  await page.getByLabel("Close message").click();
  await expect(popup).toHaveCount(0);
  await page.getByRole("button", { name: "Switch", exact: true }).click();
  await expect(
    guest.locator(".tile").filter({ hasText: "Host · rear" }).locator("video"),
  ).toHaveCount(1);
  await endForEveryone(page);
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
  await page.getByText("Join call").click();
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
  await endForEveryone(page);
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
  await first.getByText("Rear off").click();
  await first.getByText("Request to join").click();
  await page.getByText("Accept call").click();
  const second = await browser.newPage(),
    third = await browser.newPage();
  await Promise.all([
    prepare(second, "Second", link),
    prepare(third, "Third", link),
  ]);
  // The prompt leaves the call visible and usable.
  await expect(page.locator(".knock")).toBeInViewport();
  await expect(page.locator(".invitation")).toHaveCount(0);
  await page.getByLabel("Focus layout").click();
  await page.getByLabel("Grid layout").click();
  for (let n = 0; n < 2; n++) await page.getByText("Accept call").click();
  await expect(page.locator(".knock")).toHaveCount(0);
  for (const tab of [page, first, second, third]) {
    await expect(tab.locator("video")).toHaveCount(8);
    await expect(tab.locator("audio")).toHaveCount(3);
    await expect(tab.getByText("Connected", { exact: true })).toBeVisible();
  }
  await first.getByText("More", { exact: true }).click();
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
  await endForEveryone(page);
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
  await deny(guest);
  await guest.goto(link);
  const field = guest.getByPlaceholder("Your display name");
  await expect(field).toBeInViewport();
  // A link already carries the room, so the guest is never asked for a code.
  await expect(guest.getByLabel("Invitation link")).toHaveCount(0);
  await field.fill("Guest");
  await expect(guest.getByText(/Could not start capture/)).toBeVisible();
  await expect(field).toHaveValue("Guest");
  await guest.getByText("Request to join").click();
  await expect(guest.getByText("Waiting for host approval")).toBeVisible();
  await expect(guest.getByLabel("Your reply code")).toHaveCount(0);
  await page.getByText("Accept call").click();
  await expect(guest.getByText("Connected", { exact: true })).toBeVisible();
  await expect(guest.locator("video")).toHaveCount(2);
  await expect(page.locator("audio")).toHaveCount(0);
  await guest.getByText("End call").click();
  await guest.close();
});

// Every visible tile must sit inside the feed area without overlapping.
async function fits(page: Page) {
  return page.evaluate(() => {
    const feeds = document.querySelector(".feeds")!;
    const area = feeds.getBoundingClientRect();
    const boxes = [...feeds.children]
      .map((el) => el.getBoundingClientRect())
      .filter((b) => b.width);
    const root = document.documentElement;
    return (
      root.scrollWidth <= innerWidth &&
      root.scrollHeight <= innerHeight &&
      boxes.length > 0 &&
      boxes.every(
        (a, i) =>
          a.width > 60 &&
          a.height > 40 &&
          a.left >= area.left - 1 &&
          a.right <= area.right + 1 &&
          a.top >= area.top - 1 &&
          a.bottom <= area.bottom + 1 &&
          boxes
            .slice(i + 1)
            .every(
              (b) =>
                a.right <= b.left ||
                b.right <= a.left ||
                a.bottom <= b.top ||
                b.bottom <= a.top,
            ),
      )
    );
  });
}
test("shows a window per active camera and only the name when both are off", async ({
  page,
  browser,
}) => {
  test.setTimeout(90000);
  const guest = await browser.newPage({
    viewport: { width: 390, height: 844 },
  });
  await prepare(page, "Host", "/call#create");
  await prepare(
    guest,
    "Guest",
    await page.getByLabel("Invitation link").inputValue(),
  );
  await page.getByText("Accept call").click();
  // Tiles for one person, as the host and the guest each see them.
  const expectHost = async (labels: string[]) => {
    for (const [tab, name] of [
      [page, "You"],
      [guest, "Host"],
    ] as const) {
      const tiles = tab.locator(".tile").filter({ hasText: name });
      await expect(tiles).toHaveCount(labels.length || 1);
      await expect(tiles.locator("video")).toHaveCount(labels.length);
      for (const side of labels)
        await expect(tab.getByLabel(`Focus ${name} · ${side}`)).toBeVisible();
      if (!labels.length) await expect(tiles).toHaveText(name);
      expect(await fits(tab)).toBe(true);
    }
  };
  await expectHost(["front", "rear"]);
  await page.getByText("Rear on").click();
  await expectHost(["front"]);
  await page.getByText("Front on").click();
  await expectHost([]);
  await page.getByText("Rear off").click();
  await expectHost(["rear"]);
  await page.getByText("Front off").click();
  await expectHost(["front", "rear"]);

  // Closing the focused window returns to the grid, and it stays there.
  await guest.getByLabel("Focus Host · rear").click();
  await expect(guest.locator(".feeds .tile:visible")).toHaveCount(1);
  await page.getByText("Rear on").click();
  await expect(guest.getByLabel("Focus layout")).toBeVisible();
  await page.getByText("Rear off").click();
  await expect(guest.locator(".feeds .tile:visible")).toHaveCount(2);

  // With every camera off there is nothing to focus.
  for (const tab of [page, guest]) {
    await tab.getByText("Front on").click();
    await tab.getByText("Rear on").click();
  }
  for (const tab of [page, guest]) {
    await expect(tab.locator("video")).toHaveCount(0);
    await expect(tab.locator(".tile")).toHaveCount(2);
    await expect(tab.getByLabel("Focus layout")).toBeDisabled();
    await expect(tab.locator("audio")).toHaveCount(1);
  }
  await page.getByText("More", { exact: true }).click();
  await page.getByText("Hide me").click();
  await expect(page.locator(".tile")).toHaveCount(1);
  await page.getByText("Show me").click();

  // Check the layout rules for each tile count, before enough people can join.
  for (const [width, height] of [
    [1440, 900],
    [1024, 768],
    [768, 1024],
    [390, 844],
    [360, 640],
    [844, 390],
  ]) {
    await page.setViewportSize({ width, height });
    for (let count = 1; count <= 20; count++) {
      await page.evaluate((count) => {
        const feeds = document.querySelector(".feeds")!;
        const tile = feeds.querySelector(".tile")!;
        feeds.replaceChildren(
          ...Array.from({ length: count }, () => tile.cloneNode(true)),
        );
        feeds.className = "feeds tiles-" + count;
      }, count);
      expect(await fits(page), `${count} tiles at ${width}x${height}`).toBe(
        true,
      );
    }
  }
  await guest.getByText("End call").click();
  await guest.close();
});

test("a full room connects everyone and refuses one more person", async ({
  page,
  browser,
}) => {
  test.setTimeout(150000);
  await prepare(page, "Host", "/call#create");
  const link = await page.getByLabel("Invitation link").inputValue();
  const guests: Page[] = [];
  // One guest sends both cameras. The rest join with their devices off.
  for (let n = 1; n < maxPeople; n++) {
    const guest = await browser.newPage();
    guests.push(guest);
    if (n === 1) await prepare(guest, "Guest 1", link);
    else {
      await deny(guest);
      await guest.goto(link);
      await guest.getByPlaceholder("Your display name").fill("Guest " + n);
      await guest.getByText("Request to join").click();
    }
    await page.getByText("Accept call").click();
    await expect(guest.getByRole("button", { name: "End call" })).toBeVisible();
  }
  for (const tab of [page, ...guests]) {
    await expect(tab.getByText(maxPeople + " people")).toBeVisible();
    await expect(tab.getByText("Connected", { exact: true })).toBeVisible({
      timeout: 30000,
    });
    // Two people show two windows each and everyone else shows a name.
    await expect(tab.locator(".tile")).toHaveCount(maxPeople + 2);
    await expect(tab.locator("video")).toHaveCount(4);
    expect(await fits(tab)).toBe(true);
  }
  const extra = await browser.newPage();
  await extra.goto(link);
  await extra.getByPlaceholder("Your display name").fill("Extra");
  await extra.getByText("Request to join").click();
  await expect(extra.getByText(/This room is full/)).toBeVisible();
  await extra.close();

  await guests.pop()!.getByText("End call").click();
  for (const tab of [page, ...guests]) {
    await expect(tab.getByText(maxPeople - 1 + " people")).toBeVisible();
    await expect(tab.getByText("Connected", { exact: true })).toBeVisible();
    await expect(tab.locator("video")).toHaveCount(4);
  }
  await endForEveryone(page);
  for (const tab of guests)
    await expect(tab.getByText("Call ended")).toBeVisible();
});

test("shares the link, chimes, stays awake, warns before closing and confirms leaving", async ({
  page,
  browser,
}) => {
  await page.addInitScript(() => {
    const log = { shared: "", chimes: 0, locks: 0, released: 0 };
    Object.assign(window, { log });
    Object.defineProperty(navigator, "share", {
      value: async (data: ShareData) => {
        log.shared = data.url ?? "";
      },
    });
    Object.defineProperty(navigator, "wakeLock", {
      value: {
        request: async () => {
          log.locks++;
          return { release: async () => void log.released++ };
        },
      },
    });
    window.AudioContext = class extends AudioContext {
      constructor() {
        super();
        log.chimes++;
      }
    };
  });
  const log = () => page.evaluate(() => Reflect.get(window, "log"));
  const leaving = () =>
    page.evaluate(() => {
      const event = new Event("beforeunload", { cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    });
  await prepare(page, "Host", "/call#create");
  const link = await page.getByLabel("Invitation link").inputValue();
  await page.getByText("Share link").click();
  await expect.poll(async () => (await log()).shared).toBe(link);
  expect(await log()).toMatchObject({ chimes: 0 });
  const guest = await browser.newPage();
  await prepare(guest, "Guest", link);
  await expect(page.getByText("Guest wants to join")).toBeVisible();
  await expect.poll(async () => (await log()).chimes).toBe(1);
  await page.getByText("Accept call").click();
  await expect(page.getByText("Connected", { exact: true })).toBeVisible();
  // Development mounts twice, so count the locks still held.
  const held = async () => {
    const { locks, released } = await log();
    return locks - released;
  };
  await expect.poll(held).toBe(1);

  await expect(page.locator(".closing")).toHaveCount(0);
  await page.evaluate(() => {
    const now = Date.now.bind(Date);
    Date.now = () => now() + 56 * 60000;
  });
  await expect(page.getByText("This room closes in 4 minutes.")).toBeVisible();
  expect(await fits(page)).toBe(true);

  // A refresh returns to the call, so nothing needs a warning.
  expect(await leaving()).toBe(false);
  await page.getByText("End call").click();
  await page.getByText("Stay", { exact: true }).click();
  await expect(page.getByText("Connected", { exact: true })).toBeVisible();
  await endForEveryone(page);
  await expect(guest.getByText("This room has closed.")).toBeVisible();
  expect(await leaving()).toBe(false);
  await expect.poll(held).toBe(0);
  await guest.close();
});

test("wakes the server on every page and waits while it starts", async ({
  page,
}) => {
  for (const path of ["/", "/test", "/call#join"]) {
    const wake = page.waitForResponse((r) => r.url().endsWith("/wake"));
    await page.goto(path);
    await wake;
  }
  let attempts = 0;
  await page.route("**/api/rooms", (route) =>
    ++attempts < 3 ? route.abort() : route.continue(),
  );
  await page.goto("/");
  await page.getByText("Start call").click();
  await page.getByPlaceholder("Your display name").fill("Host");
  await page.getByText("Start call").click();
  await expect(page.getByText(/Starting the server/)).toBeVisible();
  await expect(page.getByText("Your room is ready")).toBeVisible();
  await expect(page.getByText(/Starting the server/)).toHaveCount(0);
});

test("raises a hand, reacts, shows who speaks and lets the host remove a guest", async ({
  page,
  browser,
}) => {
  await prepare(page, "Host", "/call#create");
  const link = await page.getByLabel("Invitation link").inputValue();
  const guest = await browser.newPage({
      viewport: { width: 390, height: 844 },
    }),
    late = await browser.newPage();
  await prepare(guest, "Guest", link);
  await page.getByText("Accept call").click();
  await expect(guest.getByText("Connected", { exact: true })).toBeVisible();
  // The simulated microphone beeps, which counts as speaking.
  await expect(page.locator(".feeds .speaking").first()).toBeVisible();

  await guest.getByText("More", { exact: true }).click();
  await guest.getByText("Raise hand").click();
  await expect(page.locator(".feeds .tile", { hasText: "✋" })).toHaveCount(2);
  await guest.getByLabel("React 👍").click();
  // Check both screens together, because reactions soon disappear.
  await Promise.all(
    (
      [
        [page, "Guest"],
        [guest, "You"],
      ] as const
    ).map(async ([tab, name]) => {
      const reaction = tab.locator(".reactions p");
      await expect(reaction).toHaveText("👍 " + name);
      await expect(reaction).toHaveCount(0);
    }),
  );

  // Someone who joins later still sees the raised hand.
  await prepare(late, "Late", link);
  await page.getByText("Accept call").click();
  await expect(late.getByText("3 people")).toBeVisible();
  await expect(late.locator(".tile", { hasText: "✋" })).toHaveCount(2);
  await late.getByLabel("People").click();
  await expect(late.locator(".person")).toHaveCount(3);
  await expect(late.getByText("Remove")).toHaveCount(0);

  await page.getByLabel("People").click();
  await page.getByLabel("Remove Guest").click();
  await expect(guest.getByText(/host removed you/)).toBeVisible();
  expect(await stopped(guest)).toBe(true);
  for (const tab of [page, late]) {
    await expect(tab.locator(".person")).toHaveCount(2);
    await expect(tab.getByText("Connected", { exact: true })).toBeVisible();
  }
  await page.keyboard.press("Escape");
  await expect(page.locator(".sheet")).toHaveCount(0);
  // An open menu must not block ending the call.
  await page.getByText("More", { exact: true }).click();
  await endForEveryone(page);
  await guest.close();
  await late.close();
});
test("the floating view drags inside the call and swaps when tapped", async ({
  page,
  browser,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await prepare(page, "Host", "/call#create");
  const guest = await browser.newPage();
  await prepare(
    guest,
    "Guest",
    await page.getByLabel("Invitation link").inputValue(),
  );
  await page.getByText("Accept call").click();
  await expect(page.locator(".feeds video")).toHaveCount(2);
  const own = page.locator(".self");
  await expect(own.locator("video")).toHaveCount(2);
  const before = (await own.boundingBox())!;
  await page.mouse.move(before.x + 20, before.y + 20);
  await page.mouse.down();
  await page.mouse.move(before.x - 40, before.y - 200, { steps: 6 });
  await page.mouse.move(-500, -500, { steps: 6 });
  await page.mouse.up();
  const after = (await own.boundingBox())!;
  const stage = (await page.locator(".stage").boundingBox())!;
  expect(Math.abs(after.x - stage.x)).toBeLessThan(2);
  expect(Math.abs(after.y - stage.y)).toBeLessThan(2);
  // Dragging does not swap, tapping does, and tapping again restores.
  await expect(page.getByLabel("Focus layout")).toBeVisible();
  await page.getByLabel("Focus You · front").click();
  await expect(page.locator(".feeds .tile:visible")).toHaveText(/You · front/);
  await expect(own.locator(".tile")).toHaveText([/Guest/, /Guest/]);
  await page.getByLabel("Focus You · front").click();
  await expect(own.locator(".tile")).toHaveText([/You/, /You/]);
  await guest.close();
});

test("the host refreshes and rejoins, and keeps a muted microphone muted", async ({
  page,
  browser,
}) => {
  await prepare(page, "Host", "/call#create", true);
  const link = await page.getByLabel("Invitation link").inputValue();
  // Refreshing while alone keeps the same link.
  await page.reload();
  await expect(page.getByLabel("Invitation link")).toHaveValue(link);
  const guest = await browser.newPage();
  await prepare(guest, "Guest", link, true);
  await page.getByText("Accept call").click();
  await expect(guest.getByText("Connected", { exact: true })).toBeVisible();
  await page.getByText("Mute", { exact: true }).click();
  await expect(guest.getByLabel("Host muted")).toHaveCount(1);

  for (const tab of [page, guest]) {
    await tab.reload();
    for (const each of [page, guest]) {
      await expect(each.getByText("Connected", { exact: true })).toBeVisible();
      await expect(each.locator("video")).toHaveCount(2);
    }
    await expect(page.getByText("Unmute")).toBeVisible();
    await expect(guest.getByLabel("Host muted")).toHaveCount(1);
    await expect(page.locator("audio")).toHaveCount(1);
  }
  // Nobody was asked for approval or a name again.
  await expect(page.locator(".knock")).toHaveCount(0);

  await endForEveryone(page);
  expect(await page.evaluate(() => sessionStorage.length)).toBe(0);
  await expect(guest.getByText("Call ended")).toBeVisible();
  expect(await guest.evaluate(() => sessionStorage.length)).toBe(0);
  // A finished call does not come back.
  await page.reload();
  await expect(page.getByText("Join a call")).toBeVisible();
  await guest.close();
});
test("starting a new call closes the one this tab left behind", async ({
  page,
  browser,
}) => {
  await prepare(page, "Host", "/call#create", true);
  const link = await page.getByLabel("Invitation link").inputValue();
  await page.goto("/");
  await page.getByText("Start call").click();
  await expect(page.getByPlaceholder("Your display name")).toBeVisible();
  const guest = await browser.newPage();
  await prepare(guest, "Guest", link, true);
  await expect(guest.getByText(/Room unavailable/)).toBeVisible();
  await guest.close();
});
test("chats privately, shares a screen and keeps a small window", async ({
  page,
  browser,
}) => {
  const frames: string[] = [];
  page.on("websocket", (s) =>
    s.on("framesent", ({ payload }) => frames.push(String(payload))),
  );
  await page.addInitScript(() => {
    navigator.mediaDevices.getDisplayMedia = async () => {
      const canvas = document.createElement("canvas");
      canvas.width = 1280;
      canvas.height = 720;
      const ctx = canvas.getContext("2d")!;
      setInterval(() => {
        ctx.fillStyle = "navy";
        ctx.fillRect(0, 0, 1280, 720);
        ctx.fillStyle = "white";
        ctx.fillRect((Date.now() / 10) % 1200, 100, 60, 60);
      }, 60);
      return canvas.captureStream(15);
    };
  });
  await prepare(page, "Host", "/call#create", true);
  const guest = await browser.newPage({
    viewport: { width: 390, height: 844 },
  });
  await prepare(
    guest,
    "Guest",
    await page.getByLabel("Invitation link").inputValue(),
    true,
  );
  await page.getByText("Accept call").click();
  for (const tab of [page, guest])
    await expect(tab.getByText("Connected", { exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Chat" }).click();
  await page.getByLabel("Message", { exact: true }).fill("Hello <b>there</b>");
  await page.getByLabel("Send message").click();
  await guest.getByRole("button", { name: "Chat, 1 new" }).click();
  await expect(guest.locator(".messages p")).toHaveText(
    "HostHello <b>there</b>",
  );
  if (process.env.SCREENSHOTS)
    await guest.screenshot({
      path: process.env.SCREENSHOTS + "/chat.png",
      animations: "disabled",
    });
  await guest.getByLabel("Message", { exact: true }).fill("Hi");
  await guest.getByLabel("Message", { exact: true }).press("Enter");
  await expect(page.locator(".messages p")).toHaveCount(2);
  await expect(page.locator(".messages .own")).toHaveCount(1);
  for (const tab of [page, guest]) {
    await tab.keyboard.press("Escape");
    await expect(tab.getByRole("button", { name: "Chat" })).toHaveText("");
  }
  expect(frames.join("")).not.toContain("there");

  // A shared screen fills the other person's view by itself.
  await page.getByText("Share screen").click();
  await expect(guest.getByLabel("Focus Host · screen")).toBeVisible();
  await expect(guest.locator(".feeds .tile:visible")).toHaveCount(1);
  await expect
    .poll(() =>
      guest
        .locator(".screen video")
        .evaluate((v) => (v as HTMLVideoElement).videoWidth),
    )
    .toBe(1280);
  if (process.env.SCREENSHOTS)
    await guest.screenshot({ path: process.env.SCREENSHOTS + "/screen.png" });
  await guest.getByLabel("Grid layout").click();
  await expect(guest.locator(".feeds .tile:visible")).toHaveCount(2);
  // On a narrow screen, sharing moves into More so that every button fits.
  for (const label of ["Mute", "End call"])
    await expect(guest.getByText(label, { exact: true })).toBeInViewport({
      ratio: 1,
    });
  await guest.getByText("More", { exact: true }).click();
  await expect(guest.locator(".sheet .narrow")).toBeDisabled();
  await guest.keyboard.press("Escape");
  await page.getByText("Stop sharing").click();
  await expect(guest.locator(".screen")).toHaveCount(0);

  // The small window survives changes to the call.
  const open = () => guest.evaluate(() => !!document.pictureInPictureElement);
  await guest.getByText("More", { exact: true }).click();
  await guest.getByText("Small window").click();
  await expect.poll(open).toBe(true);
  await page.getByText("Front on").click();
  await expect(guest.locator("video")).toHaveCount(1);
  expect(await open()).toBe(true);
  await guest.getByText("More", { exact: true }).click();
  await guest.getByText("Close small window").click();
  await expect.poll(open).toBe(false);
  await endForEveryone(page);
  await guest.close();
});

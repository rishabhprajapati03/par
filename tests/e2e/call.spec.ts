import { expect, test, Page } from "@playwright/test";
import { maxPeople } from "../../lib/protocol";
import { camera, deny, simulate, stopped } from "./media";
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
  if (!single) await camera(page, "Back", false).click();
  await page.getByPlaceholder("Your name").fill(name);
  await page.getByText(name === "Host" ? "Start call" : "Ask to join").click();
}
// The red button always asks first.
async function leave(page: Page) {
  await page.getByRole("button", { name: "End call" }).click();
  await page.getByText("Leave", { exact: true }).click();
}
async function endForEveryone(host: Page) {
  await host.getByRole("button", { name: "End call" }).click();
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
  const link = await page.getByLabel("Call link").inputValue();
  await prepare(guest, "Guest", link);
  await expect(
    guest.getByText("Waiting for the host to let you in"),
  ).toBeVisible();
  await expect(guest.locator("audio")).toHaveCount(0);
  await page.getByText("Let in").click();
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
  await camera(page, "Back", true).click();
  await expect(guest.locator("video")).toHaveCount(3);
  await expect(
    guest
      .locator(".tile")
      .filter({ has: guest.getByLabel("Host · Back") })
      .locator("video"),
  ).toHaveCount(0);
  await camera(page, "Back", false).click();
  await expect(guest.locator("video")).toHaveCount(4);
  await guest.getByLabel("Enlarge Host · Back").click();
  await guest.getByLabel("Show everyone").click();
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
  await leave(guest);
  await expect(guest.getByText("Call ended")).toBeVisible();
  expect(await stopped(guest)).toBe(true);
  // The room outlives its last guest, so the same link works again.
  await expect(page.getByText("Waiting for others")).toBeVisible();
  await guest.goto(link);
  await guest.getByPlaceholder("Your name").fill("Guest");
  await guest.getByText("Ask to join").click();
  await page.getByText("Let in").click();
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
  await expect(camera(page, "Back", false)).toBeEnabled();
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
  }
  await page.getByPlaceholder("Your name").fill("Host");
  await page.getByText("Start call").click();
  await expect(page.getByText("Waiting for others")).toBeVisible();
  await expect(page.locator(".call video")).toHaveCount(1);
  await camera(page, "Back", false).click();
  await expect(page.locator(".call video")).toHaveCount(2);
  for (const [width, height] of [
    [1440, 900],
    [360, 640],
    [844, 390],
  ]) {
    await page.setViewportSize({ width, height });
    await expect(page.getByLabel(/Copy code/)).toBeInViewport();
    await expect(page.getByRole("button", { name: "End call" })).toBeInViewport(
      { ratio: 1 },
    );
    expect(await fits(page)).toBe(true);
  }
  const link = await page.getByLabel("Call link").inputValue();
  await page.getByLabel("Close", { exact: true }).click();
  await expect(page.locator(".invitation")).toHaveCount(0);

  const guest = await browser.newPage();
  await prepare(guest, "Guest", link);
  await page.getByText("Let in").click();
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
    .toEqual([64000, "high", 2000000]);
  for (const side of ["localDescription", "remoteDescription"] as const) {
    const sdp = await guest.evaluate((s) => window.pcs[0][s]!.sdp, side);
    const first = sdp.match(/m=audio \d+ \S+ (\d+)/)![1];
    expect(sdp).toContain(`a=rtpmap:${first} red/`);
  }
  await leave(guest);
  await guest.close();
  // Alone, there is nobody to confirm with.
  await expect(page.getByText("Waiting for others")).toBeVisible();
  await leave(page);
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
    await page.getByLabel("Call link").inputValue(),
    true,
  );
  await page.getByText("Let in").click();
  await expect(guest.locator("video")).toHaveCount(2);
  const popup = page.locator(".notice");
  await page.getByRole("button", { name: "More" }).click();
  await page.getByText("Add back camera").click();
  await expect(popup).toContainText("Your front camera is still on");
  const shown = Date.now();
  await expect(guest.locator("video")).toHaveCount(2);
  await expect(popup).toHaveCount(0);
  const waited = Date.now() - shown;
  expect(waited).toBeGreaterThan(6500);
  expect(waited).toBeLessThan(10000);
  // The entry stays, so they can try again and close the message early.
  await page.getByRole("button", { name: "More" }).click();
  await page.getByText("Add back camera").click();
  await page.getByLabel("Close message").click();
  await expect(popup).toHaveCount(0);
  await page.getByRole("button", { name: "Flip", exact: true }).click();
  await expect(
    guest
      .locator(".tile")
      .filter({ has: guest.getByLabel("Host · Back") })
      .locator("video"),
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
  }
  // A wrong code says so in place, and a real one opens the call.
  const code = page.getByLabel("Call code or link");
  await code.fill("https://invalid.example/call#bad");
  await page.getByText("Join", { exact: true }).click();
  await expect(page.getByText(/Check the code or link/)).toBeVisible();
  await code.fill("abcdef");
  await expect(page.getByText(/Check the code or link/)).toHaveCount(0);
  await page.getByText("Join", { exact: true }).click();
  await expect(page.getByText("Ask to join")).toBeVisible();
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
    await page.getByLabel("Call link").inputValue(),
    true,
  );
  await page.getByText("Let in").click();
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
  await guest.getByRole("button", { name: "Flip", exact: true }).click();
  await expect(
    page
      .locator(".tile")
      .filter({ has: page.getByLabel("Guest · Back") })
      .locator("video"),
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
  const link = await page.getByLabel("Call link").inputValue();
  const code = await page.locator(".code strong").innerText();
  expect(code.length).toBe(6);
  const first = await browser.newPage({
    viewport: { width: 375, height: 812 },
  });
  await simulate(first);
  await first.goto("/call#join");
  await first.getByLabel("Call code or link").fill(code.toLowerCase());
  await first.getByText("Continue").click();
  await first.getByPlaceholder("Your name").fill("First");
  await camera(first, "Back", false).click();
  await first.getByText("Ask to join").click();
  await page.getByText("Let in").click();
  const second = await browser.newPage(),
    third = await browser.newPage();
  await Promise.all([
    prepare(second, "Second", link),
    prepare(third, "Third", link),
  ]);
  // The prompt leaves the call visible and usable.
  await expect(page.locator(".knock")).toBeInViewport();
  await expect(page.locator(".invitation")).toHaveCount(0);
  await page.getByLabel("Enlarge First · Front").click();
  await page.getByLabel("Show everyone").click();
  for (let n = 0; n < 2; n++) await page.getByText("Let in").click();
  await expect(page.locator(".knock")).toHaveCount(0);
  for (const tab of [page, first, second, third]) {
    await expect(tab.locator("video")).toHaveCount(8);
    await expect(tab.locator("audio")).toHaveCount(3);
    await expect(tab.getByText("Connected", { exact: true })).toBeVisible();
  }
  await first.getByText("More", { exact: true }).click();
  await first.getByText("Hide me").click();
  await expect(first.locator("video")).toHaveCount(6);
  await first.getByText("Turn sound off").click();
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
  await leave(third);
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
  const link = await page.getByLabel("Call link").inputValue();
  expect(new URL(link).origin === new URL(page.url()).origin).toBe(true);
  expect(new URL(link).hash.length).toBe(7);
  const guest = await browser.newPage({
    viewport: { width: 360, height: 640 },
  });
  await deny(guest);
  await guest.goto(link);
  const field = guest.getByPlaceholder("Your name");
  await expect(field).toBeInViewport();
  // A link already carries the room, so the guest is never asked for a code.
  await expect(guest.getByLabel("Call link")).toHaveCount(0);
  await field.fill("Guest");
  await expect(guest.getByText(/are blocked/)).toBeVisible();
  await expect(field).toHaveValue("Guest");
  await guest.getByText("Ask to join").click();
  await expect(
    guest.getByText("Waiting for the host to let you in"),
  ).toBeVisible();
  await expect(guest.getByLabel("Your reply code")).toHaveCount(0);
  await page.getByText("Let in").click();
  await expect(guest.getByText("Connected", { exact: true })).toBeVisible();
  await expect(guest.locator("video")).toHaveCount(2);
  await expect(page.locator("audio")).toHaveCount(0);
  await leave(guest);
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
    await page.getByLabel("Call link").inputValue(),
  );
  await page.getByText("Let in").click();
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
        await expect(tab.getByLabel(`${name} · ${side}`)).toBeVisible();
      if (!labels.length) await expect(tiles).toHaveText(name);
      expect(await fits(tab)).toBe(true);
    }
  };
  await expectHost(["Front", "Back"]);
  await camera(page, "Back", true).click();
  await expectHost(["Front"]);
  await camera(page, "Front", true).click();
  await expectHost([]);
  await camera(page, "Back", false).click();
  await expectHost(["Back"]);
  await camera(page, "Front", false).click();
  await expectHost(["Front", "Back"]);

  // The other window stays beside an enlarged one. Closing the enlarged window
  // returns to equal sizes, and it stays that way.
  const tall = async (side: string) =>
    (await guest
      .locator(".feeds .tile")
      .filter({ has: guest.getByLabel("Host · " + side) })
      .boundingBox())!.height;
  await guest.getByLabel("Enlarge Host · Back").click();
  await expect(guest.getByLabel("Show everyone")).toBeVisible();
  expect(await tall("Back")).toBeGreaterThan((await tall("Front")) * 2);
  expect(await fits(guest)).toBe(true);
  await camera(page, "Back", true).click();
  await expect(guest.getByLabel("Show everyone")).toHaveCount(0);
  await camera(page, "Back", false).click();
  await expect(guest.locator(".feeds .tile")).toHaveCount(2);
  expect(Math.abs((await tall("Back")) - (await tall("Front")))).toBeLessThan(
    2,
  );

  // With every camera off there is nothing to focus.
  for (const tab of [page, guest]) {
    await camera(tab, "Front", true).click();
    await camera(tab, "Back", true).click();
  }
  for (const tab of [page, guest]) {
    await expect(tab.locator("video")).toHaveCount(0);
    await expect(tab.locator(".tile")).toHaveCount(2);
    await expect(tab.getByLabel(/^Enlarge/)).toHaveCount(0);
    await expect(tab.locator("audio")).toHaveCount(1);
  }
  await page.getByText("More", { exact: true }).click();
  await page.getByText("Hide me").click();
  await expect(page.locator(".tile")).toHaveCount(1);
  await page.getByText("Show me").click();

  await leave(guest);
  await guest.close();
});

test("a full room connects everyone and refuses one more person", async ({
  page,
  browser,
}) => {
  test.setTimeout(150000);
  await prepare(page, "Host", "/call#create");
  const link = await page.getByLabel("Call link").inputValue();
  const guests: Page[] = [];
  // One guest sends both cameras. The rest join with their devices off.
  for (let n = 1; n < maxPeople; n++) {
    const guest = await browser.newPage();
    guests.push(guest);
    if (n === 1) await prepare(guest, "Guest 1", link);
    else {
      await deny(guest);
      await guest.goto(link);
      await guest.getByPlaceholder("Your name").fill("Guest " + n);
      await guest.getByText("Ask to join").click();
    }
    await page.getByText("Let in").click();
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
  await extra.getByPlaceholder("Your name").fill("Extra");
  await extra.getByText("Ask to join").click();
  await expect(extra.getByText(/This call is full/)).toBeVisible();
  await extra.close();

  await leave(guests.pop()!);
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
      // The microphone check uses sound too, but only the chime has a volume.
      createGain() {
        log.chimes++;
        return super.createGain();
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
  const link = await page.getByLabel("Call link").inputValue();
  await page.getByText("Share", { exact: true }).click();
  await expect.poll(async () => (await log()).shared).toBe(link);
  expect(await log()).toMatchObject({ chimes: 0 });
  const guest = await browser.newPage();
  await prepare(guest, "Guest", link);
  await expect(page.getByText("Guest wants to join")).toBeVisible();
  await expect.poll(async () => (await log()).chimes).toBe(1);
  await page.getByText("Let in").click();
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
  await expect(page.getByText("This call ends in 4 minutes.")).toBeVisible();
  expect(await fits(page)).toBe(true);

  // Closing the page is not the red button, so the browser asks first.
  expect(await leaving()).toBe(true);
  await page.getByRole("button", { name: "End call" }).click();
  await page.getByText("Stay", { exact: true }).click();
  await expect(page.getByText("Connected", { exact: true })).toBeVisible();
  await endForEveryone(page);
  await expect(guest.getByText(/host ended the call/)).toBeVisible();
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
  await page.getByPlaceholder("Your name").fill("Host");
  await page.getByText("Start call").click();
  await expect(page.getByText(/Getting things ready/)).toBeVisible();
  await expect(page.getByText("Waiting for others")).toBeVisible();
  await expect(page.getByText(/Getting things ready/)).toHaveCount(0);
});

test("keeps the server awake while the site is in use, and during a call", async ({
  page,
}) => {
  let pings = 0;
  await page.route("**/wake", (route) => {
    pings++;
    return route.fulfill({ status: 204 });
  });
  const hide = (hidden: boolean) =>
    page.evaluate((hidden) => {
      Object.defineProperty(document, "hidden", {
        value: hidden,
        configurable: true,
      });
      document.dispatchEvent(new Event("visibilitychange"));
    }, hidden);
  await page.clock.install();
  await page.goto("/");
  await expect.poll(() => pings).toBe(1);
  await page.clock.runFor(5 * 60000 + 1000);
  await expect.poll(() => pings).toBe(2);
  // A forgotten tab stops asking, and asks at once when it is used again.
  await hide(true);
  await page.clock.runFor(11 * 60000);
  expect(pings).toBe(2);
  await hide(false);
  await expect.poll(() => pings).toBe(3);

  // The call page keeps asking while the person uses another app.
  await page.goto("/call#join");
  await expect.poll(() => pings).toBe(4);
  await hide(true);
  await expect.poll(() => pings).toBe(5);
  await page.clock.runFor(5 * 60000 + 1000);
  await expect.poll(() => pings).toBe(6);
});

test("raises a hand, reacts, shows who speaks and lets the host remove a guest", async ({
  page,
  browser,
}) => {
  await prepare(page, "Host", "/call#create");
  const link = await page.getByLabel("Call link").inputValue();
  const guest = await browser.newPage({
      viewport: { width: 390, height: 844 },
    }),
    late = await browser.newPage();
  await prepare(guest, "Guest", link);
  await page.getByText("Let in").click();
  await expect(guest.getByText("Connected", { exact: true })).toBeVisible();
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
  await page.getByText("Let in").click();
  await expect(late.getByText("3 people")).toBeVisible();
  // The simulated microphone beeps, which counts as speaking.
  await expect(late.locator(".feeds .speaking").first()).toBeVisible();
  await expect(late.locator(".tile", { hasText: "✋" })).toHaveCount(2);
  await late.getByLabel("People", { exact: true }).click();
  await expect(late.locator(".person")).toHaveCount(3);
  await expect(late.getByText("Remove")).toHaveCount(0);

  await page.getByLabel("People", { exact: true }).click();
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
    await page.getByLabel("Call link").inputValue(),
  );
  await page.getByText("Let in").click();
  await expect(page.locator(".feeds video")).toHaveCount(2);
  const own = page.locator(".self");
  await expect(own.locator("video")).toHaveCount(2);
  const before = (await own.boundingBox())!;
  await page.mouse.move(before.x + 20, before.y + 20);
  await page.mouse.down();
  await page.mouse.move(before.x - 40, before.y - 200, { steps: 6 });
  await page.mouse.move(-500, -500, { steps: 6 });
  await page.mouse.up();
  // It settles in the nearest corner.
  await expect
    .poll(async () => (await own.boundingBox())!.x)
    .toBeLessThan(before.x / 2);
  await page.waitForTimeout(300);
  const after = (await own.boundingBox())!;
  const dock = (await page.locator(".dock").boundingBox())!;
  expect(after.x).toBeCloseTo(dock.x, 0);
  expect(after.y).toBeCloseTo(dock.y, 0);
  // Dragging does not swap, tapping does, and tapping again restores.
  await expect(own.locator(".tile")).toHaveText([/You/, /You/]);
  await page.getByLabel("Enlarge You · Front").click();
  await expect(page.locator(".feeds .tile").first()).toHaveText(/^You · Front/);
  await expect(own.locator(".tile")).toHaveText([/Guest/, /Guest/]);
  await page.getByLabel("Enlarge Guest · Front").click();
  await expect(own.locator(".tile")).toHaveText([/You/, /You/]);
  await guest.close();
});

test("the host refreshes and rejoins, and keeps a muted microphone muted", async ({
  page,
  browser,
}) => {
  await prepare(page, "Host", "/call#create", true);
  const link = await page.getByLabel("Call link").inputValue();
  // Refreshing while alone keeps the same link.
  await page.reload();
  await expect(page.getByLabel("Call link")).toHaveValue(link);
  const guest = await browser.newPage();
  await prepare(guest, "Guest", link, true);
  await page.getByText("Let in").click();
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
  const link = await page.getByLabel("Call link").inputValue();
  await page.goto("/");
  await page.getByText("Start call").click();
  await expect(page.getByPlaceholder("Your name")).toBeVisible();
  const guest = await browser.newPage();
  await prepare(guest, "Guest", link, true);
  await expect(guest.getByText(/isn’t available/)).toBeVisible();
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
    await page.getByLabel("Call link").inputValue(),
    true,
  );
  await page.getByText("Let in").click();
  for (const tab of [page, guest])
    await expect(tab.getByText("Connected", { exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Chat" }).click();
  await page.getByLabel("Message", { exact: true }).fill("Hello <b>there</b>");
  await page.getByLabel("Send message").click();
  await guest.getByRole("button", { name: "Chat, 1 new" }).click();
  await expect(guest.locator(".messages p")).toHaveText(
    "HostHello <b>there</b>",
  );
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
  await expect(guest.getByLabel("Host’s screen")).toBeVisible();
  const tiles = guest.locator(".feeds .tile");
  await expect(tiles).toHaveCount(2);
  await expect(tiles.first()).toHaveClass(/screen/);
  await expect
    .poll(() =>
      guest
        .locator(".screen video")
        .evaluate((v) => (v as HTMLVideoElement).videoWidth),
    )
    .toBe(1280);
  // An upright phone turns the wide picture to use its whole screen.
  await guest.getByRole("button", { name: "Rotate" }).click();
  await expect
    .poll(async () => (await tiles.first().boundingBox())!)
    .toMatchObject({ x: 0, y: 0, width: 390, height: 844 });
  await expect(guest.locator(".full video")).toHaveCSS("object-fit", "contain");
  // Nobody sees the host's camera behind it, so the host stops sending it.
  const sends = () =>
    page.evaluate(() =>
      [0, 3].map(
        (i) =>
          window.pcs.at(-1)!.getTransceivers()[i].sender.getParameters()
            .encodings[0].active,
      ),
    );
  await expect.poll(sends).toEqual([false, true]);
  await expect(guest.locator(".full")).toHaveCSS("transform", /matrix\(0, 1/);
  // Rotation is a choice, for people who turn the phone themselves.
  await guest.getByRole("button", { name: "Rotate" }).click();
  await expect(guest.locator(".full")).toHaveCSS("transform", "none");
  await guest.getByRole("button", { name: "Rotate" }).click();
  await expect(guest.locator(".full")).toHaveCSS("transform", /matrix\(0, 1/);
  await guest.setViewportSize({ width: 844, height: 390 });
  await expect(guest.locator(".full")).toHaveCSS("transform", "none");
  await guest.setViewportSize({ width: 390, height: 844 });
  await guest.getByRole("button", { name: "Close" }).click();
  await expect(guest.locator(".full")).toHaveCount(0);
  await expect.poll(sends).toEqual([true, true]);
  // The camera comes back moving, and never claims to be paused.
  const hosts = guest.locator(".feeds .tile:not(.screen) video").first();
  const at = await hosts.evaluate((v) => (v as HTMLVideoElement).currentTime);
  await expect
    .poll(() => hosts.evaluate((v) => (v as HTMLVideoElement).currentTime))
    .toBeGreaterThan(at);
  await expect(guest.getByText("Paused")).toHaveCount(0);
  await guest.getByLabel("Show everyone").click();
  await expect(tiles).toHaveCount(2);
  // On a narrow screen, sharing moves into More so that every button fits.
  for (const name of ["Mute", "End call"])
    await expect(guest.getByRole("button", { name })).toBeInViewport({
      ratio: 1,
    });
  await guest.getByText("More", { exact: true }).click();
  await expect(guest.locator(".sheet").getByText("Share screen")).toBeVisible();
  await expect(
    guest.locator(".sheet .narrow", { hasText: "Share screen" }),
  ).toBeDisabled();
  await guest.keyboard.press("Escape");
  await page.getByText("Stop sharing").click();
  await expect(guest.locator(".screen")).toHaveCount(0);

  // The small window survives changes to the call.
  const open = () => guest.evaluate(() => !!document.pictureInPictureElement);
  await guest.getByText("More", { exact: true }).click();
  await guest.getByText("Small window").click();
  await expect.poll(open).toBe(true);
  await camera(page, "Front", true).click();
  await expect(guest.locator("video")).toHaveCount(1);
  expect(await open()).toBe(true);
  await guest.getByText("More", { exact: true }).click();
  await guest.getByText("Close small window").click();
  await expect.poll(open).toBe(false);
  await endForEveryone(page);
  await guest.close();
});

test("the buttons step aside for the video, and a waking tap presses nothing", async ({
  page,
  browser,
}) => {
  await prepare(page, "Host", "/call#create", true);
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  const guest = await context.newPage();
  await prepare(
    guest,
    "Guest",
    await page.getByLabel("Call link").inputValue(),
    true,
  );
  await page.getByText("Let in").click();
  await expect(guest.getByText("Connected", { exact: true })).toBeVisible();
  const video = (await guest.locator(".feeds .tile").boundingBox())!;
  expect(video).toMatchObject({ x: 0, y: 0, width: 390, height: 844 });
  const idle = guest.locator(".call.idle");
  await expect(idle).toHaveCount(1);
  // The first tap lands on a hidden button and only shows it.
  const mute = guest.getByRole("button", { name: "Mute", exact: true });
  const { x, y } = (await mute.boundingBox())!;
  await guest.touchscreen.tap(x + 20, y + 20);
  await expect(idle).toHaveCount(0);
  await expect(mute).toBeVisible();
  await guest.touchscreen.tap(x + 20, y + 20);
  await expect(guest.getByText("Unmute")).toBeVisible();
  // Tapping the video hides them again. An open menu keeps them.
  await guest.touchscreen.tap(100, 300);
  await expect(idle).toHaveCount(1);
  await guest.touchscreen.tap(100, 300);
  await guest.getByText("More", { exact: true }).tap();
  await guest.waitForTimeout(6000);
  await expect(idle).toHaveCount(0);
  await context.close();
});

test("shows one panel at a time, and every button on a very small phone", async ({
  browser,
}) => {
  const page = await browser.newPage({ viewport: { width: 280, height: 560 } });
  await prepare(page, "Host", "/call#create", true);
  const invite = page.getByRole("heading", { name: "Invite people" });
  await expect(invite).toBeVisible();
  const bar = page.locator(".call > .controls .btn:visible");
  await expect(bar).toHaveCount(5);
  let edge = 0;
  for (const button of await bar.all()) {
    const box = (await button.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(edge);
    edge = box.x + box.width;
  }
  expect(edge).toBeLessThanOrEqual(280);
  // Only its own button closes the invite box, or opening something else.
  await page.mouse.click(140, 80);
  await page.keyboard.press("Escape");
  await expect(invite).toBeVisible();
  for (const [button, panel] of [
    ["Chat", "Chat"],
    ["People", "People in this call"],
    ["More", "More options"],
  ]) {
    await page.getByRole("button", { name: button, exact: true }).click();
    await expect(page.getByLabel(panel, { exact: true }).last()).toBeVisible();
    await expect(invite).toHaveCount(0);
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Invite people" }).click();
    await expect(page.locator(".sheet")).toHaveCount(0);
    await expect(invite).toBeVisible();
  }
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await expect(invite).toHaveCount(0);
  await leave(page);
  await page.close();
});

test("the Back button keeps the call, and a message shows who wrote it", async ({
  page,
  browser,
}) => {
  await page.goto("/");
  await prepare(page, "Host", "/call#create", true);
  const guest = await browser.newPage();
  await guest.goto("/");
  await prepare(
    guest,
    "Guest",
    await page.getByLabel("Call link").inputValue(),
    true,
  );
  await page.getByText("Let in").click();
  for (const tab of [page, guest])
    await expect(tab.getByText("Connected", { exact: true })).toBeVisible();

  // Back first closes what is open, and then only says how to leave.
  await guest.getByRole("button", { name: "Chat" }).click();
  await guest.evaluate(() => history.back());
  await expect(guest.locator(".sheet")).toHaveCount(0);
  await expect(guest.getByText(/still in the call/)).toHaveCount(0);
  for (let i = 0; i < 2; i++) {
    await guest.evaluate(() => history.back());
    await expect(guest.getByText(/still in the call/)).toBeVisible();
    await expect(guest.getByText("Connected", { exact: true })).toBeVisible();
  }

  const long = "Are we still meeting at six? ".repeat(8).trim();
  await guest.getByRole("button", { name: "Chat" }).click();
  await guest.getByLabel("Message", { exact: true }).fill(long);
  await guest.getByLabel("Message", { exact: true }).press("Enter");
  const toast = page.locator(".incoming");
  await expect(toast).toHaveText("GGuest" + long);
  // The name and one line of the message, however long it is.
  expect((await toast.boundingBox())!.height).toBeLessThan(70);
  await toast.click();
  await expect(page.locator(".messages p")).toHaveCount(1);
  await expect(toast).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Chat" })).toHaveText("");
  await page.keyboard.press("Escape");

  await endForEveryone(page);
  await expect(guest.getByText("Call ended")).toBeVisible();
  // Once the call is over, Back works as usual.
  await guest.evaluate(() => history.back());
  await expect(guest).toHaveURL("/");
  await guest.close();
});

for (const busy of [false, true])
  test(`flipping never shows an empty window, ${busy ? "one camera at a time" : "with both open"}`, async ({
    page,
    browser,
  }) => {
    await page.addInitScript((busy) => {
      // A phone takes time to open a camera, and many open only one.
      const wait = () => {
        const { mediaDevices } = navigator;
        const open = mediaDevices.getUserMedia.bind(mediaDevices);
        mediaDevices.getUserMedia = async (c) => {
          const video = c?.video && !c.audio;
          if (video) await new Promise((done) => setTimeout(done, 700));
          const { tracks } = window as unknown as {
            tracks: MediaStreamTrack[];
          };
          if (
            busy &&
            video &&
            tracks.some((t) => t.kind === "video" && t.readyState === "live")
          )
            throw new DOMException("Busy", "NotReadableError");
          return open(c);
        };
      };
      setTimeout(wait);
    }, busy);
    await prepare(page, "Host", "/call#create", true);
    const guest = await browser.newPage();
    await prepare(
      guest,
      "Guest",
      await page.getByLabel("Call link").inputValue(),
      true,
    );
    await page.getByText("Let in").click();
    for (const tab of [page, guest]) {
      await expect(tab.getByText("Connected", { exact: true })).toBeVisible();
      await expect(tab.locator(".stage video")).toHaveCount(2);
    }
    await page.waitForTimeout(1500);
    // Look at every frame of the host's picture, on both sides of the call.
    const watch = (selector: string) => {
      const seen: string[] = [];
      Object.assign(window, { seen });
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 1;
      const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
      const look = () => {
        const tile = document.querySelector(selector);
        const cover = tile?.querySelector("canvas");
        const video = tile?.querySelector("video");
        const source = cover && !cover.hidden ? cover : video;
        let color = "empty";
        if (source && (source === cover || video!.readyState > 1)) {
          ctx.drawImage(source, 0, 0, 1, 1);
          const [r, , b] = ctx.getImageData(0, 0, 1, 1).data;
          color = r > 150 ? "front" : b > 80 ? "rear" : "black";
        }
        if (seen.at(-1) !== color) seen.push(color);
        requestAnimationFrame(look);
      };
      look();
    };
    await page.evaluate(watch, ".self .tile");
    await guest.evaluate(watch, ".feeds .tile");
    const seen = (tab: Page) =>
      tab.evaluate(() => (window as unknown as { seen: string[] }).seen);
    await page.getByRole("button", { name: "Flip" }).click();
    for (const tab of [page, guest])
      await expect.poll(() => seen(tab)).toEqual(["front", "rear"]);
    await page.getByRole("button", { name: "Flip" }).click();
    for (const tab of [page, guest])
      await expect.poll(() => seen(tab)).toEqual(["front", "rear", "front"]);
    await endForEveryone(page);
    await guest.close();
  });

test("connects through the relay alone", async ({ page, browser }) => {
  let offered = false;
  page.on("websocket", (s) =>
    s.on("framereceived", ({ payload }) => {
      offered ||= /"turns?:/.test(String(payload));
    }),
  );
  const guest = await browser.newPage();
  for (const tab of [page, guest])
    await tab.addInitScript(() => {
      const Original = RTCPeerConnection;
      window.RTCPeerConnection = class extends Original {
        constructor(config?: RTCConfiguration) {
          super({ ...config, iceTransportPolicy: "relay" });
        }
      };
    });
  await prepare(page, "Host", "/call#create", true);
  const link = await page.getByLabel("Call link").inputValue();
  await prepare(guest, "Guest", link, true);
  await page.getByText("Let in").click();
  await expect(guest.getByLabel("People", { exact: true })).toBeVisible();
  test.skip(!offered, "The server has no relay key");
  for (const tab of [page, guest]) {
    await expect(tab.getByText("Connected", { exact: true })).toBeVisible();
    await expect
      .poll(() =>
        tab
          .locator(".feeds video")
          .evaluate((v) => (v as HTMLVideoElement).currentTime),
      )
      .toBeGreaterThan(0);
  }
  await guest.close();
});

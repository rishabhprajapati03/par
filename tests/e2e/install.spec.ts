import { chromium, expect, test } from "@playwright/test";
import { simulate } from "./media";

const iphone =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1";

test("the browser accepts the app's details and icons", async ({
  page,
  request,
}) => {
  await page.goto("/");
  const client = await page.context().newCDPSession(page);
  const { data, errors } = await client.send("Page.getAppManifest");
  expect(errors).toEqual([]);
  const manifest = JSON.parse(data!);
  expect(manifest).toMatchObject({ name: "Gossip", display: "standalone" });
  for (const { src, sizes } of manifest.icons) {
    const png = await (await request.get(src)).body();
    // A PNG keeps its width and height here.
    expect(`${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`).toBe(sizes);
  }
  // Tests run in a private window, where nothing can be installed.
  await expect
    .poll(async () =>
      (
        await client.send("Page.getInstallabilityErrors")
      ).installabilityErrors.map((e) => e.errorId),
    )
    .toEqual(["in-incognito"]);
  await expect(
    page.locator('meta[name="apple-mobile-web-app-title"]'),
  ).toHaveAttribute("content", "Gossip");
});

test("offers to install once, even when the offer came on another page", async ({
  page,
}) => {
  const install = page.getByRole("button", { name: "Install app" });
  const offer = () =>
    page.evaluate(() => {
      const event = new Event("beforeinstallprompt", { cancelable: true });
      Object.assign(event, {
        prompt: async () => {
          const shown = Number(Reflect.get(window, "shown") ?? 0);
          Reflect.set(window, "shown", shown + 1);
        },
      });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    });
  await page.goto("/test");
  // The browser's own banner never covers a page.
  await expect.poll(offer).toBe(true);
  await page.getByRole("link", { name: "Gossip" }).click();
  await install.click();
  expect(await page.evaluate(() => Reflect.get(window, "shown"))).toBe(1);
  await expect(install).toHaveCount(0);
  // Installing from the browser's menu hides the button too.
  await offer();
  await expect(install).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new Event("appinstalled")));
  await expect(install).toHaveCount(0);
});

test("shows the steps on an iPhone", async ({ browser }) => {
  const page = await browser.newPage({
    userAgent: iphone,
    viewport: { width: 320, height: 568 },
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Install app" }).click();
  await expect(page.getByText("Add to Home Screen")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    320,
  );
  await page.getByText("Done", { exact: true }).click();
  await expect(page.getByText("Add to Home Screen")).toBeHidden();
  await page.close();
});

test("a call, a refresh and a link work without the browser's bars", async ({
  browser,
  baseURL,
  launchOptions,
}, info) => {
  const app = await chromium.launchPersistentContext(
    info.outputPath("profile"),
    {
      ...launchOptions,
      baseURL,
      args: [...launchOptions.args!, "--app=" + baseURL],
    },
  );
  const page = app.pages()[0];
  await simulate(page);
  await page.goto("/");
  expect(
    await page.evaluate(() => matchMedia("(display-mode: standalone)").matches),
  ).toBe(true);
  // Even if the browser offers it again, there is nothing left to install.
  await page.evaluate(() =>
    window.dispatchEvent(new Event("beforeinstallprompt")),
  );
  await expect(page.getByText("Install app")).toHaveCount(0);

  const host = await browser.newPage();
  await simulate(host);
  await host.goto("/call#create");
  await host.getByPlaceholder("Your name").fill("Host");
  await host.getByText("Start call").click();
  const link = await host.getByLabel("Call link").inputValue();

  // An iPhone opens links in the browser, so people paste them here.
  await page.getByLabel("Call code or link").fill(link);
  await page.getByText("Join", { exact: true }).click();
  await page.getByPlaceholder("Your name").fill("Guest");
  await page.getByText("Ask to join").click();
  await host.getByText("Let in").click();
  await expect(page.getByText("Connected", { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByText("Connected", { exact: true })).toBeVisible();

  // An Android phone opens links in the app, where a call may be going on.
  await page.evaluate((link) => void (location.href = link), link);
  await expect.poll(() => new URL(page.url()).hash).toBe("");
  await expect(page.getByText("Connected", { exact: true })).toBeVisible();

  await page.getByRole("button", { name: "End call" }).click();
  await page.getByText("Leave", { exact: true }).click();
  // There is no address bar, so the page itself must lead home.
  await page.getByText("Back to home").click();
  await expect(page.getByText("Start call")).toBeVisible();
  await app.close();
  await host.close();
});

import { expect, test } from "@playwright/test";
import { simulate } from "./media";

test("remembers the name and microphone, and forgets them on request", async ({
  page,
}) => {
  await simulate(page);
  await page.addInitScript(() => {
    const mics = ["Laptop", "Headset"].map((label) => ({
      kind: "audioinput",
      deviceId: label.toLowerCase(),
      groupId: label,
      label,
    })) as MediaDeviceInfo[];
    const { mediaDevices } = navigator;
    const cameras = mediaDevices.enumerateDevices;
    mediaDevices.enumerateDevices = async () => [
      ...(await cameras.call(mediaDevices)),
      ...mics,
    ];
  });
  await page.goto("/call#create");
  const name = page.getByPlaceholder("Your name");
  await expect(name).toHaveValue("");
  // The simulated microphone beeps.
  await expect(page.getByText("Your microphone works.")).toBeVisible();
  // There is one speaker, so there is nothing to choose.
  await expect(page.getByLabel("Speaker")).toHaveCount(0);
  await page.getByLabel("Microphone").selectOption("Headset");
  await name.fill("Maya");
  await page.getByText("Start call").click();
  await expect(page.getByText("Waiting for others")).toBeVisible();
  await page.getByText("More", { exact: true }).click();
  await expect(page.getByLabel("Microphone")).toHaveValue("headset");
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "End call" }).click();
  await page.getByText("Leave", { exact: true }).click();

  // The next call needs one tap.
  await page.goto("/call#create");
  await expect(name).toHaveValue("Maya");
  await expect(page.getByLabel("Microphone")).toHaveValue("headset");
  await page.getByText("Forget them").click();
  await expect(name).toHaveValue("");
  await expect(page.getByText("Forget them")).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.length)).toBe(0);
});

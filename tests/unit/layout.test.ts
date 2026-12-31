import { expect, it } from "vitest";
import { grid, shape, spotlight } from "../../lib/layout";
import type { Area, Box } from "../../lib/layout";

const phone = { width: 378, height: 674 };
const laptop = { width: 1268, height: 630 };
const areas: Area[] = [
  phone,
  laptop,
  { width: 348, height: 470 },
  { width: 844, height: 390 },
  { width: 1428, height: 730 },
  { width: 756, height: 850 },
];
// How many windows are in each row.
const rows = (boxes: Box[]) => {
  const tops = new Map<number, number>();
  for (const { top } of boxes) tops.set(top, (tops.get(top) ?? 0) + 1);
  return [...tops.values()];
};
function tidy(boxes: Box[], { width, height }: Area) {
  for (const [i, a] of boxes.entries()) {
    expect(a.width).toBeGreaterThan(30);
    expect(a.height).toBeGreaterThan(25);
    expect(a.left).toBeGreaterThanOrEqual(0);
    expect(a.top).toBeGreaterThanOrEqual(0);
    expect(a.left + a.width).toBeLessThanOrEqual(width + 0.01);
    expect(a.top + a.height).toBeLessThanOrEqual(height + 0.01);
    for (const b of boxes.slice(i + 1))
      expect(
        a.left + a.width <= b.left ||
          b.left + b.width <= a.left ||
          a.top + a.height <= b.top ||
          b.top + b.height <= a.top,
      ).toBe(true);
  }
}

it("fills the call area without overlaps for every number of windows", () => {
  for (const area of areas)
    for (let count = 1; count <= 20; count++) {
      const boxes = grid(count, area);
      expect(boxes).toHaveLength(count);
      tidy(boxes, area);
      const used = boxes.reduce((sum, b) => sum + b.width * b.height, 0);
      expect(used / (area.width * area.height)).toBeGreaterThan(0.85);
      for (const ratio of [undefined, 16 / 9, 4 / 3, 9 / 16]) {
        const spot = spotlight(count, area, ratio);
        expect(spot).toHaveLength(count);
        tidy(spot, area);
      }
    }
});
it("arranges small groups the way people expect", () => {
  expect([2, 3, 4, 5, 6].map((n) => rows(grid(n, phone)))).toEqual([
    [1, 1],
    [1, 2],
    [2, 2],
    [1, 2, 2],
    [2, 2, 2],
  ]);
  expect([2, 3, 4, 6].map((n) => rows(grid(n, laptop)))).toEqual([
    [2],
    [3],
    [2, 2],
    [3, 3],
  ]);
});
it("gives a shared screen the full width of a phone and its own height", () => {
  const [screen] = spotlight(3, phone, 16 / 9);
  expect(screen.width).toBe(phone.width);
  expect(screen.height).toBeCloseTo((phone.width * 9) / 16);
  // On a laptop it is the largest window, with everyone else beside it.
  expect(spotlight(3, laptop, 16 / 9)[0].width).toBeGreaterThan(1000);
});
it("fills a window unless that would hide too much of the picture", () => {
  expect(shape(9 / 16, 0.5)).toBeUndefined();
  expect(shape(0, 1)).toBeUndefined();
  // A laptop camera on an upright phone, and the other way round.
  expect(shape(16 / 9, 390 / 844)).toBeCloseTo(0.747, 2);
  expect(shape(9 / 16, 1.6)).toBeCloseTo(0.9375);
});

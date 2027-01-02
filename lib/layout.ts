// Works out where every window goes, so that no space is left empty.
export type Area = { width: number; height: number };
export type Box = Area & { left: number; top: number };
export const gap = 4;
const place = (area: Area, left = 0, top = 0): Box => ({ ...area, left, top });

function rows(count: number, { width, height }: Area, n: number): Box[] {
  const tall = (height - gap * (n - 1)) / n;
  return Array.from({ length: n }, (_, row) => {
    const across = Math.floor((count + row) / n);
    const wide = (width - gap * (across - 1)) / across;
    return Array.from({ length: across }, (_, i) =>
      place(
        { width: wide, height: tall },
        i * (wide + gap),
        row * (tall + gap),
      ),
    );
  }).flat();
}

// Picks the number of rows that gives everyone a natural shape. Even rows are
// better, but when people do not divide evenly the first rows hold fewer, so
// three people on a phone are one above two.
export function grid(count: number, area: Area): Box[] {
  const ideal = area.width > area.height ? 1.3 : 0.9;
  let best: Box[] = [],
    lowest = Infinity;
  for (let n = 1; n <= count; n++) {
    const boxes = rows(count, area, n);
    const off = boxes.map((b) =>
      Math.abs(Math.log(b.width / b.height / ideal)),
    );
    const cost = off.reduce((a, b) => a + b) / count + (count % n ? 0.18 : 0);
    if (cost < lowest) [best, lowest] = [boxes, cost];
  }
  return best;
}

// One large window with everyone else beside it, or below it on a phone. A
// shared screen gets exactly the room its shape needs.
export function spotlight(count: number, area: Area, ratio?: number): Box[] {
  if (count < 2) return grid(count, area);
  const { width, height } = area;
  if (width > height) {
    const spare = ratio ? width - height * ratio - gap : 0;
    const side = Math.max(
      Math.min(width * 0.18, 220),
      Math.min(spare, width / 3),
    );
    const main = width - side - gap;
    return [
      place({ width: main, height }),
      ...grid(count - 1, { width: side, height }).map((b) => ({
        ...b,
        left: b.left + main + gap,
      })),
    ];
  }
  const main = Math.min(ratio ? width / ratio : Infinity, height * 0.72);
  return [
    place({ width, height: main }),
    ...grid(count - 1, { width, height: height - main - gap }).map((b) => ({
      ...b,
      top: b.top + main + gap,
    })),
  ];
}

// Fill the window, but never hide so much of the picture that a face is cut
// off. The result is the shape to draw, or nothing to fill the window.
export function shape(video: number, box: number) {
  if (!video || !box) return;
  const most = video > box ? 0.42 : 0.6;
  if (Math.min(video, box) / Math.max(video, box) >= most) return;
  return video > box ? video * most : video / most;
}

// The size of video worth receiving for a window, measured on its shorter side.
// A few steps are enough, and keep small layout changes from causing messages.
export function worth(box: Area, ratio: number, density = 1) {
  const height = Math.max(box.width / ratio, box.height);
  const needed = Math.min(ratio, 1) * height * Math.min(density, 1.5);
  return [180, 270, 360, 540, 720].find((size) => size >= needed) ?? 1080;
}

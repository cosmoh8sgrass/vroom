import { expect, it } from "vitest";
import { Sharpness } from "./sharpness";

/** Ten seconds on a 3x phone. pace: seconds a frame takes at a given canvas ratio. */
function run(pace: (ratio: number) => number): number {
  const sharpness = new Sharpness();
  let ratio = Math.min(3, sharpness.ceiling);
  for (let time = 0; time < 10; ) {
    const dt = pace(ratio);
    time += dt;
    if (sharpness.frame(dt, ratio)) ratio = Math.min(3, sharpness.ceiling);
  }
  return ratio;
}

it("gives up pixels only when that makes the frames come faster", () => {
  // Low Power Mode or a 30 Hz screen: 30 a second whatever is drawn.
  expect(run(() => 1 / 30)).toBe(2);
  // Too much to draw at 2x, fine below it.
  expect(run((ratio) => (ratio > 1.5 ? 1 / 30 : 1 / 60))).toBeLessThan(2);
});

it("keeps its pixels after a tab switch hands it one very long frame", () => {
  const sharpness = new Sharpness();
  let ratio = 2;
  // Five smooth seconds, the second away in another tab, then a few slow frames while the page catches up.
  const frames = [...Array<number>(300).fill(1 / 60), 1, 0.2, ...Array<number>(8).fill(0.04), ...Array<number>(900).fill(1 / 60)];
  for (const dt of frames) if (sharpness.frame(dt, ratio)) ratio = sharpness.ceiling;
  expect(ratio).toBe(2);
});

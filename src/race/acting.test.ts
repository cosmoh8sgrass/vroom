import { expect, it } from "vitest";
import { chaseGap } from "./acting";

/** A shark on a 390 px phone: 80 local units tall and 100 across, in a lane drawn at 0.9 pixels a unit. */
const HEIGHT = 80;
const HALF = 50;
const SCALE = 0.9;
/** Every frame of a three-second chase once the chaser has run in. */
const FRAMES = Array.from({ length: 156 }, (_, i) => 0.4 + i / 60);

it("keeps a chaser on the screen when its runner is near the left edge, and as far back as ever when there is room", () => {
  // A runner at the back of the field on a phone is about 110 to 130 px from the left edge.
  for (const x of [110, 130]) {
    for (const t of FRAMES) {
      const left = x - (chaseGap(t, HEIGHT, HALF, x, SCALE) + HALF) * SCALE;
      expect(left).toBeGreaterThanOrEqual(0);
    }
  }
  // Right at the edge it still stays behind, no more than a lunge past the middle of the runner it chases.
  for (const t of FRAMES) expect(chaseGap(t, HEIGHT, HALF, 20, SCALE)).toBeGreaterThanOrEqual(HALF - 14);
  // With room to spare, as on a laptop, it keeps the distance it always had.
  for (const t of FRAMES) expect(chaseGap(t, HEIGHT, HALF, 700, SCALE)).toBeCloseTo(100 + HEIGHT * 0.35 - Math.sin(t * 5) * 14);
});

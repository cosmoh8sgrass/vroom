import { describe, expect, it } from "vitest";
import { Camera } from "./camera";
import type { View } from "./scenery";

/** Track units a second at full speed. */
const RUN = 1000 / 38;
const FRAME = 1 / 60;
const ORDER = [0, 1, 2, 3, 4, 5];
const phone = (): View => ({ w: 390, h: 844, cam: 0, ppu: 8, top: 304, bottom: 561, slant: 0.5, t: 0 });

/** Five runners together at the front; Kevin keeps pace some way back until he falls asleep at 3 s. */
const kevin = (t: number, back = 150) => 600 - back + RUN * Math.min(t, 3);
const field = (t: number, back = 150) => [600, 597, 594, 591, 588].map((x) => x + RUN * t).concat(kevin(t, back));

describe("camera", () => {
  it("keeps a runner somebody just named on screen, however far back they are", () => {
    const v = phone();
    const camera = new Camera(v);
    camera.reset();
    let t = 0;
    for (; t < 3; t += FRAME) camera.follow(field(t), ORDER, [false, false, false, false, false, false], true, FRAME);
    expect(camera.screen(kevin(t))).toBeLessThan(0);

    camera.name(5);
    const seen: number[] = [];
    for (const end = t + 2.5; t < end; t += FRAME) {
      camera.follow(field(t), ORDER, [false, false, false, false, false, true], true, FRAME);
      seen.push(camera.screen(kevin(t)));
    }
    // A moment to get there, then he stays in view until the joke is over.
    const after = seen.slice(Math.round(0.8 / FRAME));
    expect(Math.min(...after)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...after)).toBeLessThanOrEqual(v.w);
  });

  it("brings a runner somebody just named clear of the edge quickly, even when they are only a little way back", () => {
    const v = phone();
    const camera = new Camera(v);
    camera.reset();
    let t = 0;
    for (; t < 3; t += FRAME) camera.follow(field(t, 90), ORDER, [false, false, false, false, false, false], true, FRAME);

    camera.name(5);
    const seen: number[] = [];
    for (const end = t + 2.5; t < end; t += FRAME) {
      camera.follow(field(t, 90), ORDER, [false, false, false, false, false, true], true, FRAME);
      seen.push(camera.screen(kevin(t, 90)));
    }
    // Half a phone runner is about 30 px: any closer to the edge and the joke is cut in half.
    const after = seen.slice(Math.round(0.6 / FRAME));
    expect(Math.min(...after)).toBeGreaterThanOrEqual(30);
    expect(Math.max(...after)).toBeLessThanOrEqual(v.w - 30);
  });

  it("doesn't widen for a runner somebody named who is already in view", () => {
    const v = phone();
    const camera = new Camera(v);
    camera.reset();
    // Everyone running together, Kevin a few steps behind and well clear of the edge.
    const pack = (t: number) => [600, 597, 594, 591, 588, 585].map((x) => x + RUN * t);
    let t = 0;
    for (; t < 3; t += FRAME) camera.follow(pack(t), ORDER, [false, false, false, false, false, false], true, FRAME);
    const before = camera.units;
    expect(camera.screen(pack(t)[5])).toBeGreaterThan(v.w * 0.2);

    camera.name(5);
    const units: number[] = [];
    for (const end = t + 2.5; t < end; t += FRAME) {
      camera.follow(pack(t), ORDER, [false, false, false, false, false, true], true, FRAME);
      units.push(camera.units);
      expect(camera.screen(pack(t)[5])).toBeGreaterThanOrEqual(30);
    }
    expect(Math.max(...units)).toBeLessThan(before * 1.02);
  });

  it("starts each race sane, even after a frame with no positions", () => {
    const v = phone();
    const camera = new Camera(v);
    const none = [false, false, false, false, false, false];
    camera.follow(field(0).map(() => NaN), ORDER, none, true, FRAME);
    camera.reset();
    for (let i = 0; i < 30; i++) camera.follow([0, 0, 0, 0, 0, 0], ORDER, none, false, FRAME);
    expect(Number.isFinite(v.ppu)).toBe(true);
    expect(Number.isFinite(v.cam)).toBe(true);
  });
});

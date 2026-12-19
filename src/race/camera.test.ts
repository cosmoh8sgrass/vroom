import { describe, expect, it } from "vitest";
import { Camera, CAPTION_S } from "./camera";
import type { View } from "./scenery";

/** Track units a second at full speed. */
const RUN = 1000 / 38;
const FRAME = 1 / 60;
const ORDER = [0, 1, 2, 3, 4, 5];
const NONE = [false, false, false, false, false, false];
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
const phone = (): View => ({ w: 390, h: 844, cam: 0, ppu: 8, top: 304, bottom: 561, slant: 0.5, t: 0 });
const desk = (): View => ({ w: 1440, h: 900, cam: 0, ppu: 8, top: 369, bottom: 806, slant: 0.72, t: 0 });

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

  it("keeps a runner named in view on screen when they run the wrong way, for as long as the words are up", () => {
    const v = desk();
    const camera = new Camera(v);
    camera.reset();
    // Crab a little way behind the pack, in view, until "Crab runs the wrong way" at 3 s: two seconds backwards.
    const crab = (t: number) => 570 + RUN * Math.min(t, 3) - RUN * 0.75 * clamp(t - 3, 0, 2) + RUN * Math.max(0, t - 5);
    const at = (t: number) => [600, 597, 594, 591, crab(t), 588].map((x, id) => (id === 4 ? x : x + RUN * t));
    let t = 0;
    for (; t < 3; t += FRAME) camera.follow(at(t), ORDER, NONE, true, FRAME);
    expect(camera.screen(crab(t))).toBeGreaterThan(v.w * 0.2);

    camera.name(4);
    const units: number[] = [];
    for (const end = t + CAPTION_S; t < end; t += FRAME) {
      camera.follow(at(t), ORDER, [false, false, false, false, t < 5, false], true, FRAME);
      units.push(camera.units);
      expect(camera.screen(crab(t))).toBeGreaterThanOrEqual(60);
      expect(camera.screen(crab(t))).toBeLessThanOrEqual(v.w - 60);
    }
    // The shot widens once for the call, and stays wide until the words are gone.
    const widest = units.indexOf(Math.max(...units));
    expect(Math.min(...units.slice(widest))).toBeGreaterThan(units[widest] * 0.98);
  });

  it("brings a runner named off a phone screen well clear of the edge, and keeps them there while the words are up", () => {
    const v = phone();
    const camera = new Camera(v);
    camera.reset();
    // Crab out of the shot behind the pack when "Crab runs the wrong way" comes, at 3 s.
    const crab = (t: number) => 450 + RUN * Math.min(t, 3) - RUN * 0.75 * clamp(t - 3, 0, 2) + RUN * Math.max(0, t - 5);
    const at = (t: number) => [600, 597, 594, 591, crab(t), 588].map((x, id) => (id === 4 ? x : x + RUN * t));
    let t = 0;
    for (; t < 3; t += FRAME) camera.follow(at(t), ORDER, NONE, true, FRAME);
    expect(camera.screen(crab(t))).toBeLessThan(0);

    camera.name(4);
    const named = t;
    for (const end = t + CAPTION_S; t < end; t += FRAME) {
      camera.follow(at(t), ORDER, [false, false, false, false, t < 5, false], true, FRAME);
      if (t - named < 0.8) continue;
      // A fifth of the screen behind them, so the joke is never cut in half.
      expect(camera.screen(crab(t))).toBeGreaterThanOrEqual(v.w * 0.15);
      expect(camera.screen(crab(t))).toBeLessThanOrEqual(v.w - 30);
    }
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

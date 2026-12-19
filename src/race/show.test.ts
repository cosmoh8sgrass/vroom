import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RACERS } from "../../shared/cast";
import { WINNER_LINES } from "../../shared/house";
import { parseCall } from "../../shared/parser";
import { standings, TICKS_PER_SECOND } from "../../shared/sim";
import { sound } from "../audio/sound";
import { act, type Act } from "./acting";
import type { Camera } from "./camera";
import { Show, type RaceView } from "./show";

// The browser, as far as a race needs one: a canvas that draws nothing, and frames that come when the test says.
const nothing: unknown = new Proxy(function () {}, {
  get: (_, key) => (key === "then" ? undefined : key === Symbol.toPrimitive ? () => 0 : key === "data" ? new Uint8ClampedArray(64 * 64 * 4) : key === "width" || key === "height" ? 64 : nothing),
  apply: () => nothing,
  set: () => true,
});
let next: FrameRequestCallback | null = null;
beforeEach(() => {
  vi.stubGlobal("document", { createElement: () => nothing, addEventListener: () => undefined, hidden: false });
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => { next = callback; return 1; });
  vi.stubGlobal("cancelAnimationFrame", () => undefined);
});
afterEach(() => vi.restoreAllMocks());

const race = (calls: RaceView["calls"] = []): RaceView => ({ id: "race", number: 1, seed: 7, startsAt: 0, result: null, recapText: null, recapUrl: null, calls, pictures: [] });

/** A show on a screen of this size, with a race clock the test moves. */
function open(w: number, h: number, Made: typeof Show = Show, from = -3500) {
  let ms = from;
  let at = 0;
  const canvas = { clientWidth: w, clientHeight: h, width: 0, height: 0, getContext: () => nothing } as unknown as HTMLCanvasElement;
  const show = new Made(canvas, () => ms);
  show.load(race());
  return {
    show,
    /** Play frames this far apart until the race clock reaches `until`. */
    play(until: number, every = 1000 / 60) {
      while (ms < until) {
        ms += every;
        at += every;
        next!(at);
      }
    },
    get ms() { return ms; },
    untilPodium() {
      while (show.snapshot.phase !== "podium") this.play(ms + 100);
    },
  };
}

const said = (text: string): RaceView["calls"][number] => ({ id: "said", casterName: "Pat", text, source: "voice", atMs: 2000, events: parseCall(text).events, improvised: false, heardMs: 400 });

/** Sound that has been switched on, minus the speakers. */
function speakers() {
  vi.spyOn(sound, "play").mockImplementation(() => undefined);
  vi.spyOn(sound, "warm").mockImplementation(() => undefined);
  return { unlocked: vi.spyOn(sound, "unlocked", "get").mockReturnValue(true), say: vi.spyOn(sound, "say").mockResolvedValue(true) };
}

describe("show", () => {
  it("keeps the camera up with the race at four frames a second", () => {
    /** Where the leader is on screen, once a second. */
    const leader = (fps: number) => {
      const screen = open(390, 844);
      const camera = (screen.show.stage as unknown as { camera: Camera }).camera;
      return [3, 4, 5, 6, 7, 8, 9, 10].map((second) => {
        screen.play(second * 1000, 1000 / fps);
        const state = screen.show.stage.state;
        return camera.screen(state.racers[standings(state)[0]].x);
      });
    };
    const slow = leader(4);
    leader(60).forEach((x, i) => expect(Math.abs(slow[i] - x)).toBeLessThan(390 * 0.15));
  });

  it("corrects the podium when a late call changes who finished where", () => {
    const screen = open(1440, 900);
    while (screen.show.snapshot.phase !== "podium") screen.play(screen.ms + 100);
    const before = screen.show.snapshot.finishers;
    // Somebody else's call, said just before the third runner crossed, arrives after this screen put up the podium.
    const third = screen.show.stage.state.racers[before[2]];
    const text = `${RACERS[third.id].name} falls asleep`;
    const atMs = Math.round((third.finishedAt! / TICKS_PER_SECOND) * 1000) - 300;
    screen.show.load(race([{ id: "late", casterName: "Pat", text, source: "typed", atMs, events: parseCall(text).events, improvised: false, heardMs: null }]));
    screen.play(screen.ms + 5000);
    const after = screen.show.stage.state.finishers.slice(0, 3);
    expect(after).not.toEqual(before);
    expect(screen.show.snapshot.finishers).toEqual(after);
  });

  it("keeps the track on screen when a phone is turned while the desk is hidden", () => {
    const screen = open(390, 844);
    screen.show.stage.setDesk(288);
    screen.show.stage.resize(844, 390);
    const view = (screen.show.stage as unknown as { view: { top: number; bottom: number; h: number } }).view;
    expect(view.top).toBeGreaterThan(0);
    expect(view.bottom - view.top).toBeGreaterThanOrEqual(6 * 22);
    expect(view.bottom).toBeLessThanOrEqual(view.h);
  });

  it("stacks the faces of runners off the same edge in next-door lanes so none covers another", () => {
    // Held sideways the lanes are 22 px apart, and the faces 42 across.
    const screen = open(568, 320);
    screen.play(6000);
    const stage = screen.show.stage as unknown as { shown: number[]; view: { cam: number; ppu: number }; tags: (acts: Act[]) => { off: boolean; x: number; face: number }[] };
    const state = screen.show.stage.state;
    const left = stage.view.cam / stage.view.ppu;
    // Grandma, Toast and Pigeon well behind the shot, the others in it.
    stage.shown = state.racers.map((r) => (r.id >= 1 && r.id <= 3 ? left - 120 : left + 40));
    const tags = stage.tags(state.racers.map((r) => act(r, state, state.tick, stage.shown[r.id], 0)));
    const faces = tags.filter((t) => t.off).map((t) => t.face).sort((a, b) => a - b);
    expect(faces).toHaveLength(3);
    for (let i = 1; i < faces.length; i++) expect(faces[i] - faces[i - 1]).toBeGreaterThanOrEqual(42);
  });

  it("still knows which calls were yours after the page is reloaded", async () => {
    const kept = new Map<string, string>();
    vi.stubGlobal("localStorage", { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) });
    const text = "Toast falls asleep";
    const local = open(1440, 900).show.addLocal({ text, source: "typed", atMs: 0, events: parseCall(text).events, improvised: false, heardMs: null });
    open(1440, 900).show.settle(local, "call-after-reload");
    vi.resetModules();
    const { Show: Reloaded } = await import("./show");
    const canvas = { clientWidth: 1440, clientHeight: 900, width: 0, height: 0, getContext: () => nothing } as unknown as HTMLCanvasElement;
    expect(new Reloaded(canvas, () => 0).isMine("call-after-reload")).toBe(true);
  });

  it("still knows which calls were yours after a visit to the museum", () => {
    const before = open(1440, 900).show;
    const text = "Kevin takes the lead";
    const local = before.addLocal({ text, source: "typed", atMs: 0, events: parseCall(text).events, improvised: false, heardMs: null });
    before.settle(local, "call-1");
    before.destroy();
    expect(open(1440, 900).show.isMine("call-1")).toBe(true);
  });

  it("reads the recap out on the podium even while the mic is on", () => {
    const { say } = speakers();
    const screen = open(1440, 900);
    const called = race([said("Toast falls asleep")]);
    screen.show.load(called);
    screen.show.setMicLive(true);
    screen.untilPodium();
    screen.show.load({ ...called, recapText: "Toast slept through it.", recapUrl: "recap.mp3" });
    screen.play(screen.ms + 500);
    expect(say).toHaveBeenCalledWith("recap.mp3");
  });

  it("still knows the recap for its own voice after the next race has loaded, and cuts it off", async () => {
    const { say } = speakers();
    const hush = vi.spyOn(sound, "hush").mockImplementation(() => undefined);
    const screen = open(1440, 900);
    const called = race([said("Toast falls asleep")]);
    screen.show.load(called);
    screen.show.setMicLive(true);
    screen.untilPodium();
    const recapText = "Moose was flattened by a piano and Toast caught fire.";
    screen.show.load({ ...called, recapText, recapUrl: "recap.mp3" });
    screen.play(screen.ms + 500);
    await Promise.resolve();
    expect(say).toHaveBeenCalledWith("recap.mp3");
    hush.mockClear();
    screen.show.load({ ...race(), id: "next", number: 2 });
    expect(hush).toHaveBeenCalled();
    expect(screen.show.isEcho("and Toast caught fire")).toBe(true);
  });

  it("doesn't take a prediction for the next race as an echo of lines it never read out", () => {
    speakers();
    vi.spyOn(sound, "hush").mockImplementation(() => undefined);
    const screen = open(1440, 900);
    screen.show.setLines(WINNER_LINES.map((l) => ({ key: l.key, url: `${l.key}.mp3` })));
    const called = race([said("Toast falls asleep")]);
    screen.show.load(called);
    screen.show.setMicLive(true);
    screen.untilPodium();
    screen.show.load({ ...called, recapText: "Moose was flattened by a piano and Toast caught fire.", recapUrl: "recap.mp3" });
    screen.play(screen.ms + 500);
    screen.show.load({ ...race(), id: "next", number: 2 });
    for (const line of ["Crab wins it!", "Come on, Toast wins it!", "Pigeon wins it, come on Pigeon!", "Kevin wins this!"]) expect(screen.show.isEcho(line), line).toBe(false);
  });

  it("knows the winner's line it read out after the next race has loaded", async () => {
    const { say } = speakers();
    vi.spyOn(sound, "hush").mockImplementation(() => undefined);
    const screen = open(1440, 900);
    screen.show.setLines(WINNER_LINES.map((l) => ({ key: l.key, url: `${l.key}.mp3` })));
    screen.show.load(race());
    screen.show.setMicLive(true);
    screen.untilPodium();
    screen.play(screen.ms + 500);
    await Promise.resolve();
    const winner = screen.show.snapshot.finishers[0];
    expect(say).toHaveBeenCalledWith(`win-${winner}.mp3`);
    screen.show.load({ ...race(), id: "next", number: 2 });
    expect(screen.show.isEcho(WINNER_LINES[winner].text)).toBe(true);
    expect(screen.show.isEcho(WINNER_LINES[(winner + 1) % WINNER_LINES.length].text.split("!")[0] + "!")).toBe(false);
  });

  it("doesn't count a winner's line that never played, with the sound off", async () => {
    const { say } = speakers();
    say.mockResolvedValue(false);
    vi.spyOn(sound, "hush").mockImplementation(() => undefined);
    const screen = open(1440, 900);
    screen.show.setLines(WINNER_LINES.map((l) => ({ key: l.key, url: `${l.key}.mp3` })));
    screen.show.load(race());
    screen.show.setMicLive(true);
    screen.untilPodium();
    screen.play(screen.ms + 500);
    await Promise.resolve();
    const winner = screen.show.snapshot.finishers[0];
    expect(say).toHaveBeenCalledWith(`win-${winner}.mp3`);
    screen.show.load({ ...race(), id: "next", number: 2 });
    expect(screen.show.isEcho(WINNER_LINES[winner].text.split("!")[0] + "!")).toBe(false);
  });

  it("says who won when a called race's recap is refused or slow, and still plays the recap if it turns up", () => {
    const { say } = speakers();
    const screen = open(1440, 900);
    screen.show.setLines(WINNER_LINES.map((l) => ({ key: l.key, url: `${l.key}.mp3` })));
    const called = race([said("Kevin takes the lead")]);
    screen.show.load(called);
    screen.untilPodium();
    screen.play(screen.ms + 4000);
    expect(say).toHaveBeenCalledWith(`win-${screen.show.snapshot.finishers[0]}.mp3`);
    screen.show.load({ ...called, recapText: "Kevin led.", recapUrl: "recap.mp3" });
    screen.play(screen.ms + 500);
    expect(say).toHaveBeenLastCalledWith("recap.mp3");
  });

  it("says the intro when sound comes on just after the start", () => {
    const { unlocked, say } = speakers();
    unlocked.mockReturnValue(false);
    const screen = open(1440, 900);
    screen.show.setLines([{ key: "intro", url: "intro.mp3" }]);
    screen.play(1500);
    say.mockClear();
    // Their first tap anywhere.
    unlocked.mockReturnValue(true);
    screen.play(1600);
    expect(say).toHaveBeenCalledWith("intro.mp3");
  });

  it("keeps a phone's screen on through the race, and lets it sleep once the podium has sat a while", async () => {
    vi.resetModules();
    const { Show: Fresh } = await import("./show");
    let locks = 0;
    vi.stubGlobal("navigator", { wakeLock: { request: () => { locks++; return Promise.resolve({ addEventListener: () => undefined, release: () => { locks--; return Promise.resolve(); } }); } } });
    const settle = () => new Promise((done) => setTimeout(done, 0));
    // A replay waits here until somebody presses play.
    const screen = open(390, 844, Fresh, -10_000);
    screen.play(-9000);
    await settle();
    expect(locks).toBe(0);
    screen.play(-2000);
    await settle();
    expect(locks).toBe(1);
    screen.untilPodium();
    // The next race is on its way.
    screen.play(screen.ms + 8000, 250);
    await settle();
    expect(locks).toBe(1);
    // Nobody pressed anything, so the track is resting.
    screen.play(screen.ms + 60_000, 250);
    await settle();
    expect(locks).toBe(0);
  });
});

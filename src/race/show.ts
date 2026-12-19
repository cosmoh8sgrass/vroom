import type { GameEvent } from "../../shared/effects";
import { allCalls, HOUSE_LINES, INTRO_LINE, WINNER_LINES, type HouseCall } from "../../shared/house";
import { TICKS_PER_SECOND, type TimedCall } from "../../shared/sim";
import { sfxForEffect, type SfxName } from "../audio/sfx";
import { sound } from "../audio/sound";
import { echoes } from "../lib/echo";
import { recall, remember } from "../lib/storage";
import { CAPTION_S } from "./camera";
import { Stage } from "./stage";
import type { PictureView } from "./stickers";

/** One call as the server sends it, or as this browser guesses it before the server answers. */
export interface CallView {
  id: string;
  casterName: string;
  text: string;
  source: "voice" | "typed" | "tap";
  atMs: number;
  events: GameEvent[];
  improvised: boolean;
  heardMs: number | null;
}

export interface RaceView {
  id: string;
  number: number;
  seed: number;
  startsAt: number;
  result: { finishers: number[]; endMs: number } | null;
  recapText: string | null;
  recapUrl: string | null;
  calls: CallView[];
  pictures: PictureView[];
}

export interface Caption {
  key: string;
  text: string;
  /** Null for the house caster. */
  by: string | null;
  mine: boolean;
  events: GameEvent[];
  improvised: boolean;
  heardMs: number | null;
}

export interface Snapshot {
  phase: "waiting" | "countdown" | "racing" | "podium";
  /** 3, 2, 1, then 0 for GO, then null. */
  count: number | null;
  caption: Caption | null;
  finishers: number[];
  /** Seconds since the podium went up. */
  podiumFor: number;
}

interface Pending extends CallView { serverId: string | null; addedAt: number }

const CAPTION_MS = CAPTION_S * 1000;
const PODIUM_AFTER_MS = 1900;
/** How long the podium waits for a third runner before it goes up without one. */
const PODIUM_LATEST_MS = 5500;
/** How long one of our spoken lines can still come back in through a microphone. */
const ECHO_MS = 8000;
const CLOCK_SLACK_TICKS = TICKS_PER_SECOND / 4;
const house = new Map<string, string>(HOUSE_LINES.map((l) => [l.key, l.text]));
const MINE_KEY = "called-it:mine";
const MINE_KEPT = 200;
/**
 * Calls made in this browser. A trip to the museum and back makes a new show, and a reload a new page, and
 * your winning call is still yours: the app never tells you your caster name, so it would read as a stranger's.
 */
const mine = new Set<string>(((): string[] => {
  try {
    const kept: unknown = JSON.parse(recall(MINE_KEY) ?? "[]");
    return Array.isArray(kept) ? kept.filter((id): id is string => typeof id === "string") : [];
  } catch {
    return [];
  }
})());
function keepMine(id: string): void {
  mine.add(id);
  if (!id.startsWith("local-")) remember(MINE_KEY, JSON.stringify([...mine].filter((m) => !m.startsWith("local-")).slice(-MINE_KEPT)));
}

/** Runs one race on one canvas: live, or again as a replay. */
export class Show {
  readonly stage: Stage;
  snapshot: Snapshot = { phase: "waiting", count: null, caption: null, finishers: [], podiumFor: 0 };
  private listeners = new Set<() => void>();
  private race: RaceView | null = null;
  private pending: Pending[] = [];
  /** Server id of a call to the id it had while it was only a guess here. */
  private guessed = new Map<string, string>();
  private timeline: TimedCall[] = [];
  private lines = new Map<string, string>();
  private frameId = 0;
  private last = 0;
  private lastCount: number | null = null;
  private spoken = new Set<string>();
  private podiumAt: number | null = null;
  private micLive = false;
  private observer: ResizeObserver;

  /** Current race time in milliseconds. Negative before the start. */
  constructor(canvas: HTMLCanvasElement, private readonly now: (race: RaceView) => number) {
    this.stage = new Stage(canvas);
    this.stage.onMoment = (m) => {
      if (m.type === "start") return sound.play("go");
      if (m.type === "finish") {
        const place = this.stage.state.finishers.indexOf(m.who!);
        if (place === 0) { sound.play("finish"); sound.play("cheer"); } else if (place < 3) sound.play("pop");
        return;
      }
      const name = sfxForEffect(m.type);
      // A falling thing is heard when it lands, not when it is called.
      if (name) sound.play(name, m.type === "drop" ? { delay: 0.24 } : {});
    };
    this.stage.onLand = () => sound.play("thud", { volume: 0.5 });
    const size = () => this.stage.resize(canvas.clientWidth, canvas.clientHeight);
    this.observer = new ResizeObserver(size);
    this.observer.observe(canvas);
    size();
    this.frameId = requestAnimationFrame(this.loop);
  }

  destroy(): void {
    cancelAnimationFrame(this.frameId);
    this.observer.disconnect();
    sound.setMusic(false);
    sound.hush();
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
  getSnapshot = (): Snapshot => this.snapshot;
  private update(next: Partial<Snapshot>): void {
    const keys = Object.keys(next) as (keyof Snapshot)[];
    if (keys.every((k) => this.snapshot[k] === next[k])) return;
    this.snapshot = { ...this.snapshot, ...next };
    for (const l of this.listeners) l();
  }

  setLines(lines: { key: string; url: string | null }[]): void {
    this.lines = new Map(lines.flatMap((l) => (l.url ? [[l.key, l.url] as const] : [])));
  }

  setMicLive(live: boolean): void {
    this.micLive = live;
    sound.setMicLive(live);
  }

  get raceMs(): number {
    return this.race ? this.now(this.race) : 0;
  }

  /** The database has something new to say about the race. */
  load(race: RaceView): void {
    const fresh = this.race?.id !== race.id;
    this.race = race;
    if (fresh) {
      this.pending = [];
      this.spoken.clear();
      this.begin();
      for (const call of this.timeline.slice(0, 4)) if (isHouse(call)) this.warm(call.key);
    } else {
      const known = new Set(race.calls.map((c) => c.id));
      this.pending = this.pending.filter((p) => !p.serverId || !known.has(p.serverId));
      this.refresh();
    }
    this.stage.setPictures(race.pictures);
  }

  private begin(): void {
    this.podiumAt = null;
    this.lastCount = null;
    this.timeline = this.merge();
    this.stage.start(this.race!.seed, this.timeline);
    this.update({ phase: "countdown", caption: null, finishers: [], podiumFor: 0, count: null });
  }

  private warm(key: string): void {
    const url = this.lines.get(key);
    if (url) sound.warm(url);
  }

  private merge(): TimedCall[] {
    const called = [...(this.race?.calls ?? []), ...this.pending];
    return allCalls(this.race!.seed, called);
  }

  private refresh(): void {
    this.timeline = this.merge();
    this.stage.setCalls(this.timeline);
  }

  /** Show your own call at once; the server's version replaces it a moment later. */
  addLocal(call: Omit<CallView, "id" | "casterName">): string {
    const id = `local-${crypto.randomUUID()}`;
    this.pending.push({ ...call, id, casterName: "You", serverId: null, addedAt: Date.now() });
    keepMine(id);
    this.stage.ownCall(call.atMs);
    this.refresh();
    return id;
  }

  settle(localId: string, serverId: string | null): void {
    if (serverId) {
      keepMine(serverId);
      this.guessed.set(serverId, localId);
      const local = this.pending.find((p) => p.id === localId);
      if (local) local.serverId = serverId;
      if (this.race?.calls.some((c) => c.id === serverId)) this.pending = this.pending.filter((p) => p.id !== localId);
    } else this.pending = this.pending.filter((p) => p.id !== localId);
    this.refresh();
  }

  /**
   * Did the mic just hear another device on this track read out one of our own
   * lines? This page stays quiet while its mic is on, but a phone next to it doesn't.
   */
  isEcho(text: string): boolean {
    const now = this.raceMs;
    const spoken = this.timeline.flatMap((c) => (isHouse(c) && c.atMs <= now && now - c.atMs < ECHO_MS ? [house.get(c.key)!] : []));
    if (now < ECHO_MS) spoken.push(INTRO_LINE.text);
    if (this.podiumAt !== null) spoken.push(...WINNER_LINES.map((l) => l.text), ...(this.race?.recapText ? [this.race.recapText] : []));
    return echoes(text, spoken);
  }

  isMine(id: string): boolean {
    return mine.has(id);
  }

  private loop = (at: number): void => {
    this.frameId = requestAnimationFrame(this.loop);
    // The real time between frames, or a slow or throttled page has a camera that falls behind the race.
    const dt = Math.min(1, (at - this.last) / 1000 || 0.016);
    this.last = at;
    const race = this.race;
    if (!race) return;
    const ms = this.now(race);
    // The race only runs forward, so a clock that was fast and got corrected would freeze it.
    if (this.stage.state.tick > (Math.max(0, ms) / 1000) * TICKS_PER_SECOND + CLOCK_SLACK_TICKS) {
      this.begin();
      this.stage.setPictures(race.pictures);
    }
    // The race's clock jobs go first, so a drawing error can't stop the podium from moving on.
    this.countdown(ms);
    this.caption(ms);
    this.podium(ms);
    this.stage.frame(ms, dt);
    const tick = this.stage.state.tick / TICKS_PER_SECOND;
    sound.setMusic(ms > -3000 && this.podiumAt === null, Math.min(1, Math.max(0, (tick - 12) / 24)));
  };

  private countdown(ms: number): void {
    const count = ms < -3000 ? null : ms < 0 ? Math.ceil(-ms / 1000) : ms < 900 ? 0 : null;
    if (count !== this.lastCount) {
      if (count !== null && count > 0) sound.play("countdown", { pitch: 1 });
      if (count === 0 && this.lastCount !== null) this.speak("intro");
      this.lastCount = count;
    }
    this.update({ count, ...(this.podiumAt === null ? { phase: ms < 0 ? ("countdown" as const) : ("racing" as const) } : {}) });
  }

  private caption(ms: number): void {
    let current: TimedCall | null = null;
    for (const c of this.timeline) if (c.atMs <= ms && ms - c.atMs < CAPTION_MS && (!current || c.atMs >= current.atMs)) current = c;
    if (!current || this.podiumAt !== null) return this.update({ caption: null });
    if (isHouse(current)) {
      const key = `${this.race!.id}${current.key}`;
      if (this.snapshot.caption?.key === key) return;
      this.update({ caption: { key, text: house.get(current.key)!, by: null, mine: false, events: current.events, improvised: false, heardMs: null } });
      if (ms - current.atMs < 900) this.speak(current.key);
      const next = this.timeline.filter((c) => isHouse(c) && c.atMs > ms).sort((a, b) => a.atMs - b.atMs)[0];
      if (next && isHouse(next)) this.warm(next.key);
      return;
    }
    const call = current as CallView;
    // The local guess and the server's version of one call share a key, so the words don't jump twice.
    const key = this.guessed.get(call.id) ?? call.id;
    if (this.snapshot.caption?.key === key) return;
    sound.hush();
    this.update({
      caption: { key, text: call.text, by: call.casterName, mine: mine.has(call.id), events: call.events, improvised: call.improvised, heardMs: call.heardMs },
    });
  }

  private podium(ms: number): void {
    const state = this.stage.state;
    if (!state.finished) return;
    const first = state.racers[state.finishers[0]].finishedAt!;
    const over = ms - (first / TICKS_PER_SECOND) * 1000;
    if (over < (state.finishers.length < 3 ? PODIUM_LATEST_MS : PODIUM_AFTER_MS)) return;
    const finishers = state.finishers.slice(0, 3);
    if (this.podiumAt === null) {
      this.podiumAt = ms;
      this.stage.showPodium(finishers);
      this.update({ phase: "podium", finishers, caption: null });
      if (this.race!.calls.length === 0) this.speak(`win-${finishers[0]}`);
    } else if (finishers.join() !== this.snapshot.finishers.join()) {
      // A call from another screen can still be on its way when the podium goes up, and change the past.
      this.stage.showPodium(finishers);
      this.update({ finishers });
    }
    if (this.race!.recapUrl && !this.spoken.has("recap") && ms - this.podiumAt < 8000) {
      this.spoken.add("recap");
      if (!this.micLive) void sound.say(this.race!.recapUrl);
    }
    this.update({ podiumFor: Math.floor((ms - this.podiumAt) / 1000) });
  }

  private speak(key: string): void {
    const url = this.lines.get(key);
    if (!url || this.micLive || this.spoken.has(key)) return;
    this.spoken.add(key);
    void sound.say(url);
  }

  sfx(name: SfxName): void {
    sound.play(name);
  }
}

const isHouse = (call: TimedCall): call is HouseCall => "key" in call;

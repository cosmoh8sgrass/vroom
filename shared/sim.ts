import { EVERYONE, LAST, LEADER, RACERS } from "./cast";
import { isWorld, type EffectId, type GameEvent } from "./effects";
import { THINGS, type ThingCategory } from "./things";

// The whole race is worked out from a seed and a list of calls. Every browser
// runs this same code, so only the calls travel over the network, and the
// server can replay a race to find the true winner instead of trusting a client.
//
// Rule: only + - * / and comparisons here. Math.sin and friends may differ
// between browsers in the last digit, which would make races drift apart.

export const TICKS_PER_SECOND = 30;
export const TRACK_LENGTH = 1000;
/** Nobody can be slowed down after this, so every race ends. */
export const SPRINT_TICK = 46 * TICKS_PER_SECOND;
export const MAX_TICK = 62 * TICKS_PER_SECOND;
const BASE_SPEED = TRACK_LENGTH / (38 * TICKS_PER_SECOND);

export interface TimedCall {
  id: string;
  atMs: number;
  events: GameEvent[];
}

export interface Status {
  id: EffectId | "knocked" | "recover";
  from: number;
  until: number;
  mul: number;
  thing?: string;
  size?: "giant" | "tiny";
  other?: number;
  /** Runs when the status ends. */
  then?: "trip" | "boost" | "jumpTo";
  value?: number;
}

export interface RacerState {
  id: number;
  x: number;
  speed: number;
  /** What is driving the racer right now. The newest call always wins. */
  move: Status | null;
  /** Costumes and sizes. These stack with whatever the racer is doing. */
  looks: Status[];
  finishedAt: number | null;
}

export interface Prop {
  id: number;
  thing: string;
  category: ThingCategory;
  size?: "giant" | "tiny";
  x: number;
  lane: number;
  from: number;
  /** Tick at which it was hit, or null while it waits on the track. */
  hitAt: number | null;
  /** The call that put it there. */
  call: string;
}

export interface Moment {
  tick: number;
  type: EffectId | "finish" | "start";
  who?: number;
  other?: number;
  thing?: string;
  /** The call that made it happen. The recap tells what people called, not what the house caster filled in. */
  call?: string;
}

export interface RaceState {
  tick: number;
  racers: RacerState[];
  world: Status[];
  props: Prop[];
  moments: Moment[];
  /** Racer ids in the order they crossed the line. */
  finishers: number[];
  finished: boolean;
}

const seconds = (s: number) => Math.round(s * TICKS_PER_SECOND);

export function makeRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Speed multiplier and length in seconds. */
const MOVES: Partial<Record<EffectId, [mul: number, secs: number]>> = {
  boost: [1.6, 3], fly: [1.9, 2.8], jump: [1.5, 0.9], trip: [0, 1.4], sleep: [0, 3], stuck: [0.22, 3],
  freeze: [0, 2.4], phone: [0, 2.2], dance: [0.5, 3], cry: [0.55, 2.8], dizzy: [0.6, 2.8], tired: [0.5, 3.2],
  stop: [0, 2], backwards: [-0.75, 2], fire: [1.8, 3], love: [0.6, 2.8], angry: [1.5, 3], scared: [1.65, 2.6],
  celebrate: [0.75, 2.2], dropback: [0.35, 3], spin: [0.7, 1.6], sing: [0.8, 3], fart: [1.9, 1.3],
};

export function createRace(): RaceState {
  return {
    tick: 0,
    racers: RACERS.map((r) => ({ id: r.id, x: 0, speed: 0, move: null, looks: [], finishedAt: null })),
    world: [],
    props: [],
    moments: [{ tick: 0, type: "start" }],
    finishers: [],
    finished: false,
  };
}

/** Racers from first to last. Finishers keep the order they crossed in. */
export function standings(state: RaceState): number[] {
  const rest = state.racers
    .filter((r) => r.finishedAt === null)
    .sort((a, b) => b.x - a.x || a.id - b.id)
    .map((r) => r.id);
  return [...state.finishers, ...rest];
}

export class RaceSim {
  state: RaceState = createRace();
  private calls: TimedCall[] = [];
  private nextCall = 0;
  private nextPropId = 1;
  private wobble: number[][];

  constructor(
    private readonly seed: number,
    calls: TimedCall[] = [],
  ) {
    const random = makeRandom(seed);
    const steps = Math.ceil(MAX_TICK / 45) + 2;
    this.wobble = RACERS.map(() => Array.from({ length: steps }, () => 0.86 + random() * 0.28));
    this.setCalls(calls);
  }

  /**
   * Replace the list of calls. A call that lands in the past (it was spoken on
   * another machine a moment ago) rewinds the race and replays it.
   */
  setCalls(calls: TimedCall[]): void {
    // Calls made before the gun all land on it, and the sort leaves those in the order they were made.
    const sorted = [...calls].sort((a, b) => a.atMs - b.atMs);
    const done = this.calls.slice(0, this.nextCall);
    const samePast = done.every((c, i) => sorted[i]?.id === c.id && sorted[i]?.atMs === c.atMs);
    const late = sorted[this.nextCall] !== undefined && tickOf(sorted[this.nextCall]) < this.state.tick;
    this.calls = sorted;
    if (samePast && !late) return;
    const target = this.state.tick;
    this.state = createRace();
    this.nextCall = 0;
    this.nextPropId = 1;
    this.advanceTo(target);
  }

  advanceTo(tick: number): RaceState {
    const end = Math.min(Math.floor(tick), MAX_TICK + seconds(12));
    while (this.state.tick < end) this.step();
    return this.state;
  }

  /** Run until the result is known. */
  runToFinish(): RaceState {
    while (!this.state.finished) this.step();
    return this.state;
  }

  private step(): void {
    const s = this.state;
    while (this.nextCall < this.calls.length && tickOf(this.calls[this.nextCall]) <= s.tick) {
      const call = this.calls[this.nextCall];
      const random = makeRandom(hash(this.seed, call.atMs, this.nextCall));
      if (!s.finished) for (const event of call.events) this.apply(event, random, call.id);
      this.nextCall++;
    }
    s.world = s.world.filter((w) => w.until > s.tick);
    const has = (id: EffectId) => s.world.some((w) => w.id === id);
    let worldMul = 1;
    if (has("rain")) worldMul *= 0.9;
    if (has("snow")) worldMul *= 0.82;
    if (has("storm")) worldMul *= 0.88;
    if (has("wind")) worldMul *= 1.3;
    if (has("lava")) worldMul *= 1.25;
    if (has("lowgravity")) worldMul *= 0.85;
    if (has("slowmo")) worldMul *= 0.4;
    const sprint = s.tick >= SPRINT_TICK;
    const running = s.racers.filter((r) => r.finishedAt === null);
    let average = 0;
    for (const r of running) average += r.x / running.length;
    const leaderX = Math.max(...running.map((r) => r.x), 0);

    for (const r of s.racers) {
      r.looks = r.looks.filter((l) => l.until > s.tick);
      if (r.move && r.move.until <= s.tick) this.endMove(r);
      if (r.finishedAt !== null) {
        r.speed = Math.max(0, r.speed * 0.96);
        r.x += r.speed;
        continue;
      }
      // The table only reaches MAX_TICK, and making it longer would reshuffle every stored race,
      // so a race left on screen after the result keeps the last wobble.
      const row = this.wobble[r.id];
      const last = row.length - 1;
      const slot = Math.min(Math.floor(s.tick / 45), last);
      const part = (s.tick % 45) / 45;
      const natural = row[slot] * (1 - part) + row[Math.min(slot + 1, last)] * part;
      const band = clamp(((average - r.x) / TRACK_LENGTH) * 0.9, -0.1, 0.13);
      let mul = r.move ? r.move.mul : 1;
      for (const look of r.looks) mul *= look.mul;
      if (sprint && mul < 1) mul = 1;
      if (r.move?.id === "lead" && r.x > leaderX - 0.01 && running.length > 1) {
        const second = Math.max(...running.filter((o) => o !== r).map((o) => o.x));
        if (r.x > second + 14) r.move.until = s.tick;
      }
      if (r.move?.id === "overtake" && r.move.other !== undefined && r.x > s.racers[r.move.other].x + 12) r.move.until = s.tick;
      const target = BASE_SPEED * (natural + band) * mul * worldMul * (sprint ? 1.25 : 1);
      // Stops are instant and funny; getting back up to speed takes a moment.
      r.speed = Math.abs(target) < Math.abs(r.speed) ? target : r.speed + (target - r.speed) * 0.22;
      r.x = Math.max(0, r.x + r.speed);
    }

    // Piggyback: the rider goes wherever the carrier goes.
    for (const r of s.racers) {
      if (r.move?.id === "piggyback" && r.move.other !== undefined && r.finishedAt === null) {
        const carrier = s.racers[r.move.other];
        r.x = carrier.x + 1;
        r.speed = carrier.speed;
      }
    }

    for (const prop of s.props) {
      if (prop.hitAt !== null || s.tick < prop.from + seconds(0.5)) continue;
      const victim = running.find((r) => r.id === prop.lane && r.x >= prop.x - 4);
      if (!victim) continue;
      prop.hitAt = s.tick;
      const effect = prop.category === "food" ? "eat" : prop.category === "vehicle" ? "ride" : prop.category === "creature" ? "chasedBy" : "tripOver";
      this.apply({ effect, who: victim.id, thing: prop.thing, size: prop.size }, makeRandom(hash(this.seed, prop.id, s.tick)), prop.call);
    }
    s.props = s.props.filter((p) => (p.hitAt === null ? p.x > average - 260 : p.hitAt + seconds(0.4) > s.tick));

    s.tick++;
    const crossed = s.racers.filter((r) => r.finishedAt === null && r.x >= TRACK_LENGTH).sort((a, b) => b.x - a.x || a.id - b.id);
    for (const r of crossed) this.finish(r);
    const first = s.finishers[0];
    if (!s.finished && first !== undefined) {
      const since = s.tick - s.racers[first].finishedAt!;
      if (s.finishers.length >= 3 || since > seconds(3.5)) s.finished = true;
    }
    if (!s.finished && s.tick >= MAX_TICK) {
      for (const id of standings(s)) if (s.racers[id].finishedAt === null && s.finishers.length < 3) this.finish(s.racers[id]);
      s.finished = true;
    }
  }

  private finish(r: RacerState): void {
    r.finishedAt = this.state.tick;
    r.move = null;
    r.speed = Math.max(r.speed, BASE_SPEED);
    this.state.finishers.push(r.id);
    this.state.moments.push({ tick: this.state.tick, type: "finish", who: r.id });
  }

  private endMove(r: RacerState): void {
    const move = r.move!;
    r.move = null;
    if (move.then === "jumpTo") r.x = clamp(r.x + (move.value ?? 0), 0, TRACK_LENGTH - 12);
    if (move.then === "trip") this.setMove(r, "trip", 0, 1);
    if (move.then === "boost") this.setMove(r, "scared", 1.6, 2);
  }

  private setMove(r: RacerState, id: Status["id"], mul: number, secs: number, extra: Partial<Status> = {}): void {
    if (r.finishedAt !== null) return;
    r.move = { id, mul, from: this.state.tick, until: this.state.tick + seconds(secs), ...extra };
  }

  private setLook(r: RacerState, id: Status["id"], mul: number, secs: number, extra: Partial<Status> = {}): void {
    r.looks = r.looks.filter((l) => l.id !== id && !(isSize(l.id) && isSize(id)));
    r.looks.push({ id, mul, from: this.state.tick, until: this.state.tick + seconds(secs), ...extra });
  }

  private resolve(target: number | undefined): RacerState[] {
    const order = standings(this.state).map((id) => this.state.racers[id]).filter((r) => r.finishedAt === null);
    if (order.length === 0) return [];
    if (target === undefined || target === LEADER) return [order[0]];
    if (target === LAST) return [order[order.length - 1]];
    if (target === EVERYONE) return order;
    const r = this.state.racers[target];
    return r && r.finishedAt === null ? [r] : [];
  }

  private apply(event: GameEvent, random: () => number, call: string): void {
    const s = this.state;
    const { effect, thing, size } = event;
    if (isWorld(effect)) {
      if (effect === "clear") s.world = [];
      else {
        // Three kinds of weather at once at most, and confetti is not weather.
        const rest = s.world.filter((w) => w.id !== effect);
        const weather = rest.filter((w) => w.id !== "confetti");
        s.world = effect !== "confetti" && weather.length > 2 ? rest.filter((w) => w !== weather[0]) : rest;
        s.world.push({ id: effect, mul: 1, from: s.tick, until: s.tick + seconds(effect === "slowmo" ? 4 : effect === "earthquake" ? 2.5 : effect === "confetti" ? 4 : 9) });
      }
      if (effect === "earthquake") for (const r of this.resolve(EVERYONE)) if (random() < 0.6) this.setMove(r, "trip", 0, 0.9 + random() * 0.8);
      if (effect === "storm") {
        const all = this.resolve(EVERYONE);
        const unlucky = all[Math.floor(random() * all.length)];
        if (unlucky) this.applySelf("zap", unlucky, random);
      }
      s.moments.push({ tick: s.tick, type: effect, call });
      return;
    }
    const pick = (target: number | undefined) => this.resolve(target).filter((r) => !event.except?.includes(r.id));
    if (effect === "spawn") {
      if (!thing) return;
      const near = pick(event.who)[0];
      if (near) this.spawn(thing, size, near, call);
      s.moments.push({ tick: s.tick, type: "spawn", who: near?.id, thing, call });
      return;
    }
    const targets = pick(event.who);
    for (const r of targets) {
      const others = event.other === undefined ? [] : pick(event.other).filter((o) => o !== r);
      if (event.other !== undefined && others.length === 0) continue;
      s.moments.push({ tick: s.tick, type: effect, who: r.id, other: others[0]?.id, thing, call });
      if (others.length > 0) for (const o of others) this.applyPair(event, r, o);
      else if (thing !== undefined) this.applyThing(event, r);
      else this.applySelf(effect, r, random);
    }
  }

  private spawn(thing: string, size: GameEvent["size"], near: RacerState, call: string): void {
    const x = Math.min(near.x + 70, TRACK_LENGTH - 25);
    this.state.props.push({
      id: this.nextPropId++, thing, category: THINGS.get(thing) ?? "object", size, x, lane: near.id, from: this.state.tick, hitAt: null, call,
    });
  }

  private applySelf(effect: EffectId, r: RacerState, random: () => number): void {
    switch (effect) {
      case "giant": return this.setLook(r, "giant", 1.25, 7);
      case "tiny": return this.setLook(r, "tiny", 0.8, 7);
      case "ghost": return this.setLook(r, "ghost", 1.1, 5);
      case "clone": return this.setLook(r, "clone", 1.1, 5);
      case "lead": return this.setMove(r, "lead", 2.5, 4);
      case "explode": return this.setMove(r, "explode", 1.1, 1.3, { then: "trip" });
      case "zap": return this.setMove(r, "zap", 0, 1.2, { then: "boost" });
      case "ufo": return this.setMove(r, "ufo", 0, 2.6, { then: "jumpTo", value: -70 + random() * 180 });
      case "teleport": return this.setMove(r, "teleport", 0, 0.7, { then: "jumpTo", value: 25 + random() * 90 });
      case "hole": return this.setMove(r, "hole", 0, 1.8, { then: "jumpTo", value: -35 + random() * 80 });
      default: {
        const move = MOVES[effect];
        if (move) this.setMove(r, effect, move[0], move[1]);
      }
    }
  }

  private applyPair(event: GameEvent, r: RacerState, o: RacerState): void {
    switch (event.effect) {
      case "kick":
        this.setMove(r, "angry", 1.2, 1);
        return this.setMove(o, "knocked", -1.5, 0.6, { then: "trip", other: r.id });
      case "throw":
        this.setMove(r, "throw", 0.9, 0.7, { thing: event.thing, size: event.size, other: o.id });
        return this.setMove(o, "drop", 0.15, 1.9, { thing: event.thing, size: event.size, other: r.id });
      case "swap": {
        const x = r.x;
        r.x = o.x;
        o.x = x;
        this.setMove(r, "swap", 1, 0.8, { other: o.id });
        return this.setMove(o, "swap", 1, 0.8, { other: r.id });
      }
      case "chase":
        this.setMove(r, "angry", 1.5, 3, { other: o.id });
        return this.setMove(o, "scared", 1.65, 3, { other: r.id });
      case "piggyback":
        this.setMove(r, "piggyback", 1, 3.5, { other: o.id });
        return this.setMove(o, "tired", 0.9, 3.5, { other: r.id });
      case "hug":
        this.setMove(r, "hug", 0.2, 2.2, { other: o.id });
        return this.setMove(o, "hug", 0.2, 2.2, { other: r.id });
      case "love":
        this.setMove(r, "love", 0.6, 3, { other: o.id });
        return this.setMove(o, "love", 0.6, 3, { other: r.id });
      case "overtake":
        return this.setMove(r, "overtake", 2.3, 4, { other: o.id });
      case "fight":
        this.setMove(r, "fight", 0, 2.2, { other: o.id });
        this.setMove(o, "fight", 0, 2.2, { other: r.id });
        o.x = r.x = (o.x + r.x) / 2;
        return;
      default:
        return;
    }
  }

  private applyThing(event: GameEvent, r: RacerState): void {
    const extra = { thing: event.thing, size: event.size };
    const heavy = event.size === "giant" ? 1.25 : 1;
    switch (event.effect) {
      case "eat": return this.setMove(r, "eat", 1.5, 2.8, extra);
      case "ride": return this.setMove(r, "ride", 1.8, 3.2 * heavy, extra);
      case "tripOver": return this.setMove(r, "tripOver", 0, 1.5 * heavy, extra);
      case "drop": return this.setMove(r, "drop", 0, 2 * heavy, extra);
      case "chasedBy": return this.setMove(r, "chasedBy", 1.7, 3, extra);
      case "eatenBy": return this.setMove(r, "eatenBy", 0.7, 2.4, { ...extra, then: "trip" });
      case "become": return this.setLook(r, "become", THINGS.get(event.thing!) === "vehicle" ? 1.3 : 1, 8, extra);
      case "wear": return this.setLook(r, "wear", 1.05, 10, extra);
      case "hold": return this.setMove(r, "hold", 1.35, 3, extra);
      case "love": return this.setMove(r, "love", 0.6, 2.8, extra);
      default: return;
    }
  }
}

const isSize = (id: string) => id === "giant" || id === "tiny";
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

export function tickOf(call: { atMs: number }): number {
  return Math.max(0, Math.round((call.atMs * TICKS_PER_SECOND) / 1000));
}

function hash(...parts: number[]): number {
  let h = 2166136261;
  for (const part of parts) h = Math.imul(h ^ (part | 0), 16777619);
  return h >>> 0;
}

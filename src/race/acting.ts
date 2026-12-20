import { TICKS_PER_SECOND, type RacerState, type RaceState, type Status } from "../../shared/sim";
import type { Pose } from "./rig";

// Turns what the simulation says ("asleep since tick 310") into how it looks
// this instant. No state of its own, so a rewound race always looks right.

export interface Act {
  pose: Pose;
  /** Local units: across and up. */
  dx: number;
  lift: number;
  /** Track units, for moves that end somewhere else. */
  along: number;
  /** Lanes to lean towards a partner. */
  lane: number;
  angle: number;
  /** Height the body turns around. */
  pivot: number;
  sx: number;
  sy: number;
  alpha: number;
  flip: boolean;
  hidden: boolean;
  flat: string | null;
  /** Hide anything below the ground line. */
  buried: boolean;
}

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));
const smooth = (n: number) => { const u = clamp01(n); return u * u * (3 - 2 * u); };
const hop = (u: number) => 4 * clamp01(u) * (1 - clamp01(u));
/** Overshoots and settles, for anything that pops into place. */
export const spring = (u: number) => (u >= 1 ? 1 : 1 - Math.exp(-6 * u) * Math.cos(u * 14));

export const since = (status: Status, now: number) => (now - status.from) / TICKS_PER_SECOND;
export const left = (status: Status, now: number) => (status.until - now) / TICKS_PER_SECOND;

export const BASE_SPEED = 1000 / (38 * TICKS_PER_SECOND);

/** Local units a chaser lunges forwards and drops back by. */
const LUNGE = 14;
/** Screen pixels a chaser keeps clear of the left edge. */
const CHASE_EDGE = 10;

/**
 * Local units between a runner and the thing chasing them, which runs in from behind.
 * On a phone the runner somebody just named is often the last one, near the left edge, where the usual gap put the
 * chaser half off the screen. So it closes in instead, but its front stops at the runner's middle, give or take a
 * lunge, or it would hide who it is chasing.
 * t: seconds since the chase began. height: the chaser's thingHeight. half: half the chaser's width in local units.
 * x: the runner's screen position in pixels. scale: pixels per local unit in the runner's lane.
 */
export function chaseGap(t: number, height: number, half: number, x: number, scale: number): number {
  const room = (x - CHASE_EDGE) / scale - half - LUNGE;
  const behind = Math.max(half, Math.min(100 + height * 0.35, room));
  return behind - Math.sin(t * 5) * LUNGE + (1 - smooth(t / 0.3)) * 160;
}

/**
 * Runners whose name tags wait until the chasers are drawn, as a chaser goes over every runner and must not hide a name.
 * Those are the names from the first chased runner's lane on, which sit around the chaser, and the faces at the edges
 * of the screen from any lane, as a chaser kept on the screen runs where the left-hand ones sit. Names on the screen in
 * farther lanes keep their place, so the runners in front still cover them.
 * order: runner ids in the order they are drawn. chased: whether each runner is being chased. off: whether each
 * runner's tag is a face at the edge of the screen, because they are off it.
 */
export function lateTags(order: number[], chased: boolean[], off: boolean[]): Set<number> {
  const first = order.findIndex((id) => chased[id]);
  if (first < 0) return new Set();
  return new Set(order.filter((id, i) => i >= first || off[id]));
}

export function act(r: RacerState, race: RaceState, now: number, visualX: number, thingLift: number): Act {
  const t = now / TICKS_PER_SECOND;
  const stride = Math.min(2, Math.abs(r.speed) / BASE_SPEED);
  const a: Act = {
    pose: { t: t + r.id * 1.7, phase: visualX * 0.5 + r.id * 1.1, stride, air: false, arms: "run", eyes: "open", mouth: "smile" },
    dx: 0, lift: 0, along: 0, lane: 0, angle: Math.min(0.12, stride * 0.05), pivot: 0, sx: 1, sy: 1, alpha: 1, flip: false, hidden: false, flat: null, buried: false,
  };
  const { pose } = a;

  if (race.tick === 0 || now <= 1) {
    a.angle = 0;
    pose.stride = 0;
    pose.arms = "down";
    a.sy = 1 + Math.sin(t * 5 + r.id) * 0.015;
  }
  if (r.finishedAt !== null) {
    const place = race.finishers.indexOf(r.id);
    const after = (now - r.finishedAt) / TICKS_PER_SECOND;
    if (place === 0) {
      Object.assign(pose, { arms: "up", eyes: "happy", mouth: "open" });
      a.lift = Math.abs(Math.sin(after * 7)) * 26;
      a.angle = Math.sin(after * 7) * 0.1;
    } else if (after > 0.6) Object.assign(pose, place < 3 ? { arms: "up", eyes: "open", mouth: "open" } : { arms: "down", eyes: "sad", mouth: "tongue" });
  }

  for (const look of r.looks) {
    const s = since(look, now);
    const rest = left(look, now);
    const u = Math.min(spring(s / 0.7), smooth(rest / 0.35));
    if (look.id === "giant") { a.sx *= 1 + 0.8 * u; a.sy *= 1 + 0.8 * u; }
    if (look.id === "tiny") { a.sx *= 1 - 0.55 * u; a.sy *= 1 - 0.55 * u; }
    if (look.id === "ghost") a.alpha = 1 - 0.68 * clamp01(Math.min(s / 0.3, rest / 0.3));
  }

  const m = r.move;
  if (!m) return a;
  const s = since(m, now);
  const rest = left(m, now);
  const whole = (m.until - m.from) / TICKS_PER_SECOND;
  const u = clamp01(s / whole);
  const feel = (eyes: Pose["eyes"], mouth: Pose["mouth"], arms: Pose["arms"] = pose.arms) => Object.assign(pose, { eyes, mouth, arms });
  const partner = m.other === undefined ? null : race.racers[m.other];

  switch (m.id) {
    case "boost": case "overtake": case "lead":
      feel("angry", "grit");
      a.angle = 0.2;
      a.lift = Math.abs(Math.sin(t * 20)) * 3;
      break;
    case "fly":
      feel("happy", "open", "flail");
      pose.air = true;
      a.lift = 92 * smooth(Math.min(s / 0.45, rest / 0.4)) + Math.sin(t * 7) * 7;
      a.angle = 0.28 * smooth(s / 0.4);
      break;
    case "jump":
      feel("open", "open", "up");
      pose.air = true;
      a.lift = 84 * hop(u);
      a.sy = 1 + 0.12 * Math.cos(u * Math.PI * 2) * -1;
      a.sx = 2 - a.sy;
      break;
    case "trip": case "tripOver": {
      const down = smooth(s / 0.2) * smooth((rest + 0.02) / 0.28);
      feel(s < 0.2 ? "scared" : "cross", s < 0.2 ? "yell" : "wobble", s < 0.25 ? "flail" : "down");
      pose.stride = 0;
      a.angle = 1.5 * down;
      a.lift = 30 * down + 34 * hop(s / 0.3);
      a.sx = 1 + 0.1 * hop((s - 0.18) / 0.2);
      break;
    }
    case "knocked":
      feel("cross", "yell", "flail");
      pose.air = true;
      a.lift = 70 * hop(u) + 14;
      a.angle = -s * 11;
      a.pivot = 55;
      break;
    case "sleep": {
      const down = smooth(s / 0.35) * smooth(rest / 0.3);
      feel(s < 0.15 ? "sad" : "closed", "open", "down");
      pose.stride = 0;
      a.angle = -1.48 * down;
      a.lift = 30 * down;
      a.dx = 46 * down;
      a.sx = 1 + Math.sin(s * 3.4) * 0.035;
      break;
    }
    case "stuck":
      feel("scared", "grit", "flail");
      pose.stride = 0.5;
      pose.phase = t * 9;
      a.lift = -20 * smooth(Math.min(s / 0.5, rest / 0.3));
      a.buried = true;
      a.angle = Math.sin(t * 9) * 0.07;
      break;
    case "freeze":
      feel("scared", "wobble", "flail");
      pose.t = r.id * 1.7 + m.from / TICKS_PER_SECOND;
      pose.stride = 0.8;
      a.dx = rest < 0.6 ? Math.sin(t * 70) * 2.4 : Math.sin(t * 40) * 0.5;
      break;
    case "phone":
      feel("side", "sing", "phone");
      pose.stride = 0;
      a.angle = -0.04;
      break;
    case "dance":
      feel("happy", "open", "up");
      pose.stride = 0.4;
      pose.phase = t * 9;
      a.lift = Math.abs(Math.sin(t * 9)) * 17;
      a.angle = Math.sin(t * 9) * 0.22;
      a.flip = Math.sin(t * 4.5) < 0;
      break;
    case "sing":
      feel("closed", "sing", "forward");
      a.angle = -0.08 + Math.sin(t * 5) * 0.06;
      break;
    case "cry":
      feel("sad", "wobble", "down");
      a.angle = 0.1 + Math.sin(t * 20) * 0.015;
      break;
    case "dizzy":
      feel("dizzy", "wobble", "down");
      a.angle = Math.sin(t * 5) * 0.2;
      a.lane = Math.sin(t * 3.1) * 0.35;
      break;
    case "tired": {
      feel("sad", "tongue", "down");
      a.angle = 0.24;
      a.sy = 0.96 + Math.sin(t * 7) * 0.03;
      // Somebody is sitting on this one.
      if (partner) { a.sy = 0.86; pose.eyes = "cross"; }
      break;
    }
    case "dropback":
      feel("side", "wobble", "up");
      a.angle = -0.16;
      break;
    case "stop":
      feel("side", "flat", "down");
      pose.stride = 0;
      a.angle = -0.24 * (1 - smooth(s / 0.4));
      a.dx = 12 * (1 - smooth(s / 0.4));
      break;
    case "backwards":
      feel("happy", "smile");
      a.flip = true;
      a.angle = -0.1;
      break;
    case "fire":
      feel("scared", "yell", "flail");
      pose.stride = Math.max(1.5, stride);
      a.angle = 0.16;
      break;
    case "scared": case "chasedBy":
      feel("scared", "yell", "flail");
      a.angle = 0.1;
      break;
    case "angry":
      feel("angry", "grit");
      a.angle = 0.18;
      a.lift = Math.abs(Math.sin(t * 16)) * 4;
      break;
    case "celebrate":
      feel("happy", "open", "up");
      a.lift = Math.abs(Math.sin(t * 8)) * 22;
      break;
    case "explode":
      feel("cross", "yell", "flail");
      pose.air = true;
      a.lift = 165 * hop(u);
      a.angle = s * 10;
      a.pivot = 55;
      a.flat = s < 0.1 ? "#FFF3C4" : null;
      break;
    case "zap":
      feel("cross", "wobble", "flail");
      pose.stride = 0;
      a.flat = s < 0.55 && Math.floor(s * 22) % 2 === 0 ? "#FFF6B8" : null;
      a.dx = s < 0.55 ? Math.sin(t * 90) * 4 : 0;
      a.lift = s < 0.55 ? 8 : 0;
      break;
    case "ufo": {
      feel("scared", "yell", "flail");
      pose.air = true;
      const up = smooth(s / 0.9) * smooth((rest + 0.02) / 0.5);
      a.lift = 54 * up;
      a.sx *= 1 - 0.2 * up;
      a.sy *= 1 - 0.2 * up;
      a.angle = Math.sin(s * 5) * 0.4 * up;
      a.pivot = 55;
      a.along = (m.value ?? 0) * smooth((s - 0.8) / 1.2);
      break;
    }
    case "teleport": {
      const out = smooth(s / 0.28);
      const back = smooth((s - 0.4) / 0.28);
      const k = s < 0.36 ? 1 - out : back;
      a.sx *= Math.max(0.02, k);
      a.sy *= 1 + (1 - k) * 0.8;
      a.along = s < 0.36 ? 0 : (m.value ?? 0);
      feel("dizzy", "open");
      break;
    }
    case "hole": {
      feel("scared", "yell", "up");
      pose.air = true;
      a.buried = true;
      const out = 0.95;
      if (s < out) {
        a.lift = 22 * hop(s / 0.2) - 200 * Math.max(0, s - 0.16) * Math.max(0, s - 0.16) * 9;
        a.hidden = s > 0.6;
      } else {
        a.along = m.value ?? 0;
        a.lift = -120 + 120 * smooth((s - out) / 0.3) + 60 * hop((s - out) / 0.8);
      }
      break;
    }
    case "spin":
      feel("dizzy", "open", "up");
      a.sx = Math.cos(s * 15);
      a.lift = 22 * hop(u);
      break;
    case "fart":
      feel("happy", "flat", "forward");
      pose.air = true;
      a.lift = 20 + Math.sin(t * 12) * 4;
      a.angle = 0.3;
      break;
    case "swap":
      feel("dizzy", "open", "flail");
      pose.air = true;
      // The simulation has already swapped them, so fly in from the old spot.
      if (partner) a.along = (partner.x - r.x) * (1 - smooth(u));
      a.lift = 120 * hop(u) * (partner && partner.id < r.id ? 1 : 0.6);
      a.angle = u * Math.PI * 2 * (r.x > (partner?.x ?? 0) ? 1 : -1);
      a.pivot = 55;
      break;
    case "piggyback":
      feel("happy", "open", "up");
      pose.air = true;
      a.lift = 64 + Math.abs(Math.sin(t * 13)) * 5;
      if (partner) a.lane = (partner.id - r.id) * smooth(Math.min(s, rest) / 0.3);
      break;
    case "hug": case "fight":
      feel(m.id === "hug" ? "happy" : "angry", m.id === "hug" ? "smile" : "grit", m.id === "hug" ? "forward" : "flail");
      if (partner) {
        const near = smooth(Math.min(s, rest) / 0.35);
        const first = r.x < partner.x || (r.x === partner.x && r.id < partner.id);
        a.lane = ((partner.id - r.id) / 2) * near;
        a.along = ((partner.x - r.x) / 2) * near;
        a.dx = (first ? -27 : 27) * near;
        a.flip = !first;
      }
      a.hidden = m.id === "fight" && s > 0.2 && rest > 0.2;
      break;
    case "love":
      feel("heart", "open", "forward");
      a.lift = Math.abs(Math.sin(t * 6)) * 12;
      a.angle = Math.sin(t * 3) * 0.1;
      break;
    case "throw":
      feel("angry", "yell", s < 0.3 ? "hold" : "forward");
      a.angle = s < 0.3 ? -0.2 : 0.3;
      break;
    case "drop": {
      const hit = 0.24;
      if (s < hit) { feel("scared", "yell", "up"); break; }
      const flat = smooth((s - hit) / 0.07) * (1 - smooth((s - hit - whole * 0.55) / 0.1));
      const back = spring((s - hit - whole * 0.55) / 0.6);
      feel(flat > 0.5 ? "cross" : "dizzy", "wobble", "down");
      pose.stride = 0;
      a.sy = flat > 0.02 ? 1 - 0.72 * flat : Math.max(0.3, back);
      a.sx = flat > 0.02 ? 1 + 0.5 * flat : 2 - Math.max(0.3, back);
      break;
    }
    case "eat":
      feel("happy", s < 1.1 ? (Math.sin(s * 22) > 0 ? "open" : "smile") : "grit", s < 1.1 ? "forward" : "run");
      if (s > 1.1) a.angle = 0.2;
      break;
    case "ride":
      feel("happy", "open", "forward");
      pose.stride = 0;
      pose.air = true;
      a.lift = (thingLift * 0.62 + Math.abs(Math.sin(t * 15)) * 5) * smooth(Math.min(s / 0.2, (rest + 0.05) / 0.25));
      a.angle = 0.06;
      break;
    case "hold":
      feel("happy", "open", "hold");
      break;
    case "eatenBy":
      feel("scared", "yell", "up");
      a.hidden = s > 0.28;
      pose.stride = 1;
      break;
  }
  return a;
}

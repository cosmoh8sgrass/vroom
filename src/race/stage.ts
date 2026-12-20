import { RACERS } from "../../shared/cast";
import { RaceSim, standings, tickOf, TICKS_PER_SECOND, TRACK_LENGTH, type Moment, type Prop, type RacerState, type Status, type TimedCall } from "../../shared/sim";
import { act, chaseGap, lateTags, left, since, spring, type Act } from "./acting";
import { Camera } from "./camera";
import { Particles, type Bit } from "./particles";
import { BODIES } from "./racers";
import { box, CREAM, ellipse, INK, Pen, SKY, star, SUN, TOMATO, type Ctx, type Pose } from "./rig";
import { Scenery, type View } from "./scenery";
import { Sharpness } from "./sharpness";
import { Stickers, thingHeight, type PictureView } from "./stickers";

const CALM: Pose = { t: 0.9, phase: 0, stride: 0, air: false, arms: "down", eyes: "open", mouth: "smile" };

const COMIC: Partial<Record<Moment["type"], string>> = {
  trip: "SPLAT!", tripOver: "OOF!", kick: "BONK!", explode: "BOOM!", zap: "ZAP!", eat: "NOM!", fart: "PFFFT!", freeze: "BRRR!", jump: "BOING!",
  fly: "FLAP!", boost: "ZOOM!", teleport: "POOF!", swap: "SWAP!", eatenBy: "GULP!", ride: "VROOM!", hole: "AAAAH!", ufo: "BZZZT!", throw: "YEET!",
  giant: "BIG!", tiny: "EEP!", angry: "GRRR!", scared: "AAAAH!", celebrate: "WOO!", chasedBy: "AAAAH!", lead: "MOVE!", hug: "AWW!", fight: "POW!",
  spin: "WHEEE!", dance: "WOO!", become: "TA-DA!", overtake: "BEEP!", chase: "OI!",
};
const SHAKES: Partial<Record<Moment["type"], number>> = { explode: 13, drop: 11, zap: 9, kick: 7, earthquake: 16, storm: 8, trip: 4, tripOver: 5, fight: 6, giant: 7 };
/** A racer on the phone has to say something. */
const PHONE = ["CAN'T TALK", "YES, MUM", "I'M AT WORK", "WHO IS THIS?", "NEW PHONE", "ON MUTE"];

/** A name over a runner's head, or their face at the edge when they are off the screen, in screen pixels. */
interface Tag { id: number; x: number; y: number; w: number; size: number; loud: number; off: boolean; face: number }
/** Track units a runner lying down reaches up, about how thick they are. */
const LYING = 52;
/** Between the middles of two faces of runners off the screen, which are 42 across. */
const FACE_GAP = 46;

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
const ease = (u: number) => { const n = clamp(u, 0, 1); return n * n * (3 - 2 * n); };

export class Stage {
  readonly stickers = new Stickers();
  /** Called once for everything that happens, for sounds. */
  onMoment: ((moment: Moment) => void) | null = null;
  /** Called when a thing lands on the track. */
  onLand: (() => void) | null = null;

  private c: Ctx;
  private pen: Pen;
  private scenery = new Scenery();
  private particles = new Particles();
  private sim = new RaceSim(1, []);
  private seed = 1;
  private view: View = { w: 1, h: 1, cam: 0, ppu: 8, top: 1, bottom: 2, slant: 0, t: 0 };
  private camera = new Camera(this.view);
  private dpr = 1;
  /** Until the page measures its own: room for one big button, which is all the replay has down there. */
  private desk = 90;
  /** The height the page last measured. The lanes glide to it, or every hint on a short screen jolts the track. */
  private deskGoal = 90;
  private deskMeasured = false;
  private sharpness = new Sharpness();
  /** Tick of a call made on this screen, until it lands. */
  private ownTick = -1;
  /** Positions one tick ago, to draw smoothly between ticks. */
  private before = RACERS.map(() => 0);
  /** Leftover distance after a rewind, which melts away instead of snapping. */
  private slip = RACERS.map(() => 0);
  private shown = RACERS.map(() => 0);
  private played = new Map<string, number>();
  private landed = new Set<string>();
  private glow = RACERS.map(() => 0);
  private shake = 0;
  private podium: { finishers: number[]; since: number } | null = null;
  private faces: HTMLCanvasElement[] | null = null;
  private emit = new Map<string, number>();
  /** Whatever is chasing a runner, drawn after all of them this frame. */
  private chasers: (() => void)[] = [];
  private still = matchMedia("(prefers-reduced-motion: reduce)").matches;

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.c = canvas.getContext("2d")!;
    this.pen = new Pen(this.c);
  }

  resize(w: number, h: number): void {
    this.dpr = Math.min(window.devicePixelRatio || 1, this.sharpness.ceiling);
    this.canvas.width = Math.round(w * this.dpr);
    this.canvas.height = Math.round(h * this.dpr);
    Object.assign(this.view, { w, h });
    this.pen = new Pen(this.c);
    this.place();
  }

  /** Pixels at the bottom the page covers with its controls, measured there, so the near lane stays above them. */
  setDesk(px: number): void {
    this.deskGoal = px;
    if (this.deskMeasured) return;
    // The first measurement is where the page starts, so there is nothing to glide from.
    this.deskMeasured = true;
    this.desk = px;
    // Only the lanes move. New canvas pixels would blank the picture until the next frame.
    this.place();
  }

  private glideDesk(dt: number): void {
    if (this.desk === this.deskGoal) return;
    const step = (this.deskGoal - this.desk) * (1 - Math.exp(-Math.min(dt, 0.1) * 16));
    const settled = Math.abs(this.deskGoal - this.desk) < 0.5;
    this.desk = settled ? this.deskGoal : this.desk + step;
    this.place(settled);
  }

  private place(settled = true): void {
    const v = this.view;
    const tall = v.h > v.w * 1.1;
    const lanes = 6 * 22;
    const below = Math.min(tall ? v.h * 0.665 : v.h, v.h - this.desk - 4);
    // Lanes too thin to see a runner in are worse than stands that get squeezed. The desk is hidden on the
    // podium, so after a phone is turned its height is stale until it comes back, and must not push the track off.
    const top = Math.max(v.h * 0.1, Math.min(v.h * (tall ? 0.36 : 0.41), below - lanes));
    const bottom = Math.max(below, top + lanes);
    Object.assign(v, { top, bottom, slant: tall ? 0.5 : 0.72 });
    // Repainting the crowd every frame of a glide costs more than a moment of slightly wrong-sized stands.
    if (settled) this.scenery.resize(top * (tall ? 0.115 : 0.135), this.dpr);
  }

  start(seed: number, calls: TimedCall[]): void {
    this.seed = seed;
    this.sim = new RaceSim(seed, calls);
    this.before = RACERS.map(() => 0);
    this.slip = RACERS.map(() => 0);
    this.played.clear();
    this.landed.clear();
    this.particles.clear();
    this.podium = null;
    this.ownTick = -1;
    this.camera.reset();
  }

  setCalls(calls: TimedCall[]): void {
    const old = this.sim.state.racers.map((r) => r.x);
    this.sim.setCalls(calls);
    // The past changed: keep racers where they were and let them drift to the truth.
    for (const r of this.sim.state.racers) {
      const jump = old[r.id] - r.x;
      if (Math.abs(jump) > 0.01) {
        this.slip[r.id] += jump;
        this.before[r.id] = r.x - r.speed;
      }
    }
  }

  setPictures(pictures: readonly PictureView[]): void {
    this.stickers.update(pictures);
  }

  /** A late call can still change the order after the podium is up; the steps stay where they are. */
  showPodium(finishers: number[] | null): void {
    this.podium = finishers ? { finishers, since: this.podium?.since ?? performance.now() } : null;
  }

  /** A call made on this screen. When it lands the camera pushes in on whoever it names, so you know it was you. */
  ownCall(atMs: number): void {
    this.ownTick = tickOf({ atMs });
  }

  /** Yellow edge on whoever was just named. */
  highlight(racer: number): void {
    if (racer >= 0) this.glow[racer] = 1.4;
  }

  get state() {
    return this.sim.state;
  }
  get raceSeed() {
    return this.seed;
  }

  frame(raceMs: number, dt: number): void {
    if (this.sharpness.frame(dt, this.dpr)) this.resize(this.view.w, this.view.h);
    this.glideDesk(dt);
    const { c, view: v } = this;
    v.t += dt;
    const exact = Math.max(0, (raceMs * TICKS_PER_SECOND) / 1000);
    const tick = Math.floor(exact);
    const state = this.sim.state;
    if (tick > state.tick) {
      if (tick - 1 > state.tick) this.sim.advanceTo(tick - 1);
      const s = this.sim.state;
      for (const r of s.racers) this.before[r.id] = r.x;
      this.sim.advanceTo(tick);
    }
    const s = this.sim.state;
    const part = exact - tick;
    const now = s.tick + part;
    for (const r of s.racers) {
      const last = this.before[r.id];
      // A jump of more than a few steps is a teleport or a swap, not running.
      const x = Math.abs(r.x - last) > 6 ? r.x : last + (r.x - last) * part;
      this.slip[r.id] *= Math.exp(-dt * 6);
      this.shown[r.id] = x + this.slip[r.id];
      this.glow[r.id] = Math.max(0, this.glow[r.id] - dt);
    }
    this.playMoments(s.moments, s.tick);

    this.moveCamera(dt, raceMs);
    this.scenery.cheer += ((s.finishers.length > 0 ? 1 : s.tick > 900 ? 0.5 : 0.08) - this.scenery.cheer) * Math.min(1, dt * 2);
    this.shake = Math.max(0, this.shake - dt * 26);
    const wobble = this.still ? 0 : this.shake + (s.world.some((w) => w.id === "earthquake") ? 8 : 0);

    c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    c.save();
    if (wobble > 0.2) {
      c.translate(v.w / 2, v.h / 2);
      c.scale(1 + wobble * 0.0016, 1 + wobble * 0.0016);
      c.translate(-v.w / 2 + Math.sin(v.t * 71) * wobble * 0.6, -v.h / 2 + Math.cos(v.t * 83) * wobble * 0.5);
    }
    const punch = this.camera.zoom;
    if (punch.scale > 1.001) {
      // Kept away from the edges, so a runner still coming into view doesn't drag the picture off the screen,
      // and pinned to the ground line, so the near lanes never slide under the desk.
      const fx = clamp(this.camera.screen(this.shown[punch.id]) + this.lane(punch.id).x, v.w * 0.2, v.w * 0.8);
      c.translate(fx, v.bottom);
      c.scale(punch.scale, punch.scale);
      c.translate(-fx, -v.bottom);
    }
    this.scenery.back(c, v, s.world);
    this.scenery.track(c, v, s.world);
    this.scenery.arch(c, v);
    const heavy = !s.world.some((w) => w.id === "lowgravity");
    const acts = s.racers.map((r) => {
      const ride = r.move?.id === "ride" ? thingHeight(r.move.thing!, r.move.size) : 0;
      const a = act(r, s, now, this.shown[r.id], ride);
      if (!heavy && !a.hidden) {
        a.lift += 34 + Math.sin(v.t * 2.2 + r.id * 1.3) * 16;
        a.angle += Math.sin(v.t * 1.4 + r.id) * 0.22;
        a.pose.air = true;
      }
      return a;
    });
    const order = s.racers.map((r) => r.id).sort((a, b) => a + acts[a].lane + (s.racers[a].move?.id === "piggyback" ? 0.2 : 0) - b - acts[b].lane - (s.racers[b].move?.id === "piggyback" ? 0.2 : 0));
    const tags = this.tags(acts);
    const late = lateTags(order, s.racers.map((r) => r.move?.id === "chasedBy"), tags.map((t) => t.off));
    // A frame that stopped part-way, on a drawing error, would leave its chasers to be drawn again in this one.
    this.chasers.length = 0;
    for (const id of order) {
      for (const prop of s.props) if (prop.lane === id) this.drawProp(prop, now);
      this.drawRacer(s.racers[id], acts[id], now, dt);
      if (this.glow[id] <= 0 && !late.has(id)) this.drawTag(tags[id]);
    }
    for (const draw of this.chasers.splice(0)) draw();
    for (const id of order) if (this.glow[id] <= 0 && late.has(id)) this.drawTag(tags[id]);
    this.drawFights(s.racers, acts, now);
    this.particles.step(dt);
    this.particles.draw(c, v.cam);
    for (const id of order) if (this.glow[id] > 0) this.drawTag(tags[id]);
    this.scenery.front(c, v, s.world, now, this.still);
    c.restore();
    if (s.world.some((w) => w.id === "confetti") || s.finishers.length > 0) this.rain(dt);
    if (this.podium) this.drawPodium();
    else this.drawStrip(raceMs);
  }

  // ---------- camera and layout ----------

  private moveCamera(dt: number, raceMs: number): void {
    const s = this.sim.state;
    const xs = s.racers.map((r) => this.shown[r.id] + this.lane(r.id).x / this.view.ppu);
    const busy = s.racers.map((r) => this.glow[r.id] > 0.2 || (r.move !== null && r.move.id !== "scared"));
    this.camera.follow(xs, standings(s), busy, raceMs >= 0 && s.tick > 0, dt);
  }

  private lane(id: number): { x: number; y: number; scale: number } {
    const v = this.view;
    const h = (v.bottom - v.top) / 6;
    const y = v.top + (id + 0.84) * h;
    // The start line leans, so runners side by side don't hide each other.
    return { x: ((v.top + v.bottom) / 2 - y) * v.slant, y, scale: ((h * 2.35) / 118) * (0.86 + (id / 5) * 0.28) };
  }

  private shadow(x: number, y: number, w: number, fade = 1): void {
    const { c } = this;
    c.fillStyle = `rgba(14,8,34,${0.38 * fade})`;
    c.beginPath();
    c.ellipse(x, y + 1, w, w * 0.2, 0, 0, Math.PI * 2);
    c.fill();
  }

  // ---------- things ----------

  private thing(word: string, x: number, y: number, height: number, angle = 0, squashX = 1, squashY = 1): void {
    const { c } = this;
    const { image, aspect } = this.stickers.get(word);
    const pop = spring(this.stickers.pop(word));
    // Wide things keep roughly the same area, so a tractor isn't a ribbon.
    const h = (height / Math.sqrt(Math.max(1, aspect))) * pop;
    const w = h * aspect;
    c.save();
    c.translate(x, y - h / 2);
    c.rotate(angle);
    c.scale(squashX, squashY);
    c.drawImage(image, -w / 2, -h / 2, w, h);
    c.restore();
  }

  private drawProp(prop: Prop, now: number): void {
    const v = this.view;
    const { x: lean, y, scale } = this.lane(prop.lane);
    const x = prop.x * v.ppu - v.cam + lean;
    const t = (now - prop.from) / TICKS_PER_SECOND;
    const fall = clamp(t / 0.45, 0, 1);
    const height = thingHeight(prop.thing, prop.size) * 1.15 * scale;
    const bounce = t > 0.45 ? Math.max(0, 1 - (t - 0.45) * 2.2) : 0;
    const gone = prop.hitAt === null ? 0 : (now - prop.hitAt) / TICKS_PER_SECOND;
    if (gone > 0.05) return;
    this.shadow(x, y, height * 0.5 * (0.3 + fall * 0.7), fall);
    this.thing(prop.thing, x, y - (1 - fall * fall) * v.h * 0.7 - Math.abs(Math.sin((t - 0.45) * 13)) * bounce * 16 * scale, height, Math.sin(t * 9) * 0.06 * bounce, 1 + bounce * 0.12, 1 - bounce * 0.12);
    const key = `${prop.id}:${prop.from}`;
    if (fall >= 1 && !this.landed.has(key)) {
      this.landed.add(key);
      this.particles.add("dust", x + v.cam, y, scale, 12);
      this.shake = Math.max(this.shake, 6);
      this.onLand?.();
    }
  }

  // ---------- racers ----------

  private drawRacer(r: RacerState, a: Act, now: number, dt: number): void {
    const { c, pen, view: v } = this;
    const spot = this.lane(r.id + a.lane);
    const scale = spot.scale;
    const x = (this.shown[r.id] + a.along) * v.ppu - v.cam + spot.x + a.dx * scale;
    const y = spot.y;
    if (x < -v.w * 0.4 || x > v.w * 1.4) return;
    const body = BODIES[r.id];
    const m = r.move;
    const t = m ? since(m, now) : 0;
    const rest = m ? left(m, now) : 0;
    const clones = r.looks.find((l) => l.id === "clone");
    const became = r.looks.find((l) => l.id === "become");

    if (!a.hidden && !a.buried) this.shadow(x, y, 40 * scale * Math.abs(a.sx) * clamp(1 - a.lift / 260, 0.3, 1), clamp(1 - a.lift / 320, 0.35, 1));

    c.save();
    c.translate(x, y);
    c.scale(scale, scale);
    if (m) this.behind(r, m, a, t, rest, x, scale);
    c.restore();

    const paint = (dx: number, dy: number, k: number) => {
      c.save();
      c.translate(x + dx * scale, y + dy * scale);
      c.scale(scale * k, scale * k);
      if (a.buried) {
        c.beginPath();
        c.rect(-300, -600, 600, 603);
        c.clip();
      }
      c.translate(0, -a.lift);
      c.translate(0, -a.pivot);
      c.rotate(a.angle);
      c.translate(0, a.pivot);
      c.scale(a.flip ? -a.sx : a.sx, a.sy);
      c.globalAlpha = a.alpha;
      pen.flat = a.flat;
      pen.edge = this.glow[r.id] > 0 ? SUN : CREAM;
      if (became) this.drawBecome(became, a.pose, now);
      else {
        pen.halo = true;
        body.draw(pen, a.pose);
        pen.halo = false;
        body.draw(pen, a.pose);
      }
      pen.flat = null;
      this.attached(r, m, a, t, now);
      c.restore();
    };
    if (!a.hidden) {
      if (clones) {
        const k = ease(Math.min(since(clones, now) / 0.3, left(clones, now) / 0.3));
        paint(-58 * k, -12 * k, 0.92);
        paint(54 * k, -10 * k, 0.92);
      }
      paint(0, 0, 1);
    }

    c.save();
    c.translate(x, y);
    c.scale(scale, scale);
    if (m) this.front(r, m, a, t, rest, body.top[1]);
    c.restore();
    this.shed(r, m, a, x + v.cam, y, scale, t, dt);
  }

  /** "Toast turns into a toaster": the thing grows legs and a face. */
  private drawBecome(look: Status, pose: Pose, now: number): void {
    const { pen: p } = this;
    const h = thingHeight(look.thing!, look.size) * 1.35;
    const y = -30 - Math.abs(Math.sin(pose.phase)) * 6 * Math.min(1, pose.stride);
    const k = spring(since(look, now) / 0.5);
    for (const halo of [true, false]) {
      p.halo = halo;
      for (const side of [1, 0] as const) {
        const angle = pose.phase + side * Math.PI;
        const s = Math.min(1.3, pose.stride);
        const fx = (side ? -9 : 9) + (pose.air ? Math.sin(pose.t * 9 + side * 3) * 8 : Math.cos(angle) * 20 * s);
        const fy = pose.air ? -2 : -Math.max(0, -Math.sin(angle)) * 18 * s;
        p.hose(side ? -9 : 9, -38, fx, fy - 4, -7, 7, "#4A3E6B");
        p.blob(ellipse(fx + 4, fy - 4, 10, 5.5), CREAM, 0);
      }
    }
    this.thing(look.thing!, 0, y + 8, h * k, Math.sin(pose.phase * 2) * 0.05);
    const { aspect } = this.stickers.get(look.thing!);
    const real = h / Math.sqrt(Math.max(1, aspect));
    const ey = y - real * 0.55;
    p.halo = false;
    p.blob(ellipse(6, ey, 9, 10), "#fff", 0);
    p.blob(ellipse(24, ey, 9, 10), "#fff", 0);
    p.mark((c) => {
      c.fillStyle = INK;
      c.beginPath();
      c.arc(9, ey + 1, 4.6, 0, 7);
      c.arc(27, ey + 1, 4.6, 0, 7);
      c.fill();
    });
  }

  /** Worn, held or stuck to the body: moves and turns with it. */
  private attached(r: RacerState, m: Status | null, a: Act, t: number, now: number): void {
    const { pen: p } = this;
    const body = BODIES[r.id];
    const [tx, ty] = body.top;
    const wear = r.looks.find((l) => l.id === "wear");
    if (wear) this.thing(wear.thing!, tx, ty + 20, thingHeight(wear.thing!, wear.size) * 0.95 * spring(since(wear, now) / 0.5), -0.06);
    if (m?.id === "hold") this.thing(m.thing!, tx + 2, ty + 6, thingHeight(m.thing!, m.size) * 1.1, Math.sin(t * 8) * 0.12);
    if (m?.id === "throw" && t < 0.3) this.thing(m.thing!, tx, ty + 4, thingHeight(m.thing!, m.size), -t * 2);
    if (m?.id === "phone") {
      p.blob(box(tx + 4, ty + 34, 9, 18, 3), "#2B2350", 0);
      p.mark((c) => { c.fillStyle = SKY; c.fillRect(tx + 6, ty + 37, 5, 10); });
    }
    if (m?.id === "sing") {
      const [mx, my] = body.mouth;
      p.hose(mx + 14, my + 14, mx + 5, my + 5, 0, 4, "#4A3E6B");
      p.blob(ellipse(mx + 4, my + 4, 6), "#C9D3E6", 0);
    }
    if (m?.id === "fly") {
      for (const [side, lean] of [[-18, 0.5], [2, 0.1]] as const) {
        p.at(side, -74, Math.sin(t * 24) * 0.7 - 0.5 + lean, () => p.blob((c) => {
          c.moveTo(0, 6);
          c.quadraticCurveTo(-30, -36, -52, -26);
          c.quadraticCurveTo(-44, -14, -40, -12);
          c.quadraticCurveTo(-40, 0, -28, 1);
          c.quadraticCurveTo(-22, 12, 0, 6);
        }, "#FFF8EA"));
      }
    }
    if (m?.id === "zap" || m?.id === "explode") {
      if (t < 0.5) return;
      p.mark((c) => {
        c.globalAlpha = 0.5 * a.alpha;
        c.fillStyle = INK;
        for (const [x, y, s] of [[-14, -52, 11], [8, -78, 9], [12, -44, 8], [tx - 8, ty + 24, 9]] as const) {
          c.beginPath();
          c.ellipse(x, y, s, s * 0.7, 0.4, 0, 7);
          c.fill();
        }
      });
    }
  }

  /** x and scale: where the runner is on the screen, in pixels, and pixels per local unit. */
  private behind(r: RacerState, m: Status, a: Act, t: number, rest: number, x: number, scale: number): void {
    const { c, pen: p } = this;
    const both = (draw: () => void) => { p.edge = CREAM; p.halo = true; draw(); p.halo = false; draw(); };
    switch (m.id) {
      case "ride": {
        const h = thingHeight(m.thing!, m.size);
        this.thing(m.thing!, 0, 2 - Math.abs(Math.sin(t * 15)) * 4, h * 1.3 * ease(t / 0.2), Math.sin(t * 15) * 0.03);
        break;
      }
      case "chasedBy": {
        const h = thingHeight(m.thing!, m.size);
        const { aspect } = this.stickers.get(m.thing!);
        // Half of what thing() draws, so the whole chaser fits between the runner and the edge.
        const half = (h * 1.12 * aspect) / Math.sqrt(Math.max(1, aspect)) / 2;
        const gap = chaseGap(t, h, half, x, scale);
        this.shadow(-gap, 0, h * 0.4);
        // The shadow stays down here, under the nearer lanes, but the chaser waits until every runner is drawn,
        // or a runner in a nearer lane covers it.
        const at = c.getTransform();
        this.chasers.push(() => {
          c.save();
          c.setTransform(at);
          this.thing(m.thing!, -gap, -Math.abs(Math.sin(t * 9)) * 20, h * 1.12, Math.sin(t * 9) * 0.13);
          c.restore();
        });
        break;
      }
      case "tripOver":
        this.thing(m.thing!, -26 - 40 * ease(t / 0.3), 2 - 60 * Math.max(0, Math.sin(Math.min(1, t / 0.5) * Math.PI)) * (t < 0.5 ? 1 : 0), thingHeight(m.thing!, m.size), -t * (t < 0.5 ? 5 : 0));
        break;
      case "dropback": {
        const open = spring(t / 0.5);
        both(() => {
          p.hose(-14, -60, -96 * open, -104, 0, 1.5, CREAM);
          p.hose(-14, -60, -96 * open, -44, 0, 1.5, CREAM);
          p.blob((g) => {
            g.moveTo(-94 * open, -116);
            g.bezierCurveTo(-150 * open, -112, -150 * open, -34, -94 * open, -32);
            g.quadraticCurveTo(-108 * open, -74, -94 * open, -116);
          }, TOMATO);
        });
        break;
      }
      case "fire":
        for (let i = 0; i < 5; i++) {
          const f = Math.sin(t * 21 + i * 2) * 8;
          const x = -34 + i * 12;
          c.fillStyle = INK;
          this.flame(x, -20 - i * 15, 48 + f, 4);
          c.fillStyle = i % 2 ? SUN : TOMATO;
          this.flame(x, -20 - i * 15, 48 + f, 0);
        }
        break;
      case "hole": {
        const grow = ease(t / 0.14) * (t < 0.95 ? 1 : ease((1.25 - t) / 0.25));
        // The runner has already moved to the second hole, so the first one is behind them.
        this.pit(-a.along * (this.view.ppu / this.lane(r.id).scale), grow);
        const next = ease((t - 0.8) / 0.15) * ease(rest / 0.25);
        if (next > 0) this.pit(0, next);
        break;
      }
      case "ufo": {
        const up = ease(t / 0.4) * ease((rest + 0.1) / 0.45);
        c.save();
        c.globalAlpha = 0.5 * up;
        c.fillStyle = "#C8FF7A";
        c.beginPath();
        c.moveTo(-24, -200);
        c.lineTo(24, -200);
        c.lineTo(66, 4);
        c.lineTo(-66, 4);
        c.fill();
        c.restore();
        break;
      }
      case "love":
        if (m.thing) {
          this.shadow(88, 0, 24);
          this.thing(m.thing, 88, -Math.abs(Math.sin(t * 5)) * 10, thingHeight(m.thing, m.size) * 1.05, Math.sin(t * 4) * 0.08);
        }
        break;
    }
  }

  private flame(x: number, y: number, h: number, grow: number): void {
    const { c } = this;
    c.beginPath();
    c.moveTo(x + 14 + grow, y + grow);
    c.quadraticCurveTo(x - 8 - grow, y + 14 + grow, x - h - grow * 1.6, y - h * 0.45);
    c.quadraticCurveTo(x - h * 0.3, y - h * 0.25 - grow, x - h * 0.15, y - h * 0.9 - grow);
    c.quadraticCurveTo(x + 10 + grow, y - h * 0.3, x + 14 + grow, y + grow);
    c.fill();
  }

  private pit(x: number, k: number): void {
    const { c } = this;
    c.fillStyle = CREAM;
    c.beginPath();
    c.ellipse(x, 2, 56 * k, 15 * k, 0, 0, 7);
    c.fill();
    c.fillStyle = "#0E0822";
    c.beginPath();
    c.ellipse(x, 2, 50 * k, 12 * k, 0, 0, 7);
    c.fill();
  }

  private front(r: RacerState, m: Status, a: Act, t: number, rest: number, top: number): void {
    const { c, pen: p } = this;
    const body = BODIES[r.id];
    const both = (draw: () => void) => { p.edge = CREAM; p.halo = true; draw(); p.halo = false; draw(); };
    switch (m.id) {
      case "eat": {
        if (t > 1.1) break;
        const bites = 1 - Math.floor(t / 0.28) * 0.24;
        const [mx, my] = body.mouth;
        this.thing(m.thing!, mx + 26, my + 30 - a.lift, thingHeight(m.thing!, m.size) * 1.15 * Math.max(0.1, bites), Math.sin(t * 22) * 0.15);
        break;
      }
      case "drop": {
        const h = thingHeight(m.thing!, m.size) * 1.35;
        const hit = 0.24;
        const whole = (m.until - m.from) / TICKS_PER_SECOND;
        const off = t - hit - whole * 0.55;
        if (t < hit) {
          const u = t / hit;
          // Thrown things arc over from the thrower; the rest come from the sky.
          const from = m.other === undefined ? null : this.sim.state.racers[m.other];
          const scale = this.lane(r.id).scale;
          const fx = from ? ((this.shown[from.id] - this.shown[r.id]) * this.view.ppu) / scale : 0;
          const fy = from ? (this.lane(from.id).y - this.lane(r.id).y) / scale - 120 : -620;
          this.thing(m.thing!, fx * (1 - u), fy * (1 - u) - (from ? 130 * 4 * u * (1 - u) : 0) + top * u, h, from ? u * 6 : 0);
        } else if (off < 0) this.thing(m.thing!, 0, -22 + Math.sin(t * 40) * Math.max(0, 0.5 - (t - hit)) * 8, h, 0, 1 + Math.max(0, 0.25 - (t - hit)) * 0.8, 1 - Math.max(0, 0.25 - (t - hit)) * 0.8);
        else if (off < 0.5) this.thing(m.thing!, -off * 240, -22 - 200 * off + 640 * off * off, h, -off * 8);
        break;
      }
      case "eatenBy": {
        const h = thingHeight(m.thing!, m.size) * 1.9;
        const inn = ease(t / 0.28);
        const gulp = Math.sin(t * 16) * 0.07;
        this.thing(m.thing!, -170 * (1 - inn), 4 - Math.abs(Math.sin(t * 8)) * 10, h, -0.2 * (1 - inn), 1 + gulp, 1 - gulp);
        break;
      }
      case "freeze": {
        const crack = rest < 0.5;
        c.save();
        c.globalAlpha = 0.62;
        c.fillStyle = "#A9E6FF";
        c.beginPath();
        c.roundRect(-58, top - 22, 122, -top + 26, 12);
        c.fill();
        c.globalAlpha = 1;
        c.strokeStyle = INK;
        c.lineWidth = 6;
        c.stroke();
        c.strokeStyle = "#fff";
        c.lineWidth = 6;
        c.beginPath();
        c.moveTo(-44, top + 22); c.lineTo(-44, top + 58);
        c.moveTo(-44, top + 72); c.lineTo(-44, top + 80);
        c.moveTo(46, -34); c.lineTo(46, -14);
        c.stroke();
        if (crack) {
          c.strokeStyle = INK;
          c.lineWidth = 3.5;
          c.beginPath();
          c.moveTo(10, top - 20); c.lineTo(-4, top + 14); c.lineTo(14, top + 34); c.lineTo(-8, top + 64);
          c.moveTo(62, -60); c.lineTo(38, -50); c.lineTo(42, -30);
          c.stroke();
        }
        c.restore();
        break;
      }
      case "stuck":
        both(() => p.blob((g) => {
          g.moveTo(-62, 4);
          g.bezierCurveTo(-66, -14, -34, -10, -24, -14);
          g.bezierCurveTo(-8, -20, 12, -8, 30, -13);
          g.bezierCurveTo(58, -18, 70, -2, 60, 6);
          g.bezierCurveTo(40, 16, -44, 16, -62, 4);
        }, "#6A4126"));
        break;
      case "phone": {
        const text = PHONE[(r.id + m.from) % PHONE.length];
        this.bubble(text, body.top[0] + 34, top - 18, ease(t / 0.2) * ease(rest / 0.2));
        break;
      }
      case "stop":
        this.bubble("...", body.top[0] + 24, top - 14, ease((t - 0.4) / 0.2) * ease(rest / 0.2));
        break;
      case "backwards":
        this.bubble("THIS WAY!", -30, top - 18, ease(t / 0.2) * ease(rest / 0.2));
        break;
      case "trip": case "tripOver": case "dizzy": case "knocked": {
        if (m.id !== "dizzy" && t < 0.25) break;
        const cx = m.id === "dizzy" ? body.top[0] : 96;
        const cy = m.id === "dizzy" ? top - 10 : -62;
        for (let i = 0; i < 4; i++) {
          const g = t * 6 + (i * Math.PI) / 2;
          both(() => p.blob(star(cx + Math.cos(g) * 34, cy + Math.sin(g) * 10, 9, 5, 0.45, g), SUN, 0));
        }
        break;
      }
      case "ufo": {
        const come = ease(t / 0.35) * ease((rest + 0.05) / 0.3);
        // Low enough that the caption never hides it, even over the back lane.
        const y = -206 - (1 - come) * 420;
        both(() => {
          p.blob((g) => { g.arc(0, y - 8, 30, Math.PI, 0); g.closePath(); }, "#BFF3FF");
          p.blob(ellipse(0, y, 68, 17), "#9D7BE8");
        });
        p.mark((g) => {
          for (let i = -2; i <= 2; i++) {
            g.fillStyle = (Math.floor(t * 9) + i) % 2 ? SUN : TOMATO;
            g.beginPath();
            g.arc(i * 23, y + 4 - Math.abs(i) * 2, 4.4, 0, 7);
            g.fill();
          }
        });
        break;
      }
      case "zap":
        if (t < 0.42) {
          // Jumping 12 times a second it flashes, which is what reduced motion asks us not to do.
          const j = !this.still && Math.floor(t * 24) % 2 ? 9 : -9;
          both(() => p.blob((g) => {
            g.moveTo(-12 + j, -700);
            g.lineTo(30 + j, -700);
            g.lineTo(4, -400);
            g.lineTo(38 + j, -400);
            g.lineTo(-6, top + 10);
            g.lineTo(0, -310);
            g.lineTo(-30 + j, -310);
            g.closePath();
          }, SUN, 0));
        }
        break;
      case "explode":
        if (t < 0.34) {
          const k = 0.4 + spring(t / 0.2) * 0.9;
          both(() => {
            p.blob(star(0, -55, 108 * k, 11, 0.62, 0.2), TOMATO, 0);
            p.blob(star(0, -55, 66 * k, 9, 0.6, 0.5), SUN, 0);
          });
        }
        break;
    }
  }

  private bubble(text: string, x: number, y: number, k: number): void {
    if (k <= 0.02) return;
    const { c } = this;
    c.save();
    c.translate(x, y);
    c.scale(k, k);
    c.font = '15px "Dela Gothic One"';
    const w = c.measureText(text).width + 22;
    c.beginPath();
    c.roundRect(-14, -34, w, 30, 11);
    c.moveTo(-2, -6);
    c.lineTo(-10, 8);
    c.lineTo(12, -6);
    c.strokeStyle = INK;
    c.lineWidth = 7;
    c.stroke();
    c.fillStyle = "#FFF8EA";
    c.fill();
    c.fillStyle = INK;
    c.textBaseline = "middle";
    c.textAlign = "left";
    c.fillText(text, -3, -18);
    c.restore();
  }

  /** A cartoon fight is a cloud with fists sticking out. */
  private drawFights(racers: RacerState[], acts: Act[], now: number): void {
    const { c, pen: p, view: v } = this;
    for (const r of racers) {
      const m = r.move;
      if (m?.id !== "fight" || m.other === undefined || r.id > m.other || !acts[r.id].hidden) continue;
      const a = acts[r.id];
      const spot = this.lane(r.id + a.lane);
      const t = since(m, now);
      c.save();
      c.translate((this.shown[r.id] + a.along) * v.ppu - v.cam + spot.x, spot.y - 50 * spot.scale);
      c.scale(spot.scale, spot.scale);
      for (const halo of [true, false]) {
        p.edge = CREAM;
        p.halo = halo;
        for (let i = 0; i < 4; i++) {
          const g = i * 1.7 + Math.floor(t * 9) * 2.1;
          const who = RACERS[i % 2 ? r.id : m.other];
          p.hose(Math.cos(g) * 40, Math.sin(g) * 30, Math.cos(g) * 92, Math.sin(g) * 66, 8, 10, who.color);
        }
        p.blob((g) => {
          for (let i = 0; i < 9; i++) {
            const q = (i / 9) * Math.PI * 2 + t * 5;
            const x = Math.cos(q) * 44;
            const y = Math.sin(q) * 34;
            const s = 29 + Math.sin(t * 25 + i * 2) * 5;
            g.moveTo(x + s, y);
            g.arc(x, y, s, 0, Math.PI * 2);
          }
        }, "#FFF3D6", 0);
      }
      c.fillStyle = "#FFF3D6";
      c.beginPath();
      c.ellipse(0, 0, 58, 46, 0, 0, 7);
      c.fill();
      c.restore();
      if (Math.random() < 0.3) this.particles.add("star", (this.shown[r.id] + a.along) * v.ppu, spot.y - 60 * spot.scale, spot.scale);
    }
  }

  /** Dust, sweat, tears and the rest, at a steady rate whatever the frame rate is. */
  private shed(r: RacerState, m: Status | null, a: Act, x: number, y: number, scale: number, t: number, dt: number): void {
    const every = (kind: Bit, perSecond: number, dx: number, dy: number) => {
      const key = `${r.id}${kind}`;
      const due = (this.emit.get(key) ?? 0) + dt * perSecond;
      const n = Math.floor(due);
      this.emit.set(key, due - n);
      if (n > 0) this.particles.add(kind, x + dx * scale * (a.flip ? -1 : 1), y - (dy + a.lift) * scale, scale, Math.min(n, 4));
    };
    const top = -BODIES[r.id].top[1];
    const [mx] = BODIES[r.id].mouth;
    if (a.pose.stride > 1.2 && a.lift < 12 && !a.hidden) every("dust", 22, -22, 4);
    else if (a.pose.stride > 0.5 && a.lift < 12 && !a.hidden) every("dust", 4, -18, 3);
    if (!m) return;
    switch (m.id) {
      case "fire": every("smoke", 16, -30, 90); every("ember", 26, -24, 60); break;
      case "cry": every("tear", 24, 20, top - 18); break;
      case "love": case "hug": every("heart", 5, 10, top + 6); break;
      case "dance": every("note", 5, 0, top + 14); break;
      case "sing": every("note", 7, mx + 18, top); break;
      case "sleep": every("zzz", 2, -60, 46); break;
      case "angry": every("steam", 16, 6, top); break;
      case "scared": case "chasedBy": every("sweat", 16, 0, top - 6); break;
      case "tired": every("sweat", 8, 0, top - 10); break;
      case "fart": every("gas", 34, -30, 40); break;
      case "ride": every("dust", 26, -40, 0 - a.lift); break;
      case "boost": case "lead": case "overtake": every("ember", 7, -26, 14); break;
      case "stuck": every("mud", 12, 10, 10); break;
      case "zap": every(t < 0.5 ? "spark" : "smoke", t < 0.5 ? 60 : 14, 0, 70); break;
      case "explode": every("smoke", 26, 0, 50); break;
      case "eat": if (t < 1.1) every("crumb", 22, mx + 18, top - 40); break;
      case "ufo": every("spark", 14, 0, 40); break;
      case "teleport": every("spark", 50, 0, 55); break;
      case "eatenBy": every("star", 3, 0, 110); break;
      case "celebrate": every("confetti", 14, 0, top + 20); break;
      case "drop": if (t > 0.24 && t < 0.3) every("star", 120, 0, 60); break;
    }
  }

  private rain(dt: number): void {
    const { w, cam } = this.view;
    const due = (this.emit.get("rain") ?? 0) + dt * 60;
    const n = Math.floor(due);
    this.emit.set("rain", due - n);
    for (let i = 0; i < n; i++) this.particles.add("confetti", cam + Math.random() * w, this.view.h * 0.12, 1);
  }

  private playMoments(moments: Moment[], tick: number): void {
    for (let i = moments.length - 1; i >= 0; i--) {
      const m = moments[i];
      if (tick - m.tick > 45) break;
      const key = `${m.type}:${m.who}:${m.other}:${m.thing}`;
      const last = this.played.get(key);
      // A rewind replays the same moment a few ticks off; it still only counts once.
      if (last !== undefined && Math.abs(last - m.tick) < 60) continue;
      this.played.set(key, m.tick);
      this.onMoment?.(m);
      this.burst(m);
    }
  }

  private burst(m: Moment): void {
    this.shake = Math.max(this.shake, SHAKES[m.type] ?? 0);
    if (m.who === undefined || m.who < 0) return;
    if (m.type !== "finish") {
      this.highlight(m.who);
      this.camera.name(m.who);
    }
    if (m.type !== "finish" && m.tick === this.ownTick) {
      this.ownTick = -1;
      if (!this.still) {
        this.camera.punch(m.who);
        this.shake = Math.max(this.shake, 5);
      }
    }
    const place = (id: number) => {
      const spot = this.lane(id);
      return { x: this.shown[id] * this.view.ppu + spot.x, y: spot.y, scale: spot.scale };
    };
    const { x, y, scale } = place(m.who);
    const text = m.type === "drop" ? null : COMIC[m.type];
    const size = clamp(scale, 0.75, 1.3);
    if (text) this.particles.word(text, x + 46 * scale, y - 152 * scale, size, m.type === "explode" || m.type === "angry" ? TOMATO : SUN);
    if (m.type === "trip" || m.type === "tripOver" || m.type === "kick") this.particles.add("star", x + 60 * scale, y - 30 * scale, scale, 6);
    if (m.type === "explode") { this.particles.add("smoke", x, y - 50 * scale, scale * 1.6, 12); this.particles.add("ember", x, y - 50 * scale, scale * 1.5, 18); }
    if (m.type === "teleport" || m.type === "become") this.particles.add("smoke", x, y - 50 * scale, scale * 1.3, 9);
    if (m.type === "drop") {
      setTimeout(() => {
        const p = place(m.who!);
        this.particles.word("CRUNCH!", p.x + 46 * p.scale, p.y - 150 * p.scale, size, TOMATO);
        this.particles.add("dust", p.x, p.y, p.scale * 1.3, 14);
        this.shake = Math.max(this.shake, 11);
      }, 240);
    }
    if (m.type === "finish") this.particles.add("confetti", x, y - 80 * scale, 1.2, 40);
  }

  // ---------- labels, progress strip and podium ----------

  /** Where every name tag goes this frame. */
  private tags(acts: Act[]): Tag[] {
    const { c, view: v } = this;
    const tags = this.sim.state.racers.map((r): Tag => {
      const a = acts[r.id];
      const spot = this.lane(r.id + a.lane);
      const standing = -BODIES[r.id].top[1] * a.sy;
      // Lying down, a runner is only about as tall as they are thick, and their middle is off to one side of their
      // feet. Spinning about their middle, they still reach up.
      const lying = a.pivot === 0 ? ease((Math.abs(a.angle) - 0.6) / 0.8) : 0;
      const tall = a.pivot === 0 ? standing + (LYING * a.sx - standing) * lying : standing * (Math.abs(a.angle) > 1 ? 0.62 : 1);
      const middle = (standing / 2) * Math.sin(a.angle) * lying;
      const x = (this.shown[r.id] + a.along) * v.ppu - v.cam + spot.x + (a.dx + middle) * spot.scale;
      const loud = clamp(this.glow[r.id] / 0.4, 0, 1);
      const size = clamp(12 * spot.scale, 9, 15) * (1 + loud * 0.4);
      c.font = `${size}px "Dela Gothic One"`;
      const y = spot.y - (Math.max(tall, 40) + Math.max(a.lift, 0) + 20) * spot.scale;
      return { id: r.id, x, y, w: c.measureText(RACERS[r.id].name).width + size, size, loud, off: x < -20 || x > v.w + 20, face: spot.y - 24 };
    });
    // Faces of runners off the same edge in next-door lanes would cover each other: stack them a face apart,
    // each group centred where its lanes are, but never down behind the desk or up into the header.
    const lowest = this.lane(5).y - 24;
    const highest = Math.min(lowest, Math.max(v.top - 40, 64));
    const group = (members: Tag[]) => {
      const gap = Math.min(FACE_GAP, (lowest - highest) / Math.max(1, members.length - 1));
      const middle = members.reduce((sum, t) => sum + t.face, 0) / members.length;
      return { members, gap, top: clamp(middle - ((members.length - 1) * gap) / 2, highest, lowest - (members.length - 1) * gap) };
    };
    for (const ahead of [false, true]) {
      const groups: ReturnType<typeof group>[] = [];
      for (const tag of tags.filter((t) => t.off && t.x > v.w === ahead).sort((a, b) => a.face - b.face)) {
        groups.push(group([tag]));
        while (groups.length > 1) {
          const [p, q] = groups.slice(-2);
          if (q.top - (p.top + (p.members.length - 1) * p.gap) >= FACE_GAP) break;
          groups.splice(-2, 2, group([...p.members, ...q.members]));
        }
      }
      for (const { members, top, gap } of groups) members.forEach((tag, i) => (tag.face = top + i * gap));
    }
    // Runners side by side in next-door lanes, like everyone on the slanted start line, would have one
    // name printed over the other: slide each pair apart just far enough.
    const shown = tags.filter((t) => !t.off).sort((a, b) => a.x - b.x || b.id - a.id);
    for (let pass = 0; pass < 4; pass++) {
      for (let i = 0; i < shown.length; i++) {
        for (let j = i + 1; j < shown.length; j++) {
          const [p, q] = [shown[i], shown[j]];
          if (Math.abs(p.y - q.y) >= (p.size + q.size) * 0.8 + 2) continue;
          const overlap = (p.w + q.w) / 2 + 4 - (q.x - p.x);
          if (overlap <= 0) continue;
          p.x -= overlap / 2;
          q.x += overlap / 2;
        }
      }
    }
    return tags;
  }

  private drawTag(tag: Tag): void {
    const { c, view: v } = this;
    const { x, y, size, w, loud } = tag;
    if (tag.off) {
      // Somebody dropped off the screen: show who, and which way.
      const ahead = x > v.w;
      const bx = ahead ? v.w - 30 : 30;
      const by = tag.face;
      c.fillStyle = INK;
      c.beginPath();
      c.arc(bx, by, 21, 0, 7);
      c.moveTo(bx + (ahead ? 30 : -30), by);
      c.lineTo(bx + (ahead ? 16 : -16), by - 11);
      c.lineTo(bx + (ahead ? 16 : -16), by + 11);
      c.fill();
      c.drawImage(this.face(tag.id), bx - 18, by - 18, 36, 36);
      return;
    }
    c.font = `${size}px "Dela Gothic One"`;
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.fillStyle = loud > 0.5 ? SUN : "rgba(27,20,49,.86)";
    c.beginPath();
    c.roundRect(x - w / 2, y - size * 0.8, w, size * 1.6, size * 0.6);
    c.fill();
    c.fillStyle = loud > 0.5 ? INK : CREAM;
    c.fillText(RACERS[tag.id].name, x, y + 1);
  }

  /** A round portrait, painted once. */
  face(id: number): HTMLCanvasElement {
    this.faces ??= RACERS.map((r) => {
      const size = 160;
      const out = document.createElement("canvas");
      out.width = out.height = size;
      const c = out.getContext("2d")!;
      c.beginPath();
      c.arc(size / 2, size / 2, size / 2 - 5, 0, 7);
      c.fillStyle = ["#FFE0B0", "#E3C4FA", "#FFF0C0", "#CFE0FF", "#FFD0C4", "#C6F3E4"][r.id]!;
      c.fill();
      c.save();
      c.clip();
      const { x, y, zoom } = BODIES[r.id].face;
      c.translate(size / 2, size / 2);
      c.scale(zoom * 2.5, zoom * 2.5);
      c.translate(-x, -y);
      BODIES[r.id].draw(new Pen(c), CALM);
      c.restore();
      c.beginPath();
      c.arc(size / 2, size / 2, size / 2 - 6, 0, 7);
      c.lineWidth = 11;
      c.strokeStyle = INK;
      c.stroke();
      return out;
    });
    return this.faces[id];
  }

  private drawStrip(raceMs: number): void {
    const { c, view: v } = this;
    const tall = v.h > v.w * 1.1;
    // Held sideways the caption takes the row under the header, so the strip shares the header,
    // between the logo and the buttons (with room for the eye that counts who is watching).
    const short = v.h <= 480;
    const small = v.w < 720 && !short;
    const x0 = small ? 34 : Math.max(170, v.w * 0.3);
    // The header buttons fit in 300 px, as src/ui/Track.tsx keeps them, and in 240 on a low screen, which only
    // shows their icons; the flag and the leader's face stick out 20. A strip too short to read still runs forwards.
    const x1 = Math.max(x0 + 48, small ? v.w - 40 : Math.min(v.w * 0.7, v.w - (short ? 280 : 340)));
    const y = short ? 30 : small ? (tall ? 84 : 66) : 40;
    const size = v.w < 720 ? 27 : 34;
    c.strokeStyle = INK;
    c.lineCap = "round";
    c.lineWidth = 14;
    c.beginPath();
    c.moveTo(x0, y);
    c.lineTo(x1, y);
    c.stroke();
    c.strokeStyle = CREAM;
    c.lineWidth = 6;
    c.stroke();
    const k = 5;
    for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) {
      c.fillStyle = (i + j) % 2 ? INK : CREAM;
      c.fillRect(x1 + 4 + j * k, y - 2 * k + i * k, k, k);
    }
    const order = standings(this.sim.state);
    for (const id of [...order].reverse()) {
      const u = raceMs < 0 ? 0 : clamp(this.shown[id] / TRACK_LENGTH, 0, 1);
      const s = size * (id === order[0] ? 1.18 : 1);
      c.drawImage(this.face(id), x0 + (x1 - x0) * u - s / 2, y - s / 2, s, s);
    }
  }

  private drawPodium(): void {
    const { c, pen: p, view: v } = this;
    const { finishers, since: at } = this.podium!;
    const t = (performance.now() - at) / 1000;
    c.fillStyle = `rgba(27,20,49,${0.82 * ease(t / 0.4)})`;
    c.fillRect(0, 0, v.w, v.h);
    // The tall variant in src/index.css, max-aspect-ratio 5/4, which counts the edge in.
    const tall = v.h * 5 >= v.w * 4;
    const unit = Math.min(v.w / 460, (v.h * (tall ? 0.4 : 0.62)) / 330);
    const floor = v.h * (tall ? 0.585 : 0.74);
    const cx = tall ? v.w / 2 : v.w * 0.31;
    c.save();
    c.translate(cx, floor);
    c.scale(unit, unit);
    c.fillStyle = "#2C2158";
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 + t * 0.2;
      c.beginPath();
      c.moveTo(0, -190);
      c.lineTo(Math.cos(a) * 270, -190 + Math.sin(a) * 270);
      c.lineTo(Math.cos(a + 0.26) * 270, -190 + Math.sin(a + 0.26) * 270);
      c.globalAlpha = 0.55 * ease(t / 0.5);
      c.fill();
    }
    c.globalAlpha = 1;
    const spots: [place: number, x: number, h: number, color: string][] = [[2, 140, 52, "#E9925A"], [1, -140, 84, "#C9D3E6"], [0, 0, 128, SUN]];
    for (const [place, x, h, color] of spots) {
      const who = finishers[place];
      if (who === undefined) continue;
      const u = spring((t - 0.25 - (2 - place) * 0.28) / 0.6);
      if (t < 0.25 + (2 - place) * 0.28) continue;
      const top = -h * u;
      p.edge = CREAM;
      for (const halo of [true, false]) {
        p.halo = halo;
        p.blob(box(x - 66, top, 132, h * u + 12, 6), color);
      }
      c.fillStyle = INK;
      c.font = '42px "Dela Gothic One"';
      c.textAlign = "center";
      c.textBaseline = "middle";
      if (h * u > 40) c.fillText(String(place + 1), x, top + Math.min(44, h * 0.5));
      const pose: Pose = place === 0
        ? { t, phase: 0, stride: 0, air: false, arms: "up", eyes: "happy", mouth: "open" }
        : { t: t + place, phase: 0, stride: 0, air: false, arms: place === 1 ? "up" : "down", eyes: place === 1 ? "open" : "side", mouth: place === 1 ? "open" : "flat" };
      const hop = place === 0 ? Math.abs(Math.sin(t * 5)) * 17 : 0;
      c.save();
      c.translate(x - (who === 0 ? 14 : 0), top - 4 - hop);
      const k = place === 0 ? 1.28 : 1;
      c.scale(k, k);
      p.halo = true;
      p.number = place + 1;
      BODIES[who].draw(p, pose);
      p.halo = false;
      BODIES[who].draw(p, pose);
      p.number = null;
      c.restore();
    }
    c.restore();
    if (t < 4 && Math.random() < 0.5) this.particles.add("confetti", v.cam + cx + (Math.random() - 0.5) * v.w * 0.5, v.h * 0.1, 1.2, 2);
    this.particles.draw(c, v.cam);
  }
}

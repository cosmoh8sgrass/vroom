import { TRACK_LENGTH, type Status } from "../../shared/sim";
import { CREAM, INK, MINT, SKY, SUN, TOMATO, type Ctx } from "./rig";

export interface View {
  w: number;
  h: number;
  /** Camera left edge in world pixels. */
  cam: number;
  /** Pixels per track unit. */
  ppu: number;
  /** Track edges on screen. */
  top: number;
  bottom: number;
  /** How far the start line leans: pixels sideways for each pixel down. */
  slant: number;
  /** Seconds, for anything that moves on its own. */
  t: number;
}

const PLUM = "#3A2A63";
const PLUM_DARK = "#2F2153";
const STAND = "#4B3784";

const BOARDS: [text: string, ground: string, ink: string][] = [
  ["SAY IT. IT HAPPENS.", CREAM, INK],
  ["BUTTER: OFFICIAL HAT OF TOAST", SUN, INK],
  ["KEVIN & KEVIN ACCOUNTING", MINT, INK],
  ["PIGEON AIR: WE GO WHERE WE LIKE", SKY, INK],
  ["GRANDMA'S KNITWEAR. WEAR IT.", TOMATO, CREAM],
  ["CRAB INSURANCE: SIDEWAYS COVER", CREAM, TOMATO],
  ["MOOSE CROSSING NEXT 1000", INK, SUN],
  ["THIS BOARD COULD BE AN EMAIL", "#B06BE0", CREAM],
];

const loop = (n: number, m: number) => ((n % m) + m) % m;

/** Rows of fans, painted once and slid along after that. */
function paintCrowd(dpr: number, rowHeight: number, seed: number): HTMLCanvasElement {
  const c = document.createElement("canvas");
  const width = 900;
  c.width = width * dpr;
  c.height = rowHeight * 1.7 * dpr;
  const g = c.getContext("2d")!;
  g.scale(dpr, dpr);
  let s = seed;
  const random = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const colors = ["#FF8A5C", SUN, SKY, MINT, CREAM, "#B06BE0", "#FF7C93", TOMATO, "#8FB6FF"];
  const step = rowHeight * 0.74;
  const count = Math.floor(width / step);
  for (let i = 0; i < count; i++) {
    const x = (i + 0.5) * (width / count) + (random() - 0.5) * step * 0.25;
    const y = rowHeight * (0.72 + random() * 0.14);
    const r = rowHeight * (0.23 + random() * 0.05);
    const shirt = colors[Math.floor(random() * colors.length)];
    const skin = ["#F6C199", "#C98A5B", "#8D5A3B", "#FFDCC0", "#9BD27A", "#E9A452"][Math.floor(random() * 6)];
    g.fillStyle = shirt;
    g.beginPath();
    g.roundRect(x - r * 1.15, y + r * 0.7, r * 2.3, rowHeight, r * 0.8);
    g.fill();
    if (random() < 0.3) {
      g.strokeStyle = shirt;
      g.lineWidth = r * 0.62;
      g.lineCap = "round";
      g.beginPath();
      g.moveTo(x - r, y + r); g.lineTo(x - r * 1.5, y - r * 1.2);
      g.moveTo(x + r, y + r); g.lineTo(x + r * 1.5, y - r * 1.2);
      g.stroke();
    }
    g.fillStyle = skin;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
    const hair = random();
    if (hair < 0.75) {
      g.fillStyle = hair < 0.2 ? TOMATO : hair < 0.5 ? INK : "#6A4126";
      g.beginPath();
      g.arc(x, y - r * 0.12, r * 1.04, Math.PI, Math.PI * 2);
      g.fill();
      if (hair < 0.2) g.fillRect(x, y - r * 0.3, r * 1.6, r * 0.26);
    }
    g.fillStyle = INK;
    g.beginPath();
    g.arc(x - r * 0.3, y + r * 0.12, r * 0.12, 0, 7);
    g.arc(x + r * 0.36, y + r * 0.12, r * 0.12, 0, 7);
    g.fill();
  }
  return c;
}

export class Scenery {
  private rows: HTMLCanvasElement[] = [];
  private rowHeight = 0;
  private dpr = 1;
  /** 0 to 1: how excited the stands are. */
  cheer = 0;

  resize(rowHeight: number, dpr: number): void {
    if (Math.abs(rowHeight - this.rowHeight) < 1 && dpr === this.dpr) return;
    this.rowHeight = rowHeight;
    this.dpr = dpr;
    this.rows = [11, 29, 47, 71].map((seed) => paintCrowd(dpr, rowHeight, seed));
  }

  back(c: Ctx, v: View, world: Status[]): void {
    const on = (id: string) => world.some((w) => w.id === id);
    const gloom = on("storm") ? 0.75 : on("rain") ? 0.5 : 0;
    const dark = on("night") || on("disco");
    const sky = dark ? "#231A47" : on("snow") ? "#BFE3F5" : gloom ? "#8D8FB5" : on("lava") ? "#FF8A2B" : SUN;
    const ray = dark ? "#2C2158" : on("snow") ? "#D3EEFA" : gloom ? "#989ABF" : on("lava") ? "#FF9C45" : "#FFD257";
    c.fillStyle = sky;
    c.fillRect(0, 0, v.w, v.h);

    // Sunburst behind the stands.
    const sx = v.w * 0.72 - v.cam * 0.012;
    const sy = v.top * 0.52;
    c.fillStyle = ray;
    const reach = Math.hypot(v.w, v.h);
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2 + v.t * 0.03;
      c.beginPath();
      c.moveTo(sx, sy);
      c.lineTo(sx + Math.cos(a) * reach, sy + Math.sin(a) * reach);
      c.lineTo(sx + Math.cos(a + 0.224) * reach, sy + Math.sin(a + 0.224) * reach);
      c.fill();
    }
    c.fillStyle = dark ? CREAM : gloom ? "#C9CBE0" : "#FFF3D6";
    c.beginPath();
    c.arc(sx, sy, v.top * 0.2, 0, Math.PI * 2);
    c.fill();
    if (dark) {
      c.fillStyle = "#EAD2A8";
      for (const [dx, dy, r] of [[-0.06, -0.04, 0.035], [0.07, 0.05, 0.05], [0.01, 0.1, 0.02]] as const) {
        c.beginPath();
        c.arc(sx + dx * v.top, sy + dy * v.top, r * v.top, 0, 7);
        c.fill();
      }
      c.fillStyle = CREAM;
      for (let i = 0; i < 46; i++) {
        const x = loop(i * 331.7 - v.cam * 0.02, v.w);
        const y = loop(i * 97.3, v.top * 0.62);
        const r = 1 + (i % 3) * 0.6 * (0.6 + 0.4 * Math.sin(v.t * 3 + i));
        c.fillRect(x, y, r * 1.6, r * 1.6);
      }
    }
    this.clouds(c, v, gloom > 0 || on("wind"));
    this.blimp(c, v);
    this.stands(c, v, dark);
  }

  private clouds(c: Ctx, v: View, many: boolean): void {
    c.fillStyle = many ? "#C3C5DD" : "#FFF3D6";
    const n = many ? 7 : 4;
    for (let i = 0; i < n; i++) {
      const span = v.w + 360;
      const x = loop(i * (span / n) + 90 - v.cam * 0.05 - v.t * 9, span) - 180;
      const y = v.top * (0.1 + ((i * 37) % 23) / 100);
      const s = v.top * (0.05 + (i % 3) * 0.013);
      c.beginPath();
      c.arc(x, y, s, 0, 7);
      c.arc(x + s * 1.2, y - s * 0.5, s * 1.2, 0, 7);
      c.arc(x + s * 2.5, y, s * 0.95, 0, 7);
      c.roundRect(x - s, y, s * 4.4, s * 0.95, s * 0.5);
      c.fill();
    }
  }

  private blimp(c: Ctx, v: View): void {
    // On a phone the progress strip needs that piece of sky.
    if (v.w < 720) return;
    const s = v.top / 330;
    const span = v.w + 420 * s;
    const x = loop(v.w * 0.92 + v.t * 11 - v.cam * 0.04, span) - 210 * s;
    const y = v.top * 0.3 + Math.sin(v.t * 0.9) * 6 * s;
    c.save();
    c.translate(x, y);
    c.scale(s, s);
    c.lineWidth = 5;
    c.strokeStyle = INK;
    c.lineJoin = "round";
    const shape = (fill: string, draw: () => void) => { c.beginPath(); draw(); c.stroke(); c.fillStyle = fill; c.fill(); };
    shape(SKY, () => { c.moveTo(-82, 0); c.lineTo(-122, -32); c.lineTo(-112, 0); c.lineTo(-122, 32); c.closePath(); });
    shape(CREAM, () => c.roundRect(-20, 30, 44, 17, 6));
    shape(TOMATO, () => c.ellipse(0, 0, 104, 37, 0, 0, Math.PI * 2));
    c.fillStyle = CREAM;
    c.font = '25px "Dela Gothic One"';
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.fillText("GO KEVIN", 2, 2);
    c.restore();
  }

  private stands(c: Ctx, v: View, dark: boolean): void {
    const h = this.rowHeight;
    const rows = this.rows.length;
    const boards = h * 1.15;
    const top = v.top - boards - h * rows * 0.78;
    // Roof posts and bunting.
    c.fillStyle = STAND;
    c.fillRect(0, top - h * 0.1, v.w, v.top - top);
    for (let i = 0; i < rows; i++) {
      const row = this.rows[i];
      const depth = 0.3 + i * 0.05;
      const w = 900;
      const jump = Math.abs(Math.sin(v.t * (2.2 + this.cheer * 7) + i * 1.7)) * h * (0.05 + this.cheer * 0.34);
      const y = top + i * h * 0.78 - jump;
      c.fillStyle = i % 2 ? "#44327A" : STAND;
      c.fillRect(0, top + i * h * 0.78 + h * 0.5, v.w, h);
      for (let x = -loop(v.cam * depth + i * 210, w); x < v.w; x += w) c.drawImage(row, x, y, w, h * 1.7);
    }
    if (dark) {
      c.fillStyle = "rgba(20,12,48,.5)";
      c.fillRect(0, top - h * 0.5, v.w, v.top - top);
    }
    this.bunting(c, v, top - h * 0.12, h);
    this.boards(c, v, boards);
  }

  private bunting(c: Ctx, v: View, y: number, h: number): void {
    const gap = h * 5.4;
    const flags = 7;
    const colors = [TOMATO, CREAM, SKY, MINT, "#B06BE0"];
    for (let x = -loop(v.cam * 0.3, gap); x < v.w + gap; x += gap) {
      c.strokeStyle = INK;
      c.lineWidth = 2.5;
      c.beginPath();
      c.moveTo(x, y);
      c.quadraticCurveTo(x + gap / 2, y + h * 0.9, x + gap, y);
      c.stroke();
      for (let i = 0; i < flags; i++) {
        const u = (i + 0.5) / flags;
        const fx = x + gap * u;
        const fy = y + h * 0.9 * 2 * u * (1 - u);
        const sway = Math.sin(v.t * 4 + fx * 0.02) * h * 0.06;
        c.fillStyle = colors[i % colors.length]!;
        c.beginPath();
        c.moveTo(fx - h * 0.2, fy);
        c.lineTo(fx + h * 0.2, fy);
        c.lineTo(fx + sway, fy + h * 0.46);
        c.fill();
      }
    }
  }

  private boards(c: Ctx, v: View, h: number): void {
    const y = v.top - h;
    const size = h * 0.42;
    c.font = `${size}px "Dela Gothic One"`;
    c.textAlign = "center";
    c.textBaseline = "middle";
    const wide = size * 21;
    const from = Math.floor(v.cam / wide);
    for (let i = from; (i * wide) - v.cam < v.w; i++) {
      const [text, ground, ink] = BOARDS[loop(i, BOARDS.length)];
      const x = i * wide - v.cam;
      c.fillStyle = ground;
      c.fillRect(x, y, wide - 4, h);
      c.fillStyle = ink;
      c.fillText(text, x + wide / 2, y + h * 0.53, wide * 0.9);
    }
    c.fillStyle = INK;
    c.fillRect(0, y - 4, v.w, 4);
    c.fillRect(0, v.top - 4, v.w, 5);
  }

  track(c: Ctx, v: View, world: Status[]): void {
    const lane = (v.bottom - v.top) / 6;
    const hot = world.some((w) => w.id === "lava");
    const snow = world.some((w) => w.id === "snow");
    for (let i = 0; i < 6; i++) {
      c.fillStyle = hot ? (i % 2 ? "#E8471F" : TOMATO) : snow ? (i % 2 ? "#DDF1FA" : "#EEF9FF") : i % 2 ? PLUM : PLUM_DARK;
      c.fillRect(0, v.top + i * lane, v.w, lane + 1);
    }
    if (hot) {
      c.fillStyle = SUN;
      for (let i = 0; i < 40; i++) {
        const x = loop(i * 173 - v.cam, v.w + 80) - 40;
        const y = v.top + loop(i * 61, v.bottom - v.top);
        const r = (5 + (i % 5) * 3) * (0.6 + 0.4 * Math.sin(v.t * 4 + i));
        c.beginPath();
        c.ellipse(x, y, r * 1.8, r * 0.6, 0, 0, 7);
        c.fill();
      }
    }
    // Lane lines and flecks slide with the world, which is what sells the speed.
    c.fillStyle = hot ? "#FFD257" : snow ? "#B5D9EA" : "rgba(255,233,199,.5)";
    const dash = 74;
    for (let i = 1; i < 6; i++) {
      const y = v.top + i * lane;
      for (let x = -loop(v.cam, dash); x < v.w; x += dash) c.fillRect(x, y - 1.5, dash * 0.55, 3);
    }
    c.fillStyle = hot ? "rgba(255,255,255,.22)" : snow ? "rgba(120,170,200,.3)" : "rgba(255,233,199,.1)";
    for (let i = 0; i < 70; i++) {
      const x = loop(i * 211.3 - v.cam, v.w + 60) - 30;
      const y = v.top + loop(i * 47.9, v.bottom - v.top - 6) + 3;
      c.fillRect(x, y, 10 + (i % 4) * 9, 3);
    }
    c.save();
    // Painted on the ground, so it leans the same way the start line does.
    c.transform(1, 0, -v.slant, 1, (v.slant * (v.top + v.bottom)) / 2, 0);
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.fillStyle = snow ? "rgba(58,42,99,.2)" : "rgba(255,233,199,.17)";
    c.font = `${lane * 1.9}px "Dela Gothic One"`;
    for (let d = 100; d < TRACK_LENGTH; d += 100) {
      const x = d * v.ppu - v.cam;
      if (x > -300 && x < v.w + 300) c.fillText(`${TRACK_LENGTH - d}`, x, (v.top + v.bottom) / 2 + lane * 0.1);
    }
    this.checks(c, v, 0, 2);
    this.checks(c, v, TRACK_LENGTH, 3);
    c.restore();
  }

  private checks(c: Ctx, v: View, at: number, columns: number): void {
    const size = (v.bottom - v.top) / 18;
    const x0 = at * v.ppu - v.cam;
    if (x0 < -400 || x0 > v.w + 400) return;
    for (let i = 0; i < 18; i++) {
      for (let j = 0; j < columns; j++) {
        c.fillStyle = (i + j) % 2 ? INK : CREAM;
        c.fillRect(x0 + j * size, v.top + i * size, size + 0.5, size + 0.5);
      }
    }
  }

  /** The finish arch stands in front of the back lanes, so it is drawn after them. */
  arch(c: Ctx, v: View): void {
    const x = TRACK_LENGTH * v.ppu - v.cam + ((v.bottom - v.top) / 2) * v.slant;
    if (x < -400 || x > v.w + 400) return;
    const lane = (v.bottom - v.top) / 6;
    const size = lane * 0.5;
    const high = v.top - lane * 3.3;
    const wide = lane * 5.4;
    c.save();
    c.translate(x + size * 1.5, 0);
    c.strokeStyle = INK;
    c.lineWidth = 5;
    c.fillStyle = TOMATO;
    c.beginPath();
    c.rect(-wide / 2, high + size * 3, size * 0.7, v.top - high - size * 2.6);
    c.rect(wide / 2 - size * 0.7, high + size * 3, size * 0.7, v.top - high - size * 2.6);
    c.stroke();
    c.fill();
    c.beginPath();
    c.roundRect(-wide / 2 - size * 0.6, high, wide + size * 1.2, size * 3.2, 8);
    c.stroke();
    c.fillStyle = CREAM;
    c.fill();
    c.save();
    c.clip();
    const k = size * 0.42;
    for (let i = 0; i < (wide + size * 1.2) / k + 1; i++) {
      for (const row of [0, 1]) {
        if ((i + row) % 2) continue;
        c.fillStyle = INK;
        c.fillRect(-wide / 2 - size * 0.6 + i * k, high + row * k, k, k);
        c.fillRect(-wide / 2 - size * 0.6 + i * k, high + size * 3.2 - (row + 1) * k, k, k);
      }
    }
    c.restore();
    c.fillStyle = TOMATO;
    c.font = `${size * 1.35}px "Dela Gothic One"`;
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.fillText("FINISH", 0, high + size * 1.68);
    c.restore();
  }

  /** Grass in front of the track, then the weather over everything. calm: the viewer asked for less motion. */
  front(c: Ctx, v: View, world: Status[], now: number, calm: boolean): void {
    const age = (id: string) => { const w = world.find((s) => s.id === id); return w ? { in: (now - w.from) / 30, out: (w.until - now) / 30 } : null; };
    const fade = (a: { in: number; out: number }, secs = 0.5) => Math.max(0, Math.min(1, a.in / secs, a.out / secs));
    const snow = age("snow");
    const grass = snow ? "#F7FDFF" : age("lava") ? "#5A1B2E" : "#2FA58A";
    c.fillStyle = grass;
    c.fillRect(0, v.bottom, v.w, v.h - v.bottom);
    c.fillStyle = snow ? "#DDF1FA" : age("lava") ? "#3C1126" : "#278F79";
    const tuft = 46;
    for (let x = -loop(v.cam * 1.25, tuft); x < v.w + tuft; x += tuft) {
      c.beginPath();
      c.moveTo(x, v.bottom + 2);
      c.lineTo(x + 5, v.bottom - 12);
      c.lineTo(x + 11, v.bottom - 2);
      c.lineTo(x + 18, v.bottom - 15);
      c.lineTo(x + 25, v.bottom + 2);
      c.fill();
    }
    c.fillStyle = INK;
    c.globalAlpha = 0.18;
    c.fillRect(0, v.bottom, v.w, 4);
    c.globalAlpha = 1;

    const rain = age("rain") ?? age("storm");
    if (rain) {
      c.strokeStyle = `rgba(190,225,255,${0.65 * fade(rain)})`;
      c.lineWidth = 2.5;
      c.beginPath();
      for (let i = 0; i < 130; i++) {
        const x = loop(i * 97.1 - v.t * 420 - v.cam * 0.6, v.w + 80) - 40;
        const y = loop(i * 53.7 + v.t * 1350, v.h + 60) - 30;
        c.moveTo(x, y);
        c.lineTo(x - 9, y + 30);
      }
      c.stroke();
    }
    const storm = age("storm");
    // Anybody on the track can start a storm, so its flashes must not reach someone who asked for calm.
    if (storm && !calm && loop(storm.in, 2.3) < 0.13) {
      c.fillStyle = "rgba(255,255,255,.55)";
      c.fillRect(0, 0, v.w, v.h);
    }
    if (snow) {
      c.fillStyle = `rgba(255,255,255,${0.95 * fade(snow)})`;
      for (let i = 0; i < 120; i++) {
        const x = loop(i * 89.3 + Math.sin(v.t * 1.4 + i) * 22 - v.cam * 0.7, v.w + 30) - 15;
        const y = loop(i * 61.9 + v.t * (70 + (i % 5) * 22), v.h + 20) - 10;
        c.beginPath();
        c.arc(x, y, 2 + (i % 4) * 1.3, 0, 7);
        c.fill();
      }
    }
    const wind = age("wind");
    if (wind) {
      c.strokeStyle = `rgba(255,255,255,${0.7 * fade(wind)})`;
      c.lineWidth = 4;
      for (let i = 0; i < 16; i++) {
        const x = loop(i * 263 + v.t * 1500, v.w + 500) - 400;
        const y = v.top * 0.4 + loop(i * 71, v.bottom - v.top * 0.4);
        c.beginPath();
        c.moveTo(x, y);
        c.quadraticCurveTo(x + 130, y - 12, x + 220 + (i % 3) * 60, y + 4);
        c.stroke();
      }
    }
    const fog = age("fog");
    if (fog) {
      for (let i = 0; i < 9; i++) {
        const x = loop(i * 227 + v.t * 26 * (i % 2 ? 1 : -1) - v.cam * 0.4, v.w + 600) - 300;
        const y = v.top * 0.75 + ((i * 71) % 100) / 100 * (v.bottom - v.top * 0.75);
        const g = c.createRadialGradient(x, y, 10, x, y, 270);
        g.addColorStop(0, `rgba(255,248,234,${0.82 * fade(fog, 1)})`);
        g.addColorStop(1, "rgba(255,248,234,0)");
        c.fillStyle = g;
        c.fillRect(x - 280, y - 280, 560, 560);
      }
    }
    const night = age("night");
    if (night) {
      c.fillStyle = `rgba(16,9,44,${0.42 * fade(night)})`;
      c.fillRect(0, 0, v.w, v.h);
    }
    const disco = age("disco");
    if (disco) this.disco(c, v, fade(disco));
    const slow = age("slowmo");
    if (slow) {
      const bar = v.h * 0.085 * fade(slow, 0.35);
      c.fillStyle = INK;
      c.fillRect(0, 0, v.w, bar);
      c.fillStyle = `rgba(76,195,255,${0.14 * fade(slow)})`;
      c.fillRect(0, 0, v.w, v.h);
    }
  }

  private disco(c: Ctx, v: View, strength: number): void {
    c.save();
    c.fillStyle = `rgba(16,9,44,${0.35 * strength})`;
    c.fillRect(0, 0, v.w, v.h);
    const bx = v.w / 2;
    const by = v.top * 0.36;
    c.globalCompositeOperation = "screen";
    const colors = ["#FF4B2B", "#4CC3FF", "#5FE0B0", "#FFC629", "#B06BE0", "#FF7C93"];
    for (let i = 0; i < 12; i++) {
      const a = Math.PI * (0.06 + 0.88 * loop(i / 12 + v.t * 0.07, 1));
      c.globalAlpha = 0.3 * strength;
      c.fillStyle = colors[i % colors.length]!;
      c.beginPath();
      c.moveTo(bx, by);
      c.lineTo(bx + Math.cos(a) * v.w, by + Math.sin(a) * v.w);
      c.lineTo(bx + Math.cos(a + 0.09) * v.w, by + Math.sin(a + 0.09) * v.w);
      c.fill();
    }
    c.globalCompositeOperation = "source-over";
    c.globalAlpha = 1;
    const r = v.top * 0.1;
    const y = by - (1 - strength) * v.top;
    c.strokeStyle = INK;
    c.lineWidth = 5;
    c.beginPath();
    c.moveTo(bx, 0);
    c.lineTo(bx, y);
    c.stroke();
    c.beginPath();
    c.arc(bx, y, r, 0, 7);
    c.stroke();
    c.fillStyle = "#C9D3E6";
    c.fill();
    c.clip();
    const k = r / 3;
    for (let i = -4; i < 4; i++) {
      for (let j = -4; j < 4; j++) {
        c.fillStyle = (i + j + Math.floor(v.t * 6)) % 3 === 0 ? "#fff" : (i + j) % 2 ? "#9FB0D0" : "#DDE6F5";
        c.fillRect(bx + i * k + 1, y + j * k + 1, k - 2, k - 2);
      }
    }
    c.restore();
  }
}

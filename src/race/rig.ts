// Small toolkit for the paper-cut look: every shape gets an ink outline, and
// the whole character gets one cream edge around it, like a die-cut sticker.

export const INK = "#1B1431";
export const CREAM = "#FFE9C7";
export const TOMATO = "#FF4B2B";
export const SUN = "#FFC629";
export const SKY = "#4CC3FF";
export const MINT = "#5FE0B0";

export type Ctx = CanvasRenderingContext2D;
export type Draw = (c: Ctx) => void;

export type Eyes = "open" | "closed" | "happy" | "dizzy" | "heart" | "angry" | "scared" | "sad" | "cross" | "side";
export type Mouth = "smile" | "open" | "yell" | "frown" | "wobble" | "flat" | "grit" | "tongue" | "sing";
export type Arms = "run" | "up" | "flail" | "hold" | "phone" | "forward" | "down";

export interface Pose {
  /** Seconds, for anything that keeps moving while the racer stands still. */
  t: number;
  /** Run cycle in radians. */
  phase: number;
  /** 0 is standing, 1 is a normal run, higher is a panic. */
  stride: number;
  air: boolean;
  arms: Arms;
  eyes: Eyes;
  mouth: Mouth;
}

export class Pen {
  /** First pass: only the cream edge. Second pass: ink and colour. */
  halo = false;
  edge = CREAM;
  /** Paint everything one colour, for lightning flashes and silhouettes. */
  flat: string | null = null;
  /** Worn instead of the runner's own number: their place, on the podium, so the steps and bibs agree. */
  number: number | null = null;
  outline = 3.6;
  border = 4.2;

  constructor(readonly c: Ctx) {
    c.lineJoin = "round";
    c.lineCap = "round";
  }

  /** A closed shape with an outline and a crescent of shade at the lower right. */
  blob(draw: Draw, fill: string, shade = 0.14): void {
    const { c } = this;
    c.beginPath();
    draw(c);
    if (this.halo) {
      c.strokeStyle = this.edge;
      c.lineWidth = 2 * (this.outline + this.border);
      c.stroke();
      return;
    }
    c.strokeStyle = INK;
    c.lineWidth = 2 * this.outline;
    c.stroke();
    c.fillStyle = this.flat ?? fill;
    c.fill();
    if (shade > 0 && !this.flat) {
      c.save();
      c.clip();
      c.beginPath();
      c.rect(-600, -600, 1200, 1200);
      c.translate(-5, -5);
      draw(c);
      c.fillStyle = `rgba(27,20,49,${shade})`;
      c.fill("evenodd");
      c.restore();
    }
  }

  /** A rubber-hose limb: one bent line with an outline. */
  hose(ax: number, ay: number, bx: number, by: number, bend: number, width: number, color: string): void {
    const { c } = this;
    const mx = (ax + bx) / 2;
    const my = (ay + by) / 2;
    const dx = bx - ax;
    const dy = by - ay;
    const len = Math.hypot(dx, dy) || 1;
    const draw = () => {
      c.beginPath();
      c.moveTo(ax, ay);
      c.quadraticCurveTo(mx - (dy / len) * bend * 2, my + (dx / len) * bend * 2, bx, by);
      c.stroke();
    };
    if (this.halo) {
      c.strokeStyle = this.edge;
      c.lineWidth = width + 2 * (this.outline + this.border);
      draw();
      return;
    }
    c.strokeStyle = INK;
    c.lineWidth = width + 2 * this.outline;
    draw();
    c.strokeStyle = this.flat ?? color;
    c.lineWidth = width;
    draw();
  }

  /** Marks on top of a shape. They never add to the cream edge. */
  mark(draw: Draw): void {
    if (this.halo || this.flat) return;
    this.c.save();
    draw(this.c);
    this.c.restore();
  }

  at(x: number, y: number, angle: number, draw: () => void, sx = 1, sy = sx): void {
    const { c } = this;
    c.save();
    c.translate(x, y);
    c.rotate(angle);
    c.scale(sx, sy);
    draw();
    c.restore();
  }
}

export const ellipse = (x: number, y: number, rx: number, ry = rx, angle = 0): Draw => (c) => {
  c.moveTo(x + rx * Math.cos(angle), y + rx * Math.sin(angle));
  c.ellipse(x, y, rx, ry, angle, 0, Math.PI * 2);
};
export const box = (x: number, y: number, w: number, h: number, r: number): Draw => (c) => c.roundRect(x, y, w, h, r);

export interface Foot { x: number; y: number; angle: number }

/** Where a foot is in the run cycle. Feet push backwards on the ground and lift on the way forward. */
export function foot(pose: Pose, side: 0 | 1, reach: number, lift: number): Foot {
  if (pose.air) {
    const kick = Math.sin(pose.t * 9 + side * Math.PI) * 5;
    return { x: -reach * 0.35 + side * 9 + kick, y: -4 - side * 5, angle: 0.5 };
  }
  const a = pose.phase + side * Math.PI;
  const s = Math.min(pose.stride, 1.35);
  if (s < 0.06) return { x: side ? -4 : 3, y: 0, angle: 0 };
  const up = Math.max(0, -Math.sin(a));
  return { x: Math.cos(a) * reach * s, y: -up * lift * s, angle: up * (0.25 - Math.cos(a) * 0.95) * s };
}

/** Where a hand is, measured from its shoulder. */
export function hand(pose: Pose, side: 0 | 1, length: number): { x: number; y: number; bend: number } {
  const a = pose.phase + (side === 0 ? Math.PI : 0);
  switch (pose.arms) {
    case "up":
      return { x: (side ? 7 : -7) + Math.sin(pose.t * 13 + side * 2) * 5, y: -length * 1.05, bend: side ? 5 : -5 };
    case "flail":
      return { x: Math.cos(pose.t * 19 + side * 2.4) * length * 0.75, y: -length * 0.55 + Math.sin(pose.t * 23 + side * 2.4) * length * 0.5, bend: 6 };
    case "hold":
      return { x: 6 + side * 9, y: -length * 0.98, bend: side ? 5 : -5 };
    case "phone":
      return side ? { x: length * 0.5, y: -length * 0.6, bend: 12 } : { x: -3, y: length * 0.85, bend: 4 };
    case "forward":
      return { x: length * 0.98, y: -4 + side * 5, bend: -3 };
    case "down":
      return { x: -2 + side * 4, y: length * 0.92, bend: 3 };
    default: {
      const s = Math.min(pose.stride, 1.3);
      return { x: Math.cos(a) * length * 0.72 * s + 4, y: length * (0.72 - 0.3 * Math.abs(Math.cos(a)) * s), bend: -8 };
    }
  }
}

export function shoe(p: Pen, f: Foot, color: string, size = 1): void {
  p.at(f.x, f.y, f.angle, () => {
    p.blob((c) => {
      c.moveTo(-8, -10);
      c.lineTo(3, -10);
      c.quadraticCurveTo(6, -5, 13, -4);
      c.quadraticCurveTo(17, -3, 16, 1);
      c.lineTo(-9, 1);
      c.closePath();
    }, color);
    p.mark((c) => {
      c.fillStyle = "#fff";
      c.fillRect(-8, -2, 23, 3);
    });
  }, size);
}

/** Two big cartoon eyes. Everything a racer feels shows up here. */
export function eyes(p: Pen, pose: Pose, spots: [x: number, y: number, r: number][], blinkSeed: number, lid: string): void {
  const blink = pose.eyes === "open" && (pose.t * 0.7 + blinkSeed) % 2.6 < 0.09;
  for (const [i, [x, y, r]] of spots.entries()) {
    const kind = blink ? "closed" : pose.eyes;
    if (kind === "closed" || kind === "happy" || kind === "sad") {
      p.mark((c) => {
        c.strokeStyle = INK;
        c.lineWidth = r * 0.42;
        c.beginPath();
        if (kind === "closed") c.arc(x, y - r * 0.2, r * 0.72, 0.15 * Math.PI, 0.85 * Math.PI);
        else if (kind === "happy") c.arc(x, y + r * 0.45, r * 0.75, 1.15 * Math.PI, 1.85 * Math.PI);
        else {
          c.moveTo(x - r * 0.75, y + (i ? -0.35 : 0.35) * r);
          c.quadraticCurveTo(x, y + r * 0.7, x + r * 0.75, y + (i ? 0.35 : -0.35) * r);
        }
        c.stroke();
      });
      continue;
    }
    if (kind === "heart") {
      p.at(x, y, 0, () => p.blob(heart, TOMATO, 0), (r / 10) * (1.1 + Math.sin(pose.t * 11) * 0.12));
      continue;
    }
    const wide = kind === "scared" ? 1.22 : 1;
    const thin = p.outline;
    p.outline = Math.min(thin, r * 0.3);
    p.blob(ellipse(x, y, r * wide * 0.92, r * wide), "#fff", 0);
    p.outline = thin;
    p.mark((c) => {
      c.fillStyle = INK;
      c.strokeStyle = INK;
      c.lineWidth = r * 0.26;
      if (kind === "dizzy") {
        c.beginPath();
        for (let a = 0; a < 13; a += 0.4) c.lineTo(x + Math.cos(a + pose.t * 7) * r * 0.058 * a, y + Math.sin(a + pose.t * 7) * r * 0.058 * a);
        c.stroke();
        return;
      }
      if (kind === "cross") {
        c.lineWidth = r * 0.34;
        c.beginPath();
        c.moveTo(x - r * 0.45, y - r * 0.45);
        c.lineTo(x + r * 0.45, y + r * 0.45);
        c.moveTo(x + r * 0.45, y - r * 0.45);
        c.lineTo(x - r * 0.45, y + r * 0.45);
        c.stroke();
        return;
      }
      const shake = kind === "scared" ? Math.sin(pose.t * 47 + i) * r * 0.1 : 0;
      const look = kind === "side" ? -0.36 : 0.3;
      c.beginPath();
      c.arc(x + r * look + shake, y + r * 0.08, r * (kind === "scared" ? 0.26 : 0.48), 0, Math.PI * 2);
      c.fill();
      c.fillStyle = "#fff";
      c.beginPath();
      c.arc(x + r * (look + 0.16) + shake, y - r * 0.12, r * 0.15, 0, Math.PI * 2);
      c.fill();
      if (kind === "angry") {
        c.beginPath();
        c.ellipse(x, y, r * 0.92, r, 0, 0, Math.PI * 2);
        c.clip();
        c.fillStyle = lid;
        c.beginPath();
        c.moveTo(x - r * 1.4, y - r * 1.5);
        c.lineTo(x + r * 1.4, y - r * 1.5);
        c.lineTo(x + r * 1.4, y + (i ? -0.75 : 0.1) * r);
        c.lineTo(x - r * 1.4, y + (i ? 0.1 : -0.75) * r);
        c.fill();
        c.lineWidth = r * 0.4;
        c.beginPath();
        c.moveTo(x + r * 1.4, y + (i ? -0.75 : 0.1) * r);
        c.lineTo(x - r * 1.4, y + (i ? 0.1 : -0.75) * r);
        c.stroke();
      }
    });
  }
}

export function mouth(p: Pen, pose: Pose, x: number, y: number, w: number): void {
  p.mark((c) => {
    c.strokeStyle = INK;
    c.lineWidth = Math.max(2, w * 0.17);
    c.fillStyle = "#7A1230";
    c.beginPath();
    switch (pose.mouth) {
      case "smile":
        c.arc(x, y - w * 0.45, w * 0.62, 0.16 * Math.PI, 0.84 * Math.PI);
        break;
      case "open":
      case "sing": {
        const h = pose.mouth === "sing" ? w * (0.4 + Math.abs(Math.sin(pose.t * 7)) * 0.4) : w * 0.52;
        c.moveTo(x - w * 0.55, y - w * 0.1);
        c.quadraticCurveTo(x, y + w * 0.05, x + w * 0.55, y - w * 0.1);
        c.quadraticCurveTo(x + w * 0.45, y + h, x, y + h);
        c.quadraticCurveTo(x - w * 0.45, y + h, x - w * 0.55, y - w * 0.1);
        c.fill();
        break;
      }
      case "yell":
        c.ellipse(x, y + w * 0.12, w * 0.42, w * (0.55 + Math.sin(pose.t * 31) * 0.07), 0, 0, Math.PI * 2);
        c.fill();
        break;
      case "frown":
        c.arc(x, y + w * 0.62, w * 0.6, 1.2 * Math.PI, 1.8 * Math.PI);
        break;
      case "wobble":
        for (let i = 0; i <= 8; i++) c.lineTo(x - w * 0.6 + (w * 1.2 * i) / 8, y + Math.sin(i * 1.7 + pose.t * 16) * w * 0.15);
        break;
      case "flat":
        c.moveTo(x - w * 0.42, y);
        c.lineTo(x + w * 0.42, y);
        break;
      case "grit":
        c.fillStyle = "#fff";
        c.roundRect(x - w * 0.55, y - w * 0.22, w * 1.1, w * 0.46, w * 0.16);
        c.fill();
        c.moveTo(x - w * 0.18, y - w * 0.22);
        c.lineTo(x - w * 0.18, y + w * 0.24);
        c.moveTo(x + w * 0.18, y - w * 0.22);
        c.lineTo(x + w * 0.18, y + w * 0.24);
        break;
      case "tongue":
        c.moveTo(x - w * 0.5, y);
        c.lineTo(x + w * 0.5, y);
        c.stroke();
        c.fillStyle = "#FF7C93";
        c.beginPath();
        c.roundRect(x - w * 0.05, y, w * 0.42, w * (0.65 + Math.sin(pose.t * 9) * 0.1), w * 0.2);
        c.fill();
        break;
    }
    c.stroke();
  });
}

export const heart: Draw = (c) => {
  c.moveTo(0, 10);
  c.bezierCurveTo(-16, -1, -10, -13, 0, -5);
  c.bezierCurveTo(10, -13, 16, -1, 0, 10);
};

export function star(x: number, y: number, r: number, points: number, inner: number, turn = 0): Draw {
  return (c) => {
    for (let i = 0; i < points * 2; i++) {
      const a = turn + (i * Math.PI) / points;
      const q = i % 2 === 0 ? r : r * inner;
      if (i === 0) c.moveTo(x + Math.cos(a) * q, y + Math.sin(a) * q);
      else c.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q);
    }
    c.closePath();
  };
}

/** The race number every runner wears. */
export function bib(p: Pen, x: number, y: number, angle: number, n: number, size = 1): void {
  p.at(x, y, angle, () => {
    const thin = p.outline;
    p.outline = 2.2;
    p.blob(box(-11, -9, 22, 18, 3), "#FFF8EA", 0);
    p.outline = thin;
    p.mark((c) => {
      c.fillStyle = INK;
      c.font = '15px "Dela Gothic One"';
      c.textAlign = "center";
      c.textBaseline = "middle";
      c.fillText(String(p.number ?? n), 0, 1);
    });
  }, size);
}

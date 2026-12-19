import { THINGS } from "../../shared/things";
import { EMOJI } from "./emoji";
import { box, CREAM, ellipse, INK, MINT, Pen, SKY, SUN, TOMATO, type Ctx } from "./rig";

// Pictures of shouted things, cut out like the racers. Best available wins:
// the picture drawn for this word, then hand-drawn art, then an emoji, then a
// crate with the word stencilled on it.

export interface PictureView { word: string; status: "drawing" | "ready" | "failed"; url: string | null }
export interface Sticker { image: HTMLCanvasElement; aspect: number }

const SIZE = 256;
const EDGE = 9;

function canvas(w: number, h: number): [HTMLCanvasElement, Ctx] {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return [c, c.getContext("2d", { willReadFrequently: true })!];
}

/** Remove the plain background by walking in from the edges, so white parts inside stay. */
export function cutOut(data: Uint8ClampedArray, w: number, h: number): void {
  const whiteness = (i: number) => {
    const r = data[i * 4];
    const g = data[i * 4 + 1];
    const b = data[i * 4 + 2];
    const low = Math.min(r, g, b);
    return Math.max(r, g, b) - low > 26 ? 0 : low;
  };
  const seen = new Uint8Array(w * h);
  const stack: number[] = [];
  const visit = (x: number, y: number) => {
    if (x < 0 || y < 0 || x >= w || y >= h) return;
    const i = y * w + x;
    if (seen[i] || whiteness(i) < 205) return;
    seen[i] = 1;
    stack.push(i);
  };
  for (let x = 0; x < w; x++) { visit(x, 0); visit(x, h - 1); }
  for (let y = 0; y < h; y++) { visit(0, y); visit(w - 1, y); }
  while (stack.length > 0) {
    const i = stack.pop()!;
    // Nearly white pixels on the border of the picture fade out instead of leaving a jagged edge.
    data[i * 4 + 3] = Math.round(255 * (1 - Math.min(1, (whiteness(i) - 205) / 30)));
    const x = i % w;
    const y = (i - x) / w;
    visit(x + 1, y); visit(x - 1, y); visit(x, y + 1); visit(x, y - 1);
  }
}

/** Trim to the visible part and add the die-cut edge. */
function finish(source: HTMLCanvasElement, inkEdge: boolean): Sticker | null {
  const w = source.width;
  const h = source.height;
  const pixels = source.getContext("2d")!.getImageData(0, 0, w, h).data;
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (pixels[(y * w + x) * 4 + 3] < 40) continue;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
  }
  if (x1 - x0 < 8 || y1 - y0 < 8) return null;
  const pad = EDGE + (inkEdge ? 6 : 0) + 1;
  const cw = x1 - x0 + 1;
  const ch = y1 - y0 + 1;
  const [out, c] = canvas(cw + pad * 2, ch + pad * 2);
  const silhouette = (color: string) => {
    const [s, sc] = canvas(cw, ch);
    sc.drawImage(source, -x0, -y0);
    sc.globalCompositeOperation = "source-in";
    sc.fillStyle = color;
    sc.fillRect(0, 0, cw, ch);
    return s;
  };
  const ring = (color: string, r: number) => {
    const s = silhouette(color);
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      c.drawImage(s, pad + Math.cos(a) * r, pad + Math.sin(a) * r);
    }
  };
  ring(CREAM, pad - 1);
  if (inkEdge) ring(INK, 6);
  c.drawImage(source, -x0 + pad, -y0 + pad);
  return { image: out, aspect: out.width / out.height };
}

function fromEmoji(emoji: string, flip: boolean): Sticker | null {
  const [source, c] = canvas(SIZE, SIZE);
  c.font = `${SIZE * 0.66}px "Segoe UI Emoji","Apple Color Emoji","Noto Color Emoji",sans-serif`;
  c.textAlign = "center";
  c.textBaseline = "middle";
  // Most emoji face left; the race runs to the right.
  if (flip) { c.translate(SIZE, 0); c.scale(-1, 1); }
  c.fillText(emoji, SIZE / 2, SIZE / 2 + SIZE * 0.03);
  return finish(source, true);
}

async function fromPicture(url: string): Promise<Sticker | null> {
  const response = await fetch(url);
  if (!response.ok) return null;
  const bitmap = await createImageBitmap(await response.blob());
  const [source, c] = canvas(SIZE, SIZE);
  c.drawImage(bitmap, 0, 0, SIZE, SIZE);
  bitmap.close();
  const image = c.getImageData(0, 0, SIZE, SIZE);
  cutOut(image.data, SIZE, SIZE);
  c.putImageData(image, 0, 0);
  return finish(source, false);
}

type Art = (p: Pen) => void;
/** Art in a 100 by 100 space, standing on y = 100. */
const DRAWN: Record<string, [w: number, h: number, art: Art]> = {
  "traffic cone": [80, 96, (p) => {
    p.blob(box(4, 82, 72, 14, 5), "#E8471F");
    p.blob((c) => { c.moveTo(32, 4); c.lineTo(48, 4); c.lineTo(66, 84); c.lineTo(14, 84); c.closePath(); }, "#FF6A2B");
    p.mark((c) => {
      c.fillStyle = "#FFF8EA";
      c.beginPath(); c.moveTo(27, 28); c.lineTo(53, 28); c.lineTo(57, 44); c.lineTo(23, 44); c.fill();
      c.beginPath(); c.moveTo(19, 60); c.lineTo(61, 60); c.lineTo(64, 74); c.lineTo(16, 74); c.fill();
    });
  }],
  toaster: [104, 84, (p) => {
    p.blob(box(24, 2, 26, 34, 8), "#E9A452");
    p.blob(box(56, 8, 26, 30, 8), "#E9A452");
    p.blob(box(4, 24, 94, 54, 16), "#C9D3E6");
    p.blob(box(94, 40, 10, 16, 4), INK, 0);
    p.mark((c) => {
      c.fillStyle = INK; c.beginPath(); c.roundRect(18, 30, 36, 6, 3); c.roundRect(54, 30, 32, 6, 3); c.fill();
      c.fillStyle = TOMATO; c.beginPath(); c.arc(76, 62, 6, 0, 7); c.fill();
      c.fillStyle = "#fff"; c.beginPath(); c.roundRect(12, 44, 8, 24, 4); c.fill();
    });
  }],
  fridge: [66, 112, (p) => {
    p.blob(box(4, 4, 58, 102, 9), "#9FE3F2");
    p.mark((c) => {
      c.strokeStyle = INK; c.lineWidth = 4; c.beginPath(); c.moveTo(4, 42); c.lineTo(62, 42); c.stroke();
      c.lineWidth = 5; c.beginPath(); c.moveTo(14, 20); c.lineTo(14, 34); c.moveTo(14, 52); c.lineTo(14, 74); c.stroke();
      c.fillStyle = SUN; c.fillRect(34, 54, 14, 14); c.fillStyle = TOMATO; c.beginPath(); c.arc(41, 52, 3.5, 0, 7); c.fill();
      c.fillStyle = MINT; c.fillRect(26, 78, 16, 12);
    });
  }],
  piano: [124, 92, (p) => {
    p.blob(box(8, 72, 12, 18, 3), "#2B2350", 0);
    p.blob(box(100, 72, 12, 18, 3), "#2B2350", 0);
    p.blob(box(6, 4, 108, 50, 8), "#4A3E6B");
    p.blob(box(2, 48, 118, 28, 6), "#5D4F86");
    p.mark((c) => {
      c.fillStyle = "#FFF8EA"; c.fillRect(9, 54, 104, 14);
      c.fillStyle = INK; for (let i = 0; i < 11; i++) c.fillRect(15 + i * 9, 54, 4.5, 8);
      c.fillStyle = "#FFF8EA"; c.fillRect(42, 16, 36, 24);
    });
  }],
  anvil: [116, 74, (p) => p.blob((c) => {
    c.moveTo(4, 10); c.lineTo(96, 10); c.quadraticCurveTo(112, 12, 112, 18); c.quadraticCurveTo(94, 32, 76, 34);
    c.lineTo(74, 48); c.lineTo(90, 62); c.lineTo(90, 72); c.lineTo(26, 72); c.lineTo(26, 62); c.lineTo(42, 48); c.lineTo(40, 34); c.lineTo(22, 34); c.quadraticCurveTo(8, 30, 4, 10);
  }, "#5B6180", 0.3)],
  jetpack: [80, 100, (p) => {
    for (const x of [8, 44]) {
      p.blob((c) => { c.moveTo(x + 3, 70); c.quadraticCurveTo(x + 14, 112, x + 25, 70); c.closePath(); }, SUN, 0);
      p.blob(box(x, 14, 28, 58, 14), "#D9DEEC");
      p.blob((c) => { c.moveTo(x - 2, 22); c.quadraticCurveTo(x + 14, -14, x + 30, 22); c.closePath(); }, TOMATO);
    }
    p.blob(box(30, 30, 20, 22, 5), "#4A3E6B");
  }],
  skateboard: [120, 42, (p) => {
    for (const x of [30, 90]) { p.blob(ellipse(x, 31, 9), CREAM); }
    p.blob((c) => { c.moveTo(2, 4); c.quadraticCurveTo(14, 6, 18, 14); c.lineTo(102, 14); c.quadraticCurveTo(106, 6, 118, 4); c.quadraticCurveTo(116, 26, 102, 26); c.lineTo(18, 26); c.quadraticCurveTo(4, 26, 2, 4); }, TOMATO);
  }],
  banana: [96, 80, (p) => {
    p.blob((c) => { c.moveTo(10, 14); c.quadraticCurveTo(20, 46, 58, 44); c.quadraticCurveTo(78, 42, 88, 24); c.lineTo(94, 30); c.quadraticCurveTo(88, 76, 48, 76); c.quadraticCurveTo(8, 72, 2, 18); c.closePath(); }, "#FFD93B");
    p.mark((c) => { c.fillStyle = "#6A4126"; c.beginPath(); c.roundRect(2, 8, 10, 12, 3); c.fill(); c.strokeStyle = "#D9A514"; c.lineWidth = 4; c.beginPath(); c.moveTo(14, 34); c.quadraticCurveTo(34, 62, 78, 48); c.stroke(); });
  }],
};
DRAWN["jet pack"] = DRAWN.jetpack!;
DRAWN["grand piano"] = DRAWN.piano!;
DRAWN.refrigerator = DRAWN.fridge!;
DRAWN.freezer = DRAWN.fridge!;
DRAWN.cone = DRAWN["traffic cone"]!;

function fromArt([w, h, art]: [number, number, Art]): Sticker {
  const k = 2;
  const pad = 9;
  const [out, c] = canvas((w + pad * 2) * k, (h + pad * 2) * k);
  c.scale(k, k);
  c.translate(pad, pad);
  const p = new Pen(c);
  p.halo = true;
  art(p);
  p.halo = false;
  art(p);
  return { image: out, aspect: out.width / out.height };
}

/** A crate with the word on it, for things with no picture yet. */
function crate(word: string): Sticker {
  return fromArt([112, 92, (p) => {
    p.blob(box(4, 6, 104, 80, 6), "#D9964A");
    p.mark((c) => {
      c.strokeStyle = "#A8682A";
      c.lineWidth = 5;
      c.strokeRect(13, 15, 86, 62);
      c.lineWidth = 3;
      c.beginPath();
      c.moveTo(13, 35); c.lineTo(99, 35); c.moveTo(13, 57); c.lineTo(99, 57);
      c.stroke();
      c.save();
      c.translate(56, 46);
      c.rotate(-0.08);
      c.fillStyle = CREAM;
      c.beginPath();
      c.roundRect(-48, -15, 96, 30, 4);
      c.fill();
      c.fillStyle = INK;
      c.textAlign = "center";
      c.textBaseline = "middle";
      const label = word.toUpperCase();
      let size = 20;
      do { c.font = `${size}px "Dela Gothic One"`; size -= 1; } while (c.measureText(label).width > 88 && size > 7);
      c.fillText(label, 0, 1);
      c.restore();
      c.fillStyle = SKY;
      c.beginPath();
      c.arc(96, 17, 4, 0, 7);
      c.fill();
    });
  }]);
}

export class Stickers {
  private ready = new Map<string, Sticker>();
  private standIns = new Map<string, Sticker>();
  /** The picture each word should have. A redrawn thing gets a new one, which replaces what is up. */
  private wanted = new Map<string, string>();
  private arrived = new Map<string, number>();

  /** Told every time the database has news about a picture. */
  update(pictures: readonly PictureView[]): void {
    for (const { word, url } of pictures) {
      if (!url || this.wanted.get(word) === url) continue;
      this.wanted.set(word, url);
      void fromPicture(url)
        .then((sticker) => {
          // An older picture that took longer to load must not cover the newer one.
          if (!sticker || this.wanted.get(word) !== url) return;
          this.ready.set(word, sticker);
          this.arrived.set(word, performance.now());
        })
        .catch((error: unknown) => console.warn(`No picture for ${word}`, error));
    }
  }

  get(word: string): Sticker {
    const picture = this.ready.get(word);
    if (picture) return picture;
    let standIn = this.standIns.get(word);
    if (!standIn) {
      const art = DRAWN[word];
      const emoji = EMOJI.get(word);
      const category = THINGS.get(word);
      standIn = art ? fromArt(art) : ((emoji && fromEmoji(emoji, category === "vehicle" || category === "creature")) || crate(word));
      this.standIns.set(word, standIn);
    }
    return standIn;
  }

  /** 0 to 1 while a fresh picture pops into place. */
  pop(word: string): number {
    const at = this.arrived.get(word);
    return at === undefined ? 1 : Math.min(1, (performance.now() - at) / 450);
  }
}

/** How tall a thing is next to the racers. */
export function thingHeight(word: string, size?: "giant" | "tiny"): number {
  const category = THINGS.get(word);
  const base = category === "creature" ? 80 : category === "vehicle" ? 78 : category === "food" ? 50 : 62;
  return base * (size === "giant" ? 1.9 : size === "tiny" ? 0.5 : 1);
}

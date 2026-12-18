import { CREAM, heart, INK, MINT, SKY, star, SUN, TOMATO, type Ctx } from "./rig";

export type Bit = "dust" | "star" | "heart" | "note" | "smoke" | "sweat" | "tear" | "confetti" | "crumb" | "zzz" | "steam" | "gas" | "ember" | "spark" | "ice" | "mud";

interface Particle { kind: Bit | "word"; x: number; y: number; vx: number; vy: number; g: number; age: number; life: number; size: number; turn: number; spin: number; color: string; text?: string }

const PARTY = [TOMATO, SUN, SKY, MINT, CREAM, "#B06BE0"];
const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const any = <T>(list: readonly T[]): T => list[Math.floor(Math.random() * list.length)]!;
const MAX = 320;

/** Dust, stars and comic-book words. They live in world pixels and never affect the race. */
export class Particles {
  private list: Particle[] = [];

  add(kind: Bit, x: number, y: number, scale: number, count = 1): void {
    for (let i = 0; i < count && this.list.length < MAX; i++) {
      const p: Particle = { kind, x, y, vx: 0, vy: 0, g: 0, age: 0, life: 0.8, size: 8 * scale, turn: rnd(0, 6), spin: 0, color: CREAM };
      switch (kind) {
        case "dust": Object.assign(p, { vx: rnd(-70, -10), vy: rnd(-40, -8), life: rnd(0.3, 0.6), size: rnd(5, 11) * scale, color: "rgba(255,233,199,.75)" }); break;
        case "star": Object.assign(p, { vx: rnd(-190, 190), vy: rnd(-260, -60), g: 500, life: 0.75, size: rnd(7, 13) * scale, spin: rnd(-8, 8), color: SUN }); break;
        case "heart": Object.assign(p, { vx: rnd(-30, 30), vy: rnd(-110, -60), life: 1.1, size: rnd(0.8, 1.5) * scale, turn: rnd(-0.3, 0.3), color: TOMATO }); break;
        case "note": Object.assign(p, { vx: rnd(-40, 40), vy: rnd(-120, -70), life: 1, size: rnd(20, 30) * scale, turn: rnd(-0.3, 0.3), color: any([CREAM, SUN, SKY, MINT]), text: any(["♪", "♫", "♩"]) }); break;
        case "smoke": Object.assign(p, { vx: rnd(-50, -10), vy: rnd(-110, -50), life: rnd(0.6, 1.1), size: rnd(9, 18) * scale, color: "rgba(27,20,49,.55)" }); break;
        case "gas": Object.assign(p, { vx: rnd(-200, -60), vy: rnd(-40, 30), life: rnd(0.6, 1.1), size: rnd(12, 24) * scale, color: "rgba(150,215,70,.75)" }); break;
        case "steam": Object.assign(p, { vx: rnd(-50, 50), vy: rnd(-140, -80), life: 0.55, size: rnd(6, 11) * scale, color: "rgba(255,248,234,.9)" }); break;
        case "sweat": Object.assign(p, { vx: rnd(-150, -30), vy: rnd(-150, -60), g: 480, life: 0.55, size: rnd(4, 7) * scale, color: SKY }); break;
        case "tear": Object.assign(p, { vx: rnd(-140, 60), vy: rnd(-170, -90), g: 560, life: 0.7, size: rnd(4, 7) * scale, color: SKY }); break;
        case "confetti": Object.assign(p, { vx: rnd(-160, 160), vy: rnd(-420, -120), g: 360, life: rnd(1.2, 2.2), size: rnd(6, 11) * scale, spin: rnd(-9, 9), color: any(PARTY) }); break;
        case "crumb": Object.assign(p, { vx: rnd(-90, 110), vy: rnd(-160, -30), g: 560, life: 0.5, size: rnd(3, 6) * scale, color: any(["#E9A452", CREAM, "#A8682A"]) }); break;
        case "zzz": Object.assign(p, { vx: rnd(8, 34), vy: rnd(-70, -46), life: 1.4, size: rnd(20, 32) * scale, turn: rnd(-0.2, 0.2), color: CREAM, text: "Z" }); break;
        case "ember": Object.assign(p, { vx: rnd(-130, -30), vy: rnd(-160, -60), life: rnd(0.35, 0.7), size: rnd(4, 9) * scale, color: any([TOMATO, SUN, "#FF8A2B"]) }); break;
        case "spark": Object.assign(p, { vx: rnd(-300, 300), vy: rnd(-300, 80), life: 0.35, size: rnd(3, 6) * scale, color: any(["#fff", SUN, SKY]) }); break;
        case "ice": Object.assign(p, { vx: rnd(-170, 170), vy: rnd(-210, -40), g: 620, life: 0.7, size: rnd(6, 13) * scale, spin: rnd(-9, 9), color: "#CDF1FF" }); break;
        case "mud": Object.assign(p, { vx: rnd(-120, 120), vy: rnd(-180, -60), g: 620, life: 0.55, size: rnd(4, 9) * scale, color: "#6A4126" }); break;
      }
      this.list.push(p);
    }
  }

  word(text: string, x: number, y: number, scale: number, color = SUN): void {
    this.list.push({ kind: "word", text, x, y, vx: 0, vy: -34, g: 0, age: 0, life: 1, size: 34 * scale, turn: rnd(-0.16, 0.16), spin: 0, color });
  }

  clear(): void {
    this.list = [];
  }

  step(dt: number): void {
    for (const p of this.list) {
      p.age += dt;
      p.vy += p.g * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.turn += p.spin * dt;
    }
    this.list = this.list.filter((p) => p.age < p.life);
  }

  draw(c: Ctx, cameraX: number): void {
    for (const p of this.list) {
      const u = p.age / p.life;
      c.save();
      c.translate(p.x - cameraX, p.y);
      c.rotate(p.turn);
      c.globalAlpha = u > 0.7 ? (1 - u) / 0.3 : 1;
      c.fillStyle = p.color;
      c.beginPath();
      switch (p.kind) {
        case "word": {
          const k = u < 0.14 ? 0.3 + (u / 0.14) * 0.95 : 1 + Math.max(0, 0.25 - (u - 0.14) * 2.4);
          c.scale(k, k);
          c.font = `${p.size}px "Dela Gothic One"`;
          c.textAlign = "center";
          c.textBaseline = "middle";
          c.lineJoin = "round";
          c.strokeStyle = INK;
          c.lineWidth = p.size * 0.3;
          c.strokeText(p.text!, 0, 0);
          c.fillText(p.text!, 0, 0);
          break;
        }
        case "note":
        case "zzz":
          c.font = `${p.size}px "Dela Gothic One"`;
          c.textAlign = "center";
          c.strokeStyle = INK;
          c.lineWidth = p.size * 0.2;
          c.strokeText(p.text!, 0, 0);
          c.fillText(p.text!, 0, 0);
          break;
        case "star":
          star(0, 0, p.size, 5, 0.45)(c);
          c.strokeStyle = INK;
          c.lineWidth = 3;
          c.stroke();
          c.fill();
          break;
        case "heart":
          c.scale(p.size, p.size);
          heart(c);
          c.strokeStyle = INK;
          c.lineWidth = 3;
          c.stroke();
          c.fill();
          break;
        case "confetti":
          c.scale(1, Math.cos(p.age * 11));
          c.fillRect(-p.size / 2, -p.size / 3, p.size, p.size * 0.66);
          break;
        case "ice":
          c.moveTo(-p.size, 0);
          c.lineTo(0, -p.size * 0.7);
          c.lineTo(p.size, p.size * 0.3);
          c.lineTo(-p.size * 0.2, p.size * 0.7);
          c.fill();
          break;
        default:
          c.arc(0, 0, p.size * (p.kind === "dust" || p.kind === "smoke" || p.kind === "gas" || p.kind === "steam" ? 0.6 + u * 0.9 : 1 - u * 0.4), 0, Math.PI * 2);
          c.fill();
      }
      c.restore();
    }
  }
}

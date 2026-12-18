import type { EffectId } from "../../shared/effects";

// Every sound is built from oscillators and noise at the moment it plays, so
// there is nothing to download and no sample licence to worry about.

export type SfxName =
  | "countdown" | "go" | "whistle" | "slip" | "thud" | "boing" | "zoom" | "snore" | "pop" | "splat" | "munch" | "honk"
  | "engine" | "zap" | "thunder" | "freeze" | "ufo" | "poof" | "explode" | "ring" | "cry" | "kiss" | "growl" | "scream"
  | "cheer" | "fart" | "fall" | "grow" | "shrink" | "bonk" | "sparkle" | "rumble" | "rain" | "whoosh" | "disco" | "sing"
  | "crate" | "micOn" | "micOff" | "heard" | "finish";

const EFFECT_SOUNDS: Record<EffectId, SfxName | null> = {
  boost: "zoom", fly: "whoosh", jump: "boing", trip: "thud", sleep: "snore", stuck: "splat", freeze: "freeze",
  phone: "ring", dance: "disco", cry: "cry", dizzy: "bonk", tired: "shrink", stop: "honk", backwards: "whistle",
  fire: "scream", explode: "explode", ufo: "ufo", teleport: "poof", giant: "grow", tiny: "shrink", ghost: "whoosh",
  clone: "pop", love: "kiss", angry: "growl", scared: "scream", celebrate: "cheer", lead: "zoom", dropback: "shrink",
  spin: "slip", sing: "sing", fart: "fart", hole: "fall", zap: "zap",
  kick: "bonk", swap: "poof", chase: "growl", piggyback: "boing", hug: "kiss", overtake: "zoom", fight: "bonk",
  eat: "munch", ride: "engine", tripOver: "slip", drop: "thud", chasedBy: "scream", eatenBy: "munch", become: "poof",
  throw: "splat", wear: "pop", hold: "pop", spawn: "crate",
  rain: "rain", snow: "freeze", storm: "thunder", night: "sparkle", clear: "sparkle", disco: "disco",
  earthquake: "rumble", lowgravity: "ufo", slowmo: "fall", wind: "whoosh", fog: "honk", lava: "rumble", confetti: "cheer",
};

export function sfxForEffect(effect: EffectId): SfxName | null {
  return EFFECT_SOUNDS[effect];
}

const MAX_VOICES = 24;
/** Exponential ramps cannot reach zero, so silence is -66 dB. */
const SILENCE = 0.0005;

/** Breakpoints: seconds from the start of the sound, then the value. */
type Points = readonly (readonly [at: number, value: number])[];

interface Filter {
  type: BiquadFilterType;
  freq: number | Points;
  q?: number;
  amount?: number;
}

interface Wobble {
  rate: number | Points;
  depth: number | Points;
  wave?: OscillatorType;
}

interface Layer {
  wave: OscillatorType | "noise";
  freq?: number | Points;
  gain: Points;
  /** Side by side, not in a row: two band-passes over a sawtooth make a mouth. */
  filters?: readonly Filter[];
  /** Depth in cents. */
  vibrato?: Wobble;
  /** Depth from 0 to 1. */
  tremolo?: Wobble;
}

/** A struck shape: quick up, natural ring down. */
const hit = (at: number, peak: number, decay: number, attack = 0.004): Points => [
  [at, 0], [at + attack, peak], [at + attack + decay, 0],
];

/** A held shape: up, stay, down. */
const hold = (at: number, peak: number, attack: number, sustain: number, release: number): Points => [
  [at, 0], [at + attack, peak], [at + attack + sustain, peak], [at + attack + sustain + release, 0],
];

const NOTE_STEPS: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/** "F#5" to hertz. */
function note(name: string): number {
  const step = NOTE_STEPS[name[0]] + (name[1] === "#" ? 1 : name[1] === "b" ? -1 : 0);
  return 440 * 2 ** ((step - 9) / 12 + Number(name.slice(-1)) - 4);
}

/** One sounding thing. Every node it made is released when its last source ends. */
class Voice {
  readonly bornAt = performance.now();
  private readonly out: GainNode;
  private readonly nodes: AudioNode[] = [];
  private readonly sources: AudioScheduledSourceNode[] = [];
  private running = 0;

  constructor(
    private readonly context: BaseAudioContext,
    target: AudioNode,
    private readonly noise: AudioBuffer,
    private readonly startsAt: number,
    private readonly pitch: number,
    volume: number,
    private readonly onGone: (voice: Voice) => void,
  ) {
    this.out = this.gain(volume);
    this.out.connect(target);
  }

  add({ wave, freq = 440, gain, filters = [], vibrato, tremolo }: Layer): void {
    const from = gain[0][0];
    const until = gain[gain.length - 1][0] + 0.01;
    let source: OscillatorNode | AudioBufferSourceNode;
    if (wave === "noise") {
      source = this.context.createBufferSource();
      source.buffer = this.noise;
      source.loop = true;
      // A random start keeps two crunches in a row from being the same crunch.
      source.start(this.startsAt + from, Math.random() * this.noise.duration);
    } else {
      source = this.context.createOscillator();
      source.type = wave;
      this.glide(source.frequency, freq, this.pitch);
      source.start(this.startsAt + from);
    }
    this.track(source, until);
    if (vibrato) this.modulate(vibrato, 1, from, until).connect(source.detune);

    const level = this.gain(0);
    this.shape(level.gain, gain);
    if (filters.length === 0) source.connect(level);
    for (const { type, freq: cutoff, q = 0.7, amount = 1 } of filters) {
      const filter = this.keep(this.context.createBiquadFilter());
      filter.type = type;
      filter.Q.value = q;
      this.glide(filter.frequency, cutoff, this.pitch);
      source.connect(filter).connect(this.gain(amount)).connect(level);
    }
    if (tremolo) {
      const dip = this.gain(1);
      const { depth } = tremolo;
      // Centred below full level, so the wobble only ever takes volume away.
      this.glide(dip.gain, typeof depth === "number" ? 1 - depth / 2 : depth.map(([at, d]) => [at, 1 - d / 2] as const));
      this.modulate(tremolo, 0.5, from, until).connect(dip.gain);
      level.connect(dip).connect(this.out);
    } else {
      level.connect(this.out);
    }
  }

  /** Stop early. The short fade avoids a click. */
  cut(fade: number): void {
    const now = this.context.currentTime;
    if (this.startsAt >= now) return this.release();
    this.out.gain.setTargetAtTime(0, now, fade / 5);
    for (const source of this.sources) source.stop(now + fade);
  }

  private release(): void {
    for (const source of this.sources) source.onended = null;
    for (const node of this.nodes) node.disconnect();
    this.onGone(this);
  }

  private track(source: AudioScheduledSourceNode, until: number): void {
    this.keep(source);
    this.sources.push(source);
    this.running++;
    source.onended = () => {
      if (--this.running === 0) this.release();
    };
    source.stop(this.startsAt + until);
  }

  private modulate({ rate, depth, wave = "sine" }: Wobble, scale: number, from: number, until: number): GainNode {
    const lfo = this.context.createOscillator();
    lfo.type = wave;
    this.glide(lfo.frequency, rate);
    lfo.start(this.startsAt + from);
    this.track(lfo, until);
    const amount = this.gain(0);
    this.glide(amount.gain, depth, scale);
    lfo.connect(amount);
    return amount;
  }

  /** Pitch is heard in ratios, so it slides exponentially. */
  private glide(param: AudioParam, value: number | Points, scale = 1): void {
    const points: Points = typeof value === "number" ? [[0, value]] : value;
    points.forEach(([at, v], i) => {
      const target = Math.max(SILENCE, v * scale);
      if (i === 0) param.setValueAtTime(target, this.startsAt + at);
      else param.exponentialRampToValueAtTime(target, this.startsAt + at);
    });
  }

  /** Volume rises in a straight line and dies away like a struck object. */
  private shape(param: AudioParam, points: Points): void {
    let before = 0;
    points.forEach(([at, v], i) => {
      const target = Math.max(SILENCE, v);
      if (i === 0) param.setValueAtTime(target, this.startsAt + at);
      else if (v > before) param.linearRampToValueAtTime(target, this.startsAt + at);
      else param.exponentialRampToValueAtTime(target, this.startsAt + at);
      before = v;
    });
  }

  private gain(value: number): GainNode {
    const node = this.keep(this.context.createGain());
    node.gain.value = value;
    return node;
  }

  private keep<T extends AudioNode>(node: T): T {
    this.nodes.push(node);
    return node;
  }
}

/** A sawtooth through two resonances: a cartoon throat. */
function mouth(
  voice: Voice, freq: Points, gain: Points, low: number | Points, high: number | Points, vibrato?: Wobble, tremolo?: Wobble,
): void {
  voice.add({
    wave: "sawtooth", freq, gain, vibrato, tremolo,
    filters: [
      { type: "bandpass", freq: low, q: 4 },
      { type: "bandpass", freq: high, q: 6, amount: 0.5 },
      { type: "lowpass", freq: 500, amount: 0.25 },
    ],
  });
}

/** Noise swelling in three bands that drift apart, so it reads as many people, with a few clear voices on top. */
function crowd(voice: Voice, at: number, length: number, peak: number): void {
  const bands = [[480, 900, 3.1], [1000, 1500, 4.3], [1900, 2400, 5.9]] as const;
  bands.forEach(([from, to, rate], i) => {
    voice.add({
      wave: "noise",
      gain: [[at, 0], [at + length * 0.2, peak], [at + length * 0.55, peak * 0.8], [at + length, 0]],
      filters: [{ type: "bandpass", freq: [[at, from], [at + length * 0.35, to], [at + length, from]], q: 1.6, amount: 1.4 - i * 0.4 }],
      tremolo: { rate, depth: 0.5 },
    });
  });
  for (const [delay, base] of [[0.02, 262], [0.09, 349], [0.15, 440], [0.05, 587]] as const) {
    const s = at + delay;
    mouth(
      voice,
      [[s, base * 0.8], [s + 0.2, base * 1.25], [s + length * 0.8, base * 0.95]],
      [[s, 0], [s + 0.12, peak * 0.4], [s + length * 0.45, peak * 0.28], [s + length * 0.8, 0]],
      750, 1250, { rate: 4 + base / 150, depth: 45 },
    );
  }
}

interface Recipe {
  /** Evens out loudness between sounds. Set by measuring them, not by ear. */
  level: number;
  build: (voice: Voice) => void;
}

const RECIPES: Record<SfxName, Recipe> = {
  countdown: {
    level: 1.4,
    build: (v) => {
      v.add({ wave: "sine", freq: 523, gain: hit(0, 0.5, 0.22) });
      v.add({ wave: "triangle", freq: 1046, gain: hit(0, 0.15, 0.1) });
    },
  },
  go: {
    level: 0.9,
    build: (v) => {
      for (const name of ["C5", "E5", "G5", "C6"]) {
        const f = note(name);
        v.add({
          wave: "triangle", freq: [[0, f * 0.84], [0.06, f]], gain: hold(0, 0.2, 0.012, 0.22, 0.4),
          vibrato: { rate: 6, depth: [[0, 2], [0.5, 22]] },
        });
      }
    },
  },
  whistle: {
    level: 0.68,
    build: (v) => {
      for (const [from, to] of [[0, 0.1], [0.17, 0.55]] as const) {
        for (const f of [1480, 1580]) {
          v.add({
            wave: "sine", freq: [[from, f * 0.9], [from + 0.03, f], [to, f * 0.96]],
            gain: hold(from, 0.2, 0.012, to - from - 0.05, 0.05), tremolo: { rate: 26, depth: 0.6 },
          });
        }
        v.add({
          wave: "noise", gain: hold(from, 0.16, 0.012, to - from - 0.05, 0.05),
          filters: [{ type: "bandpass", freq: 1600, q: 4 }],
        });
      }
    },
  },
  slip: {
    level: 0.62,
    build: (v) => {
      v.add({ wave: "triangle", freq: [[0, 380], [0.2, 1500], [0.3, 1150]], gain: [[0, 0], [0.02, 0.35], [0.18, 0.4], [0.3, 0]] });
      v.add({
        wave: "noise", gain: hold(0, 0.12, 0.02, 0.12, 0.1),
        filters: [{ type: "bandpass", freq: [[0, 700], [0.2, 2200]], q: 3 }],
      });
    },
  },
  thud: {
    level: 1.7,
    build: (v) => {
      v.add({ wave: "sine", freq: [[0, 240], [0.12, 88]], gain: hit(0, 0.55, 0.3) });
      v.add({ wave: "triangle", freq: [[0, 620], [0.09, 300]], gain: hit(0, 0.4, 0.17) });
      v.add({ wave: "noise", gain: hit(0, 0.7, 0.16), filters: [{ type: "bandpass", freq: [[0, 1100], [0.14, 420]], amount: 1.3 }] });
    },
  },
  boing: {
    level: 0.76,
    build: (v) => {
      const spring: Wobble = { rate: [[0, 24], [0.7, 11]], depth: [[0, 520], [0.7, 40]] };
      v.add({ wave: "triangle", freq: [[0, 170], [0.12, 300], [0.7, 260]], gain: hit(0, 0.5, 0.75, 0.01), vibrato: spring });
      v.add({ wave: "sine", freq: [[0, 510], [0.12, 900], [0.7, 780]], gain: hit(0, 0.18, 0.5, 0.01), vibrato: spring });
    },
  },
  zoom: {
    level: 0.7,
    build: (v) => {
      v.add({
        wave: "sawtooth", freq: [[0, 130], [0.28, 430], [0.75, 150]], gain: [[0, 0], [0.26, 0.4], [0.75, 0]],
        filters: [{ type: "lowpass", freq: [[0, 400], [0.28, 1700], [0.75, 350]], q: 2 }],
      });
      v.add({
        wave: "noise", gain: [[0, 0], [0.28, 0.45], [0.75, 0]],
        filters: [{ type: "bandpass", freq: [[0, 400], [0.28, 1500], [0.75, 350]], q: 1.2 }],
      });
    },
  },
  snore: {
    level: 0.6,
    build: (v) => {
      const flap: Wobble = { rate: [[0, 19], [0.75, 27]], depth: 0.9 };
      v.add({
        wave: "sawtooth", freq: [[0, 70], [0.7, 105]], gain: [[0, 0], [0.5, 0.5], [0.72, 0.4], [0.8, 0]], tremolo: flap,
        filters: [{ type: "bandpass", freq: [[0, 260], [0.75, 520]], q: 2 }],
      });
      v.add({
        wave: "noise", gain: [[0, 0], [0.55, 0.4], [0.8, 0]], tremolo: flap,
        filters: [{ type: "bandpass", freq: [[0, 350], [0.75, 800]], q: 2 }],
      });
      v.add({
        wave: "sine", freq: [[0.95, 620], [1.15, 880], [1.65, 430]], gain: [[0.95, 0], [1.1, 0.22], [1.4, 0.16], [1.65, 0]],
        vibrato: { rate: 7, depth: 35 },
      });
      v.add({ wave: "noise", gain: [[0.95, 0], [1.1, 0.14], [1.65, 0]], filters: [{ type: "bandpass", freq: 1000, q: 1.5 }] });
    },
  },
  pop: {
    level: 1.4,
    build: (v) => {
      v.add({ wave: "sine", freq: [[0, 260], [0.07, 950]], gain: hit(0, 0.6, 0.12) });
      v.add({ wave: "noise", gain: hit(0, 0.2, 0.03, 0.002), filters: [{ type: "bandpass", freq: 1400, q: 1.5 }] });
    },
  },
  splat: {
    level: 1.7,
    build: (v) => {
      v.add({ wave: "noise", gain: hit(0, 0.8, 0.3), filters: [{ type: "lowpass", freq: [[0, 2600], [0.25, 260]], q: 3 }] });
      v.add({ wave: "sine", freq: [[0, 260], [0.16, 75]], gain: hit(0, 0.5, 0.2) });
      for (const [at, f] of [[0.14, 520], [0.22, 700], [0.33, 460]] as const) {
        v.add({ wave: "sine", freq: [[at, f], [at + 0.05, f * 1.8]], gain: hit(at, 0.16, 0.07) });
      }
    },
  },
  munch: {
    level: 3,
    build: (v) => {
      for (const [at, f] of [[0, 1300], [0.2, 1050], [0.4, 1450]] as const) {
        v.add({
          wave: "noise", gain: hit(at, 0.8, 0.13, 0.006), tremolo: { rate: 55, depth: 0.8, wave: "square" },
          filters: [{ type: "bandpass", freq: [[at, f], [at + 0.12, f * 0.55]], q: 1.4 }],
        });
        mouth(v, [[at + 0.03, 190], [at + 0.15, 130]], hit(at + 0.03, 0.4, 0.12, 0.02), [[at, 350], [at + 0.15, 650]], 1100);
      }
    },
  },
  honk: {
    level: 0.87,
    build: (v) => {
      for (const [at, length] of [[0, 0.1], [0.18, 0.3]] as const) {
        for (const f of [311, 392]) {
          v.add({
            wave: "sawtooth", freq: [[at, f * 0.94], [at + 0.03, f], [at + length, f * 0.97]],
            gain: hold(at, 0.25, 0.015, length - 0.05, 0.07),
            filters: [{ type: "lowpass", freq: 1500 }, { type: "bandpass", freq: 850, q: 3, amount: 0.6 }],
          });
        }
      }
    },
  },
  engine: {
    level: 0.72,
    build: (v) => {
      const putt: Wobble = { rate: [[0, 13], [0.8, 32], [1.1, 28]], depth: 0.85 };
      v.add({
        wave: "sawtooth", freq: [[0, 80], [0.8, 175], [1.1, 150]], gain: hold(0, 0.5, 0.04, 0.75, 0.35), tremolo: putt,
        filters: [{ type: "lowpass", freq: [[0, 500], [0.8, 1100]], q: 2 }, { type: "bandpass", freq: 820, q: 2 }],
      });
      v.add({
        wave: "noise", gain: hold(0, 0.25, 0.04, 0.7, 0.35), tremolo: putt,
        filters: [{ type: "bandpass", freq: 600, q: 1 }],
      });
    },
  },
  zap: {
    level: 0.85,
    build: (v) => {
      v.add({
        wave: "sawtooth", freq: [[0, 1300], [0.4, 160]], gain: hold(0, 0.35, 0.005, 0.2, 0.22),
        filters: [{ type: "lowpass", freq: [[0, 3200], [0.4, 900]] }],
        vibrato: { rate: 47, depth: 600, wave: "square" }, tremolo: { rate: 31, depth: 0.6, wave: "square" },
      });
      v.add({
        wave: "noise", gain: hold(0, 0.25, 0.004, 0.15, 0.2), tremolo: { rate: 38, depth: 0.9, wave: "square" },
        filters: [{ type: "bandpass", freq: 2400, q: 1 }],
      });
    },
  },
  thunder: {
    level: 0.83,
    build: (v) => {
      v.add({ wave: "noise", gain: hit(0, 0.6, 0.25, 0.006), filters: [{ type: "lowpass", freq: [[0, 2400], [0.25, 300]] }] });
      v.add({
        wave: "noise", gain: [[0.02, 0], [0.12, 0.9], [0.5, 0.35], [0.7, 0.6], [1.9, 0]],
        filters: [{ type: "lowpass", freq: [[0, 600], [1.9, 110]], q: 1 }], tremolo: { rate: [[0, 11], [1.9, 5]], depth: 0.5 },
      });
      v.add({ wave: "sine", freq: [[0, 110], [1.2, 48]], gain: hit(0.02, 0.4, 1.4, 0.05) });
      v.add({
        wave: "noise", gain: [[0.05, 0], [0.15, 1], [0.45, 0.35], [0.7, 0.8], [1.8, 0]],
        filters: [{ type: "bandpass", freq: [[0, 900], [1.8, 380]], q: 1 }], tremolo: { rate: [[0, 17], [1.8, 7]], depth: 0.75 },
      });
    },
  },
  freeze: {
    level: 0.75,
    build: (v) => {
      ["E6", "B5", "G6", "D6", "B6", "F#6"].forEach((name, i) => {
        const at = i * 0.065;
        v.add({ wave: "sine", freq: note(name), gain: hit(at, 0.22, 0.42) });
        v.add({ wave: "triangle", freq: note(name) / 2, gain: hit(at, 0.08, 0.25) });
      });
      v.add({
        wave: "noise", gain: [[0, 0], [0.35, 0.14], [0.7, 0]],
        filters: [{ type: "bandpass", freq: [[0, 1200], [0.6, 3800]], q: 5 }], tremolo: { rate: 23, depth: 0.7 },
      });
    },
  },
  ufo: {
    level: 0.43,
    build: (v) => {
      const warble: Wobble = { rate: [[0, 5], [1.5, 11]], depth: [[0, 260], [1.5, 420]] };
      v.add({ wave: "sine", freq: [[0, 420], [1.5, 980]], gain: hold(0, 0.35, 0.15, 0.9, 0.55), vibrato: warble });
      v.add({ wave: "triangle", freq: [[0, 210], [1.5, 490]], gain: hold(0, 0.18, 0.15, 0.9, 0.55), vibrato: warble });
    },
  },
  poof: {
    level: 1.2,
    build: (v) => {
      v.add({
        wave: "noise", gain: [[0, 0], [0.03, 0.7], [0.45, 0]],
        filters: [{ type: "bandpass", freq: [[0, 450], [0.1, 1300], [0.45, 600]], q: 0.8 }],
      });
      v.add({ wave: "sine", freq: [[0, 190], [0.12, 520]], gain: hit(0, 0.35, 0.2, 0.01) });
    },
  },
  explode: {
    level: 1.4,
    build: (v) => {
      v.add({ wave: "noise", gain: hit(0, 0.9, 1, 0.008), filters: [{ type: "lowpass", freq: [[0, 3000], [0.2, 700], [1, 110]] }] });
      v.add({ wave: "sine", freq: [[0, 170], [0.35, 45]], gain: hit(0, 0.7, 0.6) });
      v.add({ wave: "triangle", freq: [[0, 340], [0.2, 90]], gain: hit(0, 0.3, 0.25) });
      for (const [at, f] of [[0.55, 660], [0.68, 520], [0.79, 780], [0.9, 440]] as const) {
        v.add({ wave: "sine", freq: [[at, f], [at + 0.06, f * 0.7]], gain: hit(at, 0.14, 0.08) });
      }
    },
  },
  ring: {
    level: 0.75,
    build: (v) => {
      for (const at of [0, 0.5]) {
        for (const f of [880, 1109]) {
          v.add({ wave: "triangle", freq: f, gain: hold(at, 0.24, 0.006, 0.28, 0.14), tremolo: { rate: 22, depth: 0.85 } });
        }
      }
    },
  },
  cry: {
    level: 1.2,
    build: (v) => {
      for (const [at, f] of [[0, 1], [0.6, 0.9]] as const) {
        mouth(
          v,
          [[at, 340 * f], [at + 0.14, 560 * f], [at + 0.5, 330 * f]],
          [[at, 0], [at + 0.07, 0.6], [at + 0.32, 0.5], [at + 0.54, 0]],
          [[at, 500], [at + 0.14, 950], [at + 0.5, 480]], 1500, { rate: 8, depth: [[at, 15], [at + 0.5, 110]] },
        );
      }
    },
  },
  kiss: {
    level: 0.8,
    build: (v) => {
      v.add({
        wave: "noise", gain: [[0, 0], [0.1, 0.4], [0.13, 0]],
        filters: [{ type: "bandpass", freq: [[0, 900], [0.12, 2300]], q: 6 }],
      });
      v.add({ wave: "sine", freq: [[0, 480], [0.12, 1150]], gain: [[0, 0], [0.1, 0.3], [0.14, 0]] });
      v.add({ wave: "sine", freq: [[0.13, 330], [0.18, 880]], gain: hit(0.13, 0.5, 0.1) });
      v.add({ wave: "sine", freq: note("E6"), gain: hit(0.24, 0.14, 0.25) });
      v.add({ wave: "sine", freq: note("A6"), gain: hit(0.32, 0.12, 0.3) });
    },
  },
  growl: {
    level: 1.9,
    build: (v) => {
      mouth(
        v, [[0, 85], [0.3, 125], [0.85, 75]], hold(0, 0.8, 0.08, 0.4, 0.37),
        [[0, 320], [0.35, 720], [0.85, 300]], [[0, 900], [0.35, 1300], [0.85, 800]],
        { rate: 13, depth: 70 }, { rate: 29, depth: 0.75 },
      );
    },
  },
  scream: {
    level: 0.7,
    build: (v) => {
      mouth(
        v, [[0, 420], [0.16, 900], [0.6, 820], [0.95, 420]], hold(0, 0.55, 0.04, 0.5, 0.41),
        [[0, 700], [0.16, 1050], [0.95, 650]], 1650, { rate: 9.5, depth: [[0, 20], [0.3, 130]] },
      );
    },
  },
  cheer: { level: 1.2, build: (v) => crowd(v, 0, 1.9, 0.45) },
  fart: {
    level: 1,
    build: (v) => {
      v.add({
        wave: "sawtooth", freq: [[0, 120], [0.2, 92], [0.42, 78], [0.6, 135]], gain: [[0, 0], [0.02, 0.6], [0.42, 0.5], [0.62, 0]],
        filters: [{ type: "lowpass", freq: 480, q: 4 }, { type: "bandpass", freq: 760, q: 3, amount: 2 }],
        vibrato: { rate: 17, depth: 190, wave: "square" }, tremolo: { rate: [[0, 34], [0.42, 19], [0.6, 40]], depth: 0.8 },
      });
    },
  },
  fall: {
    level: 0.35,
    build: (v) => {
      const flutter: Wobble = { rate: 8, depth: 45 };
      v.add({ wave: "sine", freq: [[0, 1450], [1.15, 230]], gain: [[0, 0], [0.04, 0.4], [0.9, 0.3], [1.15, 0]], vibrato: flutter });
      v.add({ wave: "triangle", freq: [[0, 1450], [1.15, 230]], gain: [[0, 0], [0.04, 0.12], [0.9, 0.12], [1.15, 0]], vibrato: flutter });
    },
  },
  grow: {
    level: 0.52,
    build: (v) => {
      // Four rising lurches, like something inflating one puff at a time.
      for (let i = 0; i < 4; i++) {
        const at = i * 0.16;
        const f = 180 * 1.26 ** i;
        v.add({ wave: "triangle", freq: [[at, f * 0.8], [at + 0.14, f * 1.3]], gain: hold(at, 0.28 + i * 0.07, 0.02, 0.09, 0.1) });
        v.add({
          wave: "sawtooth", freq: [[at, f * 1.6], [at + 0.14, f * 2.6]], gain: hold(at, 0.14, 0.02, 0.09, 0.1),
          filters: [{ type: "lowpass", freq: 1400 }],
        });
      }
    },
  },
  shrink: {
    level: 0.64,
    build: (v) => {
      for (let i = 0; i < 4; i++) {
        const at = i * 0.12;
        const f = 820 * 0.8 ** i;
        v.add({ wave: "triangle", freq: [[at, f * 1.2], [at + 0.11, f * 0.7]], gain: hold(at, 0.42 - i * 0.06, 0.012, 0.06, 0.06) });
      }
      v.add({ wave: "sine", freq: [[0.54, 1250], [0.6, 1700]], gain: hit(0.54, 0.2, 0.12) });
    },
  },
  bonk: {
    level: 1.7,
    build: (v) => {
      v.add({ wave: "sine", freq: [[0, 720], [0.05, 520]], gain: hit(0, 0.55, 0.2, 0.002) });
      v.add({ wave: "triangle", freq: [[0, 290], [0.08, 210]], gain: hit(0, 0.35, 0.16, 0.002) });
      v.add({ wave: "sine", freq: 1390, gain: hit(0, 0.12, 0.08, 0.002) });
    },
  },
  sparkle: {
    level: 0.68,
    build: (v) => {
      ["G5", "C6", "E6", "G6", "C7"].forEach((name, i) => {
        v.add({ wave: "sine", freq: note(name), gain: hit(i * 0.07, 0.28 - i * 0.03, 0.45) });
        v.add({ wave: "sine", freq: note(name) / 2, gain: hit(i * 0.07, 0.1, 0.2) });
      });
    },
  },
  rumble: {
    level: 1.25,
    build: (v) => {
      const shake: Wobble = { rate: 9, depth: 0.7 };
      v.add({ wave: "noise", gain: hold(0, 0.9, 0.15, 0.8, 0.75), filters: [{ type: "lowpass", freq: 260, q: 2 }, { type: "bandpass", freq: 520, q: 1.5, amount: 1.4 }], tremolo: shake });
      // Laptop and phone speakers drop the deep part; this one is what they can play.
      v.add({
        wave: "sawtooth", freq: [[0, 70], [0.5, 92], [1.7, 60]], gain: hold(0, 0.3, 0.15, 0.8, 0.75),
        filters: [{ type: "lowpass", freq: 420 }, { type: "bandpass", freq: 620, q: 1.5 }], vibrato: { rate: 11, depth: 160 }, tremolo: shake,
      });
    },
  },
  rain: {
    level: 0.95,
    build: (v) => {
      v.add({
        wave: "noise", gain: [[0, 0], [0.5, 0.3], [1.3, 0.25], [2.2, 0]],
        filters: [{ type: "bandpass", freq: 1500, q: 0.8 }, { type: "lowpass", freq: 500, amount: 0.3 }], tremolo: { rate: 3, depth: 0.25 },
      });
      for (let i = 0; i < 9; i++) {
        const at = 0.15 + i * 0.18 + Math.random() * 0.1;
        const f = 900 + Math.random() * 900;
        v.add({ wave: "sine", freq: [[at, f], [at + 0.04, f * 1.5]], gain: hit(at, 0.12, 0.06) });
      }
    },
  },
  whoosh: {
    level: 1,
    build: (v) => {
      v.add({
        wave: "noise", gain: [[0, 0], [0.22, 0.8], [0.6, 0]],
        filters: [{ type: "bandpass", freq: [[0, 280], [0.24, 1500], [0.6, 420]], q: 1.8 }],
      });
      v.add({ wave: "sine", freq: [[0, 180], [0.24, 480], [0.6, 200]], gain: [[0, 0], [0.22, 0.14], [0.6, 0]] });
    },
  },
  disco: {
    level: 0.93,
    build: (v) => {
      const beat = 60 / 124;
      for (let i = 0; i < 3; i++) {
        const at = i * beat;
        v.add({ wave: "sine", freq: [[at, 190], [at + 0.08, 62]], gain: hit(at, 0.6, 0.2) });
        v.add({
          wave: "sawtooth", freq: note(["A3", "C4", "D4"][i]), gain: hold(at + beat / 2, 0.24, 0.01, 0.1, 0.08),
          filters: [{ type: "lowpass", freq: [[at, 1500], [at + beat, 500]], q: 3 }],
        });
        v.add({ wave: "noise", gain: hit(at + beat / 2, 0.22, 0.12), filters: [{ type: "highpass", freq: 5000 }] });
        for (const name of ["A4", "C5", "E5"]) {
          v.add({ wave: "triangle", freq: note(name), gain: hold(at + beat * 0.75, 0.12, 0.008, 0.04, 0.06) });
        }
      }
    },
  },
  sing: {
    level: 1.5,
    build: (v) => {
      // The last note scoops up late and overdoes the vibrato, which is the joke.
      const wide: Wobble = { rate: 5.8, depth: [[0, 25], [0.6, 40], [1.2, 130]] };
      mouth(
        v,
        [[0, 330], [0.24, 330], [0.28, 392], [0.5, 392], [0.64, 500], [0.8, 523], [1.45, 518]],
        [[0, 0], [0.05, 0.5], [0.22, 0.35], [0.3, 0.5], [0.48, 0.3], [0.7, 0.6], [1.2, 0.55], [1.5, 0]],
        [[0, 600], [0.5, 650], [0.8, 900]], 1200, wide,
      );
    },
  },
  crate: {
    level: 1.35,
    build: (v) => {
      for (const at of [0, 0.13]) {
        v.add({ wave: "triangle", freq: [[at, 260], [at + 0.06, 150]], gain: hit(at, 0.55, 0.11, 0.002) });
        v.add({ wave: "noise", gain: hit(at, 0.4, 0.05, 0.002), filters: [{ type: "bandpass", freq: 900, q: 2 }] });
      }
      // An augmented chord never resolves, so it sounds like a question.
      ["C5", "E5", "G#5"].forEach((name, i) => {
        v.add({ wave: "triangle", freq: note(name), gain: hit(0.3 + i * 0.09, 0.28, i === 2 ? 0.35 : 0.14) });
      });
    },
  },
  micOn: {
    level: 0.72,
    build: (v) => {
      v.add({ wave: "sine", freq: 587, gain: hit(0, 0.25, 0.09, 0.008) });
      v.add({ wave: "sine", freq: 880, gain: hit(0.075, 0.25, 0.12, 0.008) });
    },
  },
  micOff: {
    level: 0.72,
    build: (v) => {
      v.add({ wave: "sine", freq: 880, gain: hit(0, 0.25, 0.09, 0.008) });
      v.add({ wave: "sine", freq: 587, gain: hit(0.075, 0.25, 0.12, 0.008) });
    },
  },
  heard: {
    level: 0.7,
    build: (v) => {
      v.add({ wave: "triangle", freq: note("G5"), gain: hit(0, 0.35, 0.14) });
      v.add({ wave: "triangle", freq: note("D6"), gain: hit(0.08, 0.35, 0.3) });
      v.add({ wave: "sine", freq: note("D5"), gain: hit(0.08, 0.15, 0.2) });
    },
  },
  finish: {
    level: 1.05,
    build: (v) => {
      const brass = (name: string, at: number, length: number, peak: number) => {
        const f = note(name);
        v.add({
          wave: "sawtooth", freq: [[at, f * 0.95], [at + 0.03, f]], gain: hold(at, peak, 0.018, length, 0.08 + length * 0.4),
          filters: [{ type: "lowpass", freq: [[at, 700], [at + 0.06, 2200], [at + length + 0.2, 1100]], q: 1 }],
          vibrato: { rate: 5.5, depth: [[at, 2], [at + length, 18]] },
        });
      };
      brass("G4", 0, 0.08, 0.26);
      brass("G4", 0.14, 0.08, 0.26);
      brass("C5", 0.28, 0.14, 0.3);
      brass("G4", 0.5, 0.08, 0.26);
      for (const name of ["C4", "E5", "G5", "C5"]) brass(name, 0.66, 0.75, 0.17);
      crowd(v, 0.35, 1.95, 0.22);
    },
  },
};

const BEAT = 60 / 132;
const STEP = BEAT / 4;
const STEPS_PER_BAR = 16;
/** Seconds of music kept ready. Long enough to ride out a slow frame on a cheap laptop. */
const LOOKAHEAD = 0.5;
/** Where each quarter of a beat lands. Late off-beats give the tune its bounce. */
const SWING = [0, 0.29, 0.58, 0.8];

// Eight slots a bar. Sixteen bars, so a race hears the tune about twice.
const MELODY = [
  "E5 .  G5 E5 .  C5 D5 . ", "E5 .  C5 .  G4 .  .  . ", "A4 .  C5 A4 .  F5 E5 . ", "D5 .  C5 .  E5 .  .  . ",
  "F#5 . D5 F#5 . A5 G5 . ", "F5 .  D5 .  B4 .  G4 . ", "C5 .  E5 D5 .  B4 C5 . ", "G4 .  A4 B4 .  D5 .  . ",
  "A5 .  .  E5 .  A5 .  E5", "G#5 . .  E5 .  D5 B4 . ", "C5 .  E5 .  A5 .  E5 C5", "Bb4 . C5 .  E5 .  G5 . ",
  "A5 .  F5 .  C5 .  F5 A5", "G5 .  E5 .  C5 .  .  . ", "F#5 . E5 .  D5 .  C5 . ", "B4 D5 .  F5 .  G5 .  . ",
].flatMap((bar) => bar.trim().split(/\s+/)).map((name) => (name === "." ? null : note(name)));

/** Two bass notes, then the chord from the bottom up. */
const CHORDS: Record<string, readonly number[]> = Object.fromEntries(
  Object.entries({
    C: "C3 G2 E4 G4 C5", F: "F2 C3 F4 A4 C5", D7: "D3 A2 F#4 A4 C5", G7: "G2 D3 F4 G4 B4",
    Am: "A2 E3 E4 A4 C5", E7: "E3 B2 E4 G#4 B4", C7: "C3 G2 E4 G4 Bb4",
  }).map(([name, notes]) => [name, notes.split(" ").map(note)]),
);
const HARMONY = "C C F C D7 G7 C G7 Am E7 Am C7 F C D7 G7".split(" ");

/** The race builds by adding players, so the tune itself never has to change. */
const PARTS = {
  band: { from: -1, cutoff: 1800 },
  shaker: { from: -1, cutoff: 9000 },
  tune: { from: -1, cutoff: 3200 },
  drums: { from: 0.2, cutoff: 5000 },
  echo: { from: 0.45, cutoff: 5000 },
  gallop: { from: 0.7, cutoff: 4500 },
} as const;
type Part = keyof typeof PARTS;
const PART_NAMES = Object.keys(PARTS) as Part[];
const PART_FADE_WIDTH = 0.25;

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));
const partLevel = (part: Part, intensity: number) => clamp01((intensity - PARTS[part].from) / PART_FADE_WIDTH);

export class Sfx {
  private readonly context: BaseAudioContext;
  private readonly effects: GainNode;
  private readonly talkOver: GainNode;
  private readonly parts: Record<Part, { input: AudioNode; fader: GainNode }>;
  private readonly noise: AudioBuffer;
  /** In the order they were asked for, so the first one is always the oldest. */
  private readonly voices = new Set<Voice>();
  private readonly musicVoices = new Set<Voice>();
  private timer: ReturnType<typeof setInterval> | null = null;
  private step = 0;
  private stepAt = 0;
  private intensity = 0;

  constructor(context: AudioContext, destination: AudioNode) {
    this.context = context;
    const limiter = context.createDynamicsCompressor();
    limiter.threshold.value = -12;
    limiter.knee.value = 10;
    limiter.ratio.value = 14;
    limiter.attack.value = 0.002;
    limiter.release.value = 0.16;
    // Browsers add make-up gain after a compressor; this takes it back off.
    const output = context.createGain();
    output.gain.value = 0.66;
    limiter.connect(output).connect(destination);

    this.effects = context.createGain();
    this.effects.connect(limiter);
    this.talkOver = context.createGain();
    const music = context.createGain();
    music.gain.value = 0.5;
    this.talkOver.connect(music).connect(limiter);

    const part = (name: Part) => {
      const input = context.createBiquadFilter();
      input.type = "lowpass";
      input.frequency.value = PARTS[name].cutoff;
      const fader = context.createGain();
      fader.gain.value = partLevel(name, 0);
      input.connect(fader).connect(this.talkOver);
      return { input, fader };
    };
    this.parts = {
      band: part("band"), shaker: part("shaker"), tune: part("tune"), drums: part("drums"), echo: part("echo"), gallop: part("gallop"),
    };

    this.noise = context.createBuffer(1, Math.round(context.sampleRate * 2), context.sampleRate);
    const samples = this.noise.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
  }

  play(name: SfxName, { pitch = 1, volume = 1, delay = 0 }: { pitch?: number; volume?: number; delay?: number } = {}): void {
    this.dropStale();
    for (const oldest of this.voices) {
      if (this.voices.size < MAX_VOICES) break;
      this.voices.delete(oldest);
      oldest.cut(0.02);
    }
    const { level, build } = RECIPES[name];
    build(this.voice(this.voices, this.effects, this.context.currentTime + delay, pitch, level * volume));
  }

  startMusic(): void {
    if (this.timer !== null) return;
    this.step = 0;
    this.stepAt = this.context.currentTime + 0.05;
    this.timer = setInterval(() => this.fillMusic(), 100);
    this.fillMusic();
  }

  stopMusic(): void {
    if (this.timer === null) return;
    clearInterval(this.timer);
    this.timer = null;
    for (const voice of [...this.musicVoices]) voice.cut(0.2);
  }

  /** 0 is the opening stroll, 1 is the last stretch. */
  setMusicIntensity(level: number): void {
    this.intensity = clamp01(level);
    const now = this.context.currentTime;
    for (const name of PART_NAMES) this.parts[name].fader.gain.setTargetAtTime(partLevel(name, this.intensity), now, 0.3);
  }

  /** Take `amount` (0 to 1) of the music away for `seconds`. Calling again while ducked just extends it. */
  duck(amount: number, seconds: number): void {
    const { gain } = this.talkOver;
    const now = this.context.currentTime;
    gain.cancelScheduledValues(now);
    gain.setTargetAtTime(1 - clamp01(amount), now, 0.04);
    gain.setTargetAtTime(1, now + seconds, 0.25);
  }

  private voice(group: Set<Voice>, target: AudioNode, at: number, pitch: number, volume: number): Voice {
    const voice = new Voice(this.context, target, this.noise, at, pitch, volume, (gone) => group.delete(gone));
    group.add(voice);
    return voice;
  }

  /**
   * Until the page is first clicked the audio clock stands still, and every
   * sound would queue up and go off together on that click.
   */
  private dropStale(): void {
    if (this.context.state === "running") return;
    const now = performance.now();
    for (const voice of [...this.voices]) if (now - voice.bornAt > 300) voice.cut(0.02);
  }

  private fillMusic(): void {
    const now = this.context.currentTime;
    if (this.stepAt < now) {
      // The tab was frozen. Rejoin on the beat instead of playing the backlog at once.
      const missed = Math.ceil((now - this.stepAt) / STEP);
      this.step += missed;
      this.stepAt += missed * STEP;
    }
    while (this.stepAt < now + LOOKAHEAD) {
      this.playStep(this.step % (STEPS_PER_BAR * HARMONY.length), this.stepAt);
      this.step++;
      this.stepAt += STEP;
    }
  }

  private playStep(step: number, gridAt: number): void {
    const quarter = step % 4;
    const at = gridAt + (SWING[quarter] - quarter / 4) * BEAT;
    const beat = Math.floor((step % STEPS_PER_BAR) / 4);
    const chord = CHORDS[HARMONY[Math.floor(step / STEPS_PER_BAR)]];
    const tune = step % 2 === 0 ? MELODY[step / 2] : null;
    const play = (part: Part, layer: Layer) => {
      if (partLevel(part, this.intensity) > 0) this.voice(this.musicVoices, this.parts[part].input, at, 1, 1).add(layer);
    };

    if (quarter === 0) {
      if (beat % 2 === 0) {
        const root = chord[beat / 2];
        play("band", { wave: "triangle", freq: [[0, root * 1.5], [0.03, root]], gain: hit(0, 0.36, 0.34, 0.008) });
        // The octave is the part of the bass a phone speaker can actually play.
        play("band", { wave: "triangle", freq: root * 2, gain: hit(0, 0.12, 0.2, 0.008) });
        play("drums", { wave: "sine", freq: [[0, 160], [0.07, 58]], gain: hit(0, 0.34, 0.16) });
      } else {
        for (const f of chord.slice(2)) play("band", { wave: "triangle", freq: f, gain: hit(0, 0.12, 0.13) });
        play("drums", { wave: "noise", gain: hit(0, 0.3, 0.1), filters: [{ type: "bandpass", freq: 1500, q: 0.8 }] });
      }
    }
    if (step % 2 === 0) {
      play("shaker", {
        wave: "noise", gain: hit(0, quarter === 2 ? 0.2 : 0.1, 0.05, 0.012), filters: [{ type: "highpass", freq: 4500 }],
      });
    }
    if (tune) {
      play("tune", { wave: "triangle", freq: tune, gain: hit(0, 0.24, 0.3) });
      play("tune", { wave: "square", freq: tune, gain: hit(0, 0.04, 0.07) });
      play("echo", { wave: "sine", freq: tune * 2, gain: hit(0, 0.1, 0.35) });
    }
    const climb = chord[2 + [0, 1, 2, 1][quarter]];
    play("gallop", { wave: "triangle", freq: climb * (beat === 3 ? 2 : 1), gain: hit(0, 0.1, 0.09) });
    if (quarter === 2) play("gallop", { wave: "sine", freq: 1250, gain: hit(0, 0.07, 0.04, 0.002) });
  }
}

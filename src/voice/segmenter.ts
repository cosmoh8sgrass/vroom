// Cuts live speech into phrases. Commentators pause for breath, and that gap is
// when a phrase gets sent off. Pure arithmetic on samples, so it can be tested
// without a microphone.

export const RATE = 16_000;
const FRAME = 320; // 20 ms
const FRAMES = (ms: number) => Math.round(ms / 20);

/** A phrase is sent this soon after the voice stops, before we know it is over. */
const PAUSE = FRAMES(180);
/** Silence this long means the phrase is over. */
const END = FRAMES(380);
const PRE_ROLL = FRAMES(260);
/** Shorter than this is a cough or a key press. */
const SHORTEST = FRAMES(180);
/** Somebody who never breathes still sees things happen. */
const LONGEST = FRAMES(5000);
const CALM = FRAMES(1500);

export type VoiceEvent =
  | { type: "start" }
  /** Probably finished. Worth sending now, to save the wait. */
  | { type: "pause"; audio: Int16Array; quietMs: number }
  /** They carried on: forget the last pause. */
  | { type: "resume" }
  | { type: "end" };

export class Segmenter {
  private rest = new Float32Array(0);
  private frames: Int16Array[] = [];
  private loudness: number[] = [];
  private ring: Int16Array[] = [];
  private floor = 0.004;
  private speaking = false;
  private voiced = 0;
  private quiet = 0;
  private rising = 0;
  private paused = false;
  /** 0 to 1, for the meter around the mic button. */
  level = 0;

  push(samples: Float32Array): VoiceEvent[] {
    const all = new Float32Array(this.rest.length + samples.length);
    all.set(this.rest);
    all.set(samples, this.rest.length);
    const events: VoiceEvent[] = [];
    let at = 0;
    for (; at + FRAME <= all.length; at += FRAME) this.frame(all.subarray(at, at + FRAME), events);
    this.rest = all.slice(at);
    return events;
  }

  /** The mic was switched off: whatever was being said still counts. */
  flush(): VoiceEvent[] {
    const events: VoiceEvent[] = [];
    if (this.speaking) {
      if (!this.paused && this.voiced >= SHORTEST) events.push({ type: "pause", audio: join(this.frames), quietMs: this.quiet * 20 });
      events.push({ type: "end" });
    }
    this.reset();
    this.ring = [];
    return events;
  }

  private frame(samples: Float32Array, events: VoiceEvent[]): void {
    let sum = 0;
    const pcm = new Int16Array(FRAME);
    for (let i = 0; i < FRAME; i++) {
      const s = samples[i];
      sum += s * s;
      pcm[i] = Math.max(-1, Math.min(1, s)) * 32767;
    }
    const loud = Math.sqrt(sum / FRAME);
    this.level = Math.max(Math.min(1, loud * 7), this.level * 0.86);
    // The room's own noise: quick to follow a drop, slow to follow a rise.
    if (loud < this.floor) this.floor += (loud - this.floor) * 0.25;
    else if (!this.speaking) this.floor += (loud - this.floor) * 0.012;
    else this.floor = Math.max(this.floor, this.calmest() * 0.8);
    this.floor = Math.max(0.0008, Math.min(0.03, this.floor));

    const open = loud > Math.max(0.011, this.floor * 3.4);
    const hold = loud > Math.max(0.007, this.floor * 2.1);

    if (!this.speaking) {
      this.ring.push(pcm);
      if (this.ring.length > PRE_ROLL) this.ring.shift();
      this.rising = open ? this.rising + 1 : 0;
      if (this.rising < 3) return;
      this.speaking = true;
      this.frames = this.ring;
      this.loudness = this.ring.map(() => 1);
      this.ring = [];
      this.voiced = this.rising;
      this.quiet = 0;
      events.push({ type: "start" });
      return;
    }

    this.frames.push(pcm);
    this.loudness.push(loud);
    if (hold) {
      this.voiced++;
      this.quiet = 0;
      if (this.paused) {
        this.paused = false;
        events.push({ type: "resume" });
      }
    } else this.quiet++;

    if (this.quiet === PAUSE && this.voiced >= SHORTEST) {
      this.paused = true;
      events.push({ type: "pause", audio: join(this.frames), quietMs: PAUSE * 20 });
    }
    if (this.quiet >= END) {
      const keep = this.frames.slice(-PRE_ROLL);
      events.push({ type: "end" });
      this.reset();
      this.ring = keep;
      return;
    }
    if (this.frames.length >= LONGEST) this.cut(events);
  }

  /**
   * The quietest moment of the last second and a half. Speech always has gaps
   * in it, so if even this is loud, it is a fan or a crowd and not a person.
   */
  private calmest(): number {
    return this.loudness.length < CALM ? 0 : Math.min(...this.loudness.slice(-CALM));
  }

  /** Split a long stretch at its quietest moment, so no word is cut in half. */
  private cut(events: VoiceEvent[]): void {
    let best = this.frames.length - 1;
    // In a breath everything before it is already on its way, so only the silence carries over.
    if (this.paused) best = this.frames.length - this.quiet;
    else for (let i = this.frames.length - FRAMES(1300); i < this.frames.length - 4; i++) if (this.loudness[i] < this.loudness[best]) best = i;
    const rest = this.frames.slice(best);
    const restLoud = this.loudness.slice(best);
    if (!this.paused) events.push({ type: "pause", audio: join(this.frames.slice(0, best)), quietMs: rest.length * 20 });
    events.push({ type: "end" }, { type: "start" });
    this.frames = rest;
    this.loudness = restLoud;
    this.voiced = this.paused ? 0 : rest.length;
    this.paused = false;
  }

  private reset(): void {
    this.speaking = false;
    this.paused = false;
    this.frames = [];
    this.loudness = [];
    this.voiced = 0;
    this.quiet = 0;
    this.rising = 0;
  }
}

function join(frames: Int16Array[]): Int16Array {
  const out = new Int16Array(frames.length * FRAME);
  frames.forEach((f, i) => out.set(f, i * FRAME));
  return out;
}

/**
 * Turns any microphone rate into 16 kHz by averaging, which also keeps hiss from
 * folding back in. A slower one, like a headset on a call, repeats each sample instead.
 */
export class Resampler {
  private readonly step: number;
  private at = 0;
  private sum = 0;
  private count = 0;

  constructor(from: number) {
    this.step = from / RATE;
  }

  push(input: Float32Array): Float32Array {
    const out: number[] = [];
    for (const s of input) {
      this.sum += s;
      this.count++;
      this.at++;
      if (this.at < this.step) continue;
      const value = this.sum / this.count;
      for (; this.at >= this.step; this.at -= this.step) out.push(value);
      this.sum = 0;
      this.count = 0;
    }
    return Float32Array.from(out);
  }
}

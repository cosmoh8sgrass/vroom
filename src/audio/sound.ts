import { Sfx, type SfxName } from "./sfx";

const KEY = "called-it:sound";

/**
 * One place for everything audible. Browsers stay silent until somebody
 * touches the page, so nothing here makes a sound before unlock().
 */
class Sound {
  private context: AudioContext | null = null;
  private sfx: Sfx | null = null;
  private master: GainNode | null = null;
  private voices: GainNode | null = null;
  private clips = new Map<string, Promise<AudioBuffer>>();
  private talking = new Set<AudioBufferSourceNode>();
  private music = false;
  private micLive = false;
  private listeners = new Set<() => void>();
  on = localStorage.getItem(KEY) !== "off";

  get unlocked(): boolean {
    return this.context?.state === "running";
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
  /** Changes whenever the sound button should look different. */
  snapshot = (): string => `${this.on}${this.unlocked}`;
  private changed(): void {
    for (const l of this.listeners) l();
  }

  /** Call from a click or a key press. */
  unlock(): void {
    if (!this.context) {
      this.context = new AudioContext();
      this.master = this.context.createGain();
      this.master.gain.value = this.on ? 1 : 0;
      this.master.connect(this.context.destination);
      this.sfx = new Sfx(this.context, this.master);
      this.voices = this.context.createGain();
      this.voices.gain.value = 0.95;
      this.voices.connect(this.master);
      this.context.onstatechange = () => this.changed();
      if (this.music) this.sfx.startMusic();
    }
    if (this.context.state !== "running") void this.context.resume();
  }

  toggle(): void {
    this.on = !this.on;
    localStorage.setItem(KEY, this.on ? "on" : "off");
    this.unlock();
    this.master!.gain.setTargetAtTime(this.on ? 1 : 0, this.context!.currentTime, 0.03);
    this.changed();
  }

  play(name: SfxName, options?: { pitch?: number; volume?: number; delay?: number }): void {
    if (!this.unlocked || !this.on) return;
    // Anything loud would be picked up by the open microphone.
    const volume = (options?.volume ?? 1) * (this.micLive ? 0.45 : 0.85);
    this.sfx!.play(name, { ...options, volume });
  }

  setMusic(playing: boolean, intensity = 0): void {
    this.music = playing;
    if (!this.sfx) return;
    if (playing && !this.micLive) {
      this.sfx.startMusic();
      this.sfx.setMusicIntensity(intensity);
    } else this.sfx.stopMusic();
  }

  setMicLive(live: boolean): void {
    this.micLive = live;
    if (live) {
      this.hush();
      this.sfx?.stopMusic();
    } else if (this.music) this.sfx?.startMusic();
  }

  private clip(url: string): Promise<AudioBuffer> {
    let clip = this.clips.get(url);
    if (!clip) {
      clip = fetch(url).then((r) => r.arrayBuffer()).then((b) => this.context!.decodeAudioData(b));
      clip.catch(() => this.clips.delete(url));
      this.clips.set(url, clip);
    }
    return clip;
  }

  /** Fetch a line before it is needed. */
  warm(url: string): void {
    if (this.unlocked) this.clip(url).catch(() => undefined);
  }

  /** Speak a recorded line. Resolves with its length in seconds once it starts, or 0. */
  async say(url: string, { skip = 0, interrupt = true } = {}): Promise<number> {
    if (!this.unlocked || !this.on) return 0;
    const asked = performance.now();
    const buffer = await this.clip(url).catch(() => null);
    if (!buffer || !this.unlocked) return 0;
    const late = skip + (interrupt ? 0 : (performance.now() - asked) / 1000);
    if (late >= buffer.duration) return 0;
    if (interrupt) this.hush();
    const source = this.context!.createBufferSource();
    source.buffer = buffer;
    source.connect(this.voices!);
    source.onended = () => this.talking.delete(source);
    this.talking.add(source);
    source.start(0, Math.max(0, late));
    this.sfx!.duck(0.6, buffer.duration - late);
    return buffer.duration - late;
  }

  hush(): void {
    for (const source of this.talking) source.stop();
    this.talking.clear();
  }
}

export const sound = new Sound();

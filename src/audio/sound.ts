import { recall, remember } from "../lib/storage";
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
  /** Goes up with every hush, so a line that was still loading at the time stays quiet when it arrives. */
  private hushes = 0;
  /** Goes up with every line asked for: one that arrives after a newer one was asked for is out of date. */
  private asked = 0;
  private takes = new Set<AudioBufferSourceNode>();
  private music = false;
  private micLive = false;
  private recording = false;
  private listeners = new Set<() => void>();
  on = recall(KEY) !== "off";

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
      this.session();
      // A hidden tab draws no frames, so nothing else would ever stop the tune.
      document.addEventListener("visibilitychange", () => {
        if (!document.hidden) return;
        this.setMusic(false);
        this.hush();
      });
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

  /** Unlocks, then waits until sound really runs. Gives up quickly: a silent replay beats none. */
  async ready(): Promise<void> {
    this.unlock();
    if (!this.unlocked) await Promise.race([this.context!.resume(), new Promise((done) => setTimeout(done, 800))]).catch(() => undefined);
  }

  toggle(): void {
    this.on = !this.on;
    remember(KEY, this.on ? "on" : "off");
    this.session();
    this.unlock();
    this.master!.gain.setTargetAtTime(this.on ? 1 : 0, this.context!.currentTime, 0.03);
    this.changed();
  }

  /** While a microphone is opening or open. */
  setRecording(recording: boolean): void {
    this.recording = recording;
    this.session();
  }

  /**
   * An iPhone on silent mutes web pages unless they say they play sound. Recording
   * needs a different setting, so while the mic is open the phone chooses.
   */
  private session(): void {
    const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
    if (session) session.type = this.on && !this.recording ? "playback" : "auto";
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

  /** Speak one of our own lines, cutting off the one before. True if it started. */
  async say(url: string): Promise<boolean> {
    if (!this.unlocked || !this.on) return false;
    const turn = ++this.asked;
    const hushes = this.hushes;
    const buffer = await this.clip(url).catch(() => null);
    // A caster's own recording has the stage to itself.
    if (!buffer || !this.unlocked || this.takes.size > 0 || turn !== this.asked || hushes !== this.hushes) return false;
    this.cut();
    this.start(buffer, 0, this.talking);
    return true;
  }

  /** Play a caster's recording from `skip` seconds in, keeping time with the race while it loads. */
  async playTake(url: string, skip: number): Promise<void> {
    const asked = performance.now();
    const buffer = await this.clip(url).catch(() => null);
    const from = skip + (performance.now() - asked) / 1000;
    if (!buffer || !this.unlocked || from >= buffer.duration) return;
    this.hush();
    this.start(buffer, from, this.takes);
  }

  private start(buffer: AudioBuffer, from: number, group: Set<AudioBufferSourceNode>): void {
    const source = this.context!.createBufferSource();
    source.buffer = buffer;
    source.connect(this.voices!);
    source.onended = () => group.delete(source);
    group.add(source);
    source.start(0, from);
    this.sfx!.duck(0.6, buffer.duration - from);
  }

  hush(): void {
    this.hushes++;
    this.cut();
  }

  private cut(): void {
    for (const source of this.talking) source.stop();
    this.talking.clear();
  }

  stopTakes(): void {
    for (const source of this.takes) source.stop();
    this.takes.clear();
  }
}

export const sound = new Sound();

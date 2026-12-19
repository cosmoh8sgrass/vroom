import { sound } from "../audio/sound";
import { keepAwake } from "../lib/wakelock";
import { Resampler, Segmenter } from "./segmenter";
import { MicUnavailable, type Transcriber } from "./transcribe";

export type MicState = "off" | "asking" | "live" | "blocked" | "missing" | "busy" | "spent" | "unavailable";

export interface Heard {
  text: string;
  /** From the last sound they made to the words arriving. */
  heardMs: number;
}

interface Listeners {
  state: (state: MicState) => void;
  /** True while somebody is speaking or their words are on the way. */
  talking: (talking: boolean) => void;
  heard: (heard: Heard) => void;
  /** Speech that could not be turned into words. */
  trouble: (error: unknown) => void;
}

// Runs on the audio thread and only passes samples along.
const WORKLET = `registerProcessor("tap", class extends AudioWorkletProcessor {
  process([input]) { if (input[0]) this.port.postMessage(input[0].slice(0)); return true; }
});`;

const problem = (error: unknown): MicState => (error instanceof MicUnavailable && error.reason !== "off" ? error.reason : "unavailable");

/** How long a phrase waits for the answer to the one before it. */
const IN_TURN_MS = 1500;
/** A microphone muted this long has been taken away, not just hiccuped. */
const MUTED_MS = 2000;
/** Phrases lost in a row before it is the connection or AssemblyAI, not the speaker. */
const FAILS_TO_GIVE_UP = 3;

interface Phrase { abort: AbortController; result: Promise<string>; quietSince: number }

export class Mic {
  state: MicState = "off";
  private stream: MediaStream | null = null;
  private context: AudioContext | null = null;
  private segmenter = new Segmenter();
  private current: Phrase | null = null;
  /** Settles once the latest phrase has been handed over. */
  private handed: Promise<unknown> = Promise.resolve();
  private pending = 0;
  private speaking = false;
  private recorder: MediaRecorder | null = null;
  private starting = 0;
  private failures = 0;
  /** It stopped itself because transcribing kept failing or was refused, where trying again soon won't help. */
  gaveUp = false;
  // Nobody touches a phone they are talking into, and a locked one loses its mic.
  private awake = keepAwake();

  constructor(private readonly transcriber: Pick<Transcriber, "ready" | "transcribe">, private readonly on: Listeners) {}

  get level(): number {
    return this.state === "live" ? this.segmenter.level : 0;
  }

  private set(state: MicState): void {
    this.state = state;
    if (state === "live") {
      this.failures = 0;
      this.gaveUp = false;
    }
    this.awake(state === "live");
    sound.setRecording(state === "asking" || state === "live");
    this.on.state(state);
  }

  async start(): Promise<void> {
    if (this.state === "live" || this.state === "asking") return;
    const turn = ++this.starting;
    this.set("asking");
    let stream: MediaStream;
    try {
      if (!navigator.mediaDevices) throw new DOMException("No microphone here", "NotFoundError");
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
    } catch (error) {
      if (turn === this.starting) this.set(error instanceof DOMException && error.name === "NotAllowedError" ? "blocked" : "missing");
      return;
    }
    const context = new AudioContext();
    try {
      const url = URL.createObjectURL(new Blob([WORKLET], { type: "text/javascript" }));
      // The pass comes after the permission box, or everyone who says no would use one up.
      await Promise.all([this.transcriber.ready(), context.audioWorklet.addModule(url)]);
      URL.revokeObjectURL(url);
      // Safari can hand back a paused one after all that waiting, and it would never hear a thing.
      if (context.state !== "running") await Promise.race([context.resume(), new Promise((done) => setTimeout(done, 1500))]);
      if (context.state !== "running") throw new Error("The microphone never started");
    } catch (error) {
      stream.getTracks().forEach((t) => t.stop());
      void context.close();
      if (turn === this.starting) this.set(problem(error));
      return;
    }
    if (turn !== this.starting || document.hidden) {
      stream.getTracks().forEach((t) => t.stop());
      void context.close();
      if (turn === this.starting) this.set("off");
      return;
    }
    const resampler = new Resampler(context.sampleRate);
    const tap = new AudioWorkletNode(context, "tap", { numberOfOutputs: 1, channelCount: 1 });
    tap.port.onmessage = (event: MessageEvent<Float32Array>) => this.take(resampler.push(event.data));
    context.createMediaStreamSource(stream).connect(tap);
    // Some browsers only run a node that leads somewhere. It outputs silence.
    tap.connect(context.destination);
    this.segmenter = new Segmenter();
    this.stream = stream;
    this.context = context;
    // Better off, and saying why, than "on air" and deaf.
    const lost = (state: MicState) => {
      if (this.stream !== stream) return;
      this.stop();
      this.set(state);
    };
    // A phone call or a locked screen pauses it for good.
    context.onstatechange = () => { if (context.state !== "running") lost("unavailable"); };
    const track = stream.getAudioTracks()[0];
    track?.addEventListener("ended", () => lost("missing"));
    // Another app took it, or a mute switch. Devices also mute for a moment when they hiccup.
    track?.addEventListener("mute", () => setTimeout(() => { if (track.muted) lost("unavailable"); }, MUTED_MS));
    this.set("live");
  }

  stop(): void {
    this.starting++;
    this.handle(this.segmenter.flush());
    this.speaking = false;
    this.tell();
    this.stopRecording();
    this.stream?.getTracks().forEach((t) => t.stop());
    void this.context?.close();
    this.stream = null;
    this.context = null;
    if (this.state !== "off") this.set("off");
  }

  private take(samples: Float32Array): void {
    this.handle(this.segmenter.push(samples));
  }

  private tell(): void {
    this.on.talking(this.speaking || this.pending > 0);
  }

  private handle(events: ReturnType<Segmenter["push"]>): void {
    for (const event of events) {
      if (event.type === "start") {
        this.speaking = true;
        this.tell();
        // After a long quiet the pass may have run out: fetch the next one while they talk, not after.
        void this.transcriber.ready().catch(() => undefined);
      } else if (event.type === "pause") {
        const abort = new AbortController();
        const result = this.transcriber.transcribe(event.audio, abort.signal);
        result.catch(() => undefined);
        this.current = { abort, result, quietSince: performance.now() - event.quietMs };
      } else if (event.type === "resume") {
        // They were only breathing. The longer phrase gets sent instead.
        this.current?.abort.abort();
        this.current = null;
      } else {
        this.speaking = false;
        const phrase = this.current;
        this.current = null;
        if (phrase) this.deliver(phrase);
        this.tell();
      }
    }
  }

  private deliver({ result, quietSince }: Phrase): void {
    this.pending++;
    // Answers can overtake each other, and "he" means whoever was named last. A stuck one only holds the rest so long.
    const turn = Promise.race([this.handed, new Promise((done) => setTimeout(done, IN_TURN_MS))]);
    this.handed = (async () => {
      try {
        const [text] = await Promise.all([result, turn]);
        this.failures = 0;
        if (text) this.on.heard({ text, heardMs: Math.round(performance.now() - quietSince) });
      } catch (error) {
        const live = this.state === "live";
        if (error instanceof MicUnavailable) {
          this.gaveUp = true;
          this.stop();
          this.set(problem(error));
        } else if (live && ++this.failures >= FAILS_TO_GIVE_UP) {
          // "Say it again" to a mic that can't hear anybody just has them shouting.
          this.gaveUp = true;
          this.stop();
          this.set("unavailable");
          // The phrases still on their way when it gave up fail too, and nobody is listening any more.
        } else if (live) this.on.trouble(error);
      } finally {
        this.pending--;
        this.tell();
      }
    })().catch(() => undefined);
  }

  // ---------- a recording of your own voice, kept on this device unless you share it ----------

  /** Record from now until stopRecording. Resolves with the whole take. */
  record(): Promise<Blob> | null {
    if (!this.stream || typeof MediaRecorder === "undefined") return null;
    this.stopRecording();
    const type = ["audio/webm;codecs=opus", "audio/mp4"].find((t) => MediaRecorder.isTypeSupported(t));
    const recorder = new MediaRecorder(this.stream, { ...(type ? { mimeType: type } : {}), audioBitsPerSecond: 32_000 });
    const parts: Blob[] = [];
    const take = new Promise<Blob>((resolve) => {
      recorder.ondataavailable = (e) => parts.push(e.data);
      recorder.onstop = () => resolve(new Blob(parts, { type: recorder.mimeType.split(";")[0] }));
    });
    recorder.start();
    this.recorder = recorder;
    return take;
  }

  stopRecording(): void {
    if (this.recorder && this.recorder.state !== "inactive") this.recorder.stop();
    this.recorder = null;
  }
}

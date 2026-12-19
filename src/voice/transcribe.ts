import { RATE } from "./segmenter";

// Speech goes straight from this browser to AssemblyAI with a short-lived pass
// from our server. Nothing is sent unless the mic button is on.

const URL = "https://sync.assemblyai.com/v1/transcribe";
const MODEL = "universal-3-6-pro";
/** Names and verbs the race understands, so "Crab" isn't heard as "grab". */
const KEYTERMS = [
  "Moose", "Grandma", "Toast", "Pigeon", "Crab", "Kevin", "slips", "trips", "banana", "jetpack", "trampoline", "tractor", "abducted by aliens",
  "explodes", "teleports", "falls asleep", "swaps places", "takes the lead", "overtakes", "piggyback", "earthquake", "disco", "blizzard", "lava",
];

/** Swap the pass this long before it runs out, so no phrase ever waits for a new one. */
const RENEW_MS = 20_000;
/** A phrase usually comes back as words in under a second. This long, and it is not coming. */
const ANSWER_MS = 8000;

export type Pass = { status: "ok"; token: string; lastsMs: number } | { status: "busy" | "spent" | "off" };

export class MicUnavailable extends Error {
  constructor(readonly reason: "busy" | "spent" | "off") {
    super(`Microphone calls are ${reason}`);
  }
}

export function wav(pcm: Int16Array): Blob {
  const head = new DataView(new ArrayBuffer(44));
  const text = (at: number, s: string) => { for (let i = 0; i < s.length; i++) head.setUint8(at + i, s.charCodeAt(i)); };
  text(0, "RIFF");
  head.setUint32(4, 36 + pcm.byteLength, true);
  text(8, "WAVEfmt ");
  head.setUint32(16, 16, true);
  head.setUint16(20, 1, true);
  head.setUint16(22, 1, true);
  head.setUint32(24, RATE, true);
  head.setUint32(28, RATE * 2, true);
  head.setUint16(32, 2, true);
  head.setUint16(34, 16, true);
  text(36, "data");
  head.setUint32(40, pcm.byteLength, true);
  return new Blob([head.buffer, pcm.buffer as ArrayBuffer], { type: "audio/wav" });
}

export class Transcriber {
  private pass: Promise<Pass> | null = null;
  /** On this page's own stopwatch, which no wrong computer clock can upset. */
  private endsAt = 0;
  private renewing = false;
  private warmed = false;

  constructor(private readonly getPass: () => Promise<Pass>) {}

  /**
   * The first phrase would also pay for finding AssemblyAI, connecting and asking its permission to send
   * the headers: about half a second. Done while the mic comes on instead, with no sound sent.
   */
  private warm(): void {
    if (this.warmed) return;
    this.warmed = true;
    // The permission check only looks at which headers there are, and the answer is kept for an hour.
    void fetch(URL, { method: "OPTIONS", headers: { Authorization: "warm-up", "X-AAI-Model": MODEL } }).catch(() => undefined);
  }

  private async ask(): Promise<Pass> {
    const next = await this.getPass();
    if (next.status === "ok") this.endsAt = performance.now() + next.lastsMs;
    return next;
  }

  /** Ask for the pass before the first word, so nobody waits for it. */
  async ready(): Promise<string> {
    this.warm();
    const current = this.pass ? await this.pass.catch(() => null) : null;
    const left = this.endsAt - performance.now();
    if (current?.status !== "ok" || left < 0) this.pass = this.ask();
    else if (left < RENEW_MS) this.renew();
    const pass = await this.pass!;
    if (pass.status !== "ok") {
      this.pass = null;
      throw new MicUnavailable(pass.status);
    }
    return pass.token;
  }

  private renew(): void {
    if (this.renewing) return;
    this.renewing = true;
    this.ask()
      .then((next) => { if (next.status === "ok") this.pass = Promise.resolve(next); })
      .catch(() => undefined)
      .finally(() => { this.renewing = false; });
  }

  async transcribe(pcm: Int16Array, signal: AbortSignal): Promise<string> {
    // A request lost on a bad connection never answers, and would leave the talking sign on for good.
    const stop = new AbortController();
    const gone = new Promise<never>((_, fail) => stop.signal.addEventListener("abort", () => fail(stop.signal.reason as Error)));
    const late = setTimeout(() => stop.abort(new DOMException("No words back from AssemblyAI in time", "TimeoutError")), ANSWER_MS);
    const cancel = () => stop.abort(signal.reason);
    signal.addEventListener("abort", cancel);
    if (signal.aborted) cancel();
    try {
      for (let attempt = 0; ; attempt++) {
        const token = await Promise.race([this.ready(), gone]);
        const form = new FormData();
        const config = { keyterms_prompt: KEYTERMS, language_codes: ["en"], prompt: "Live commentary of a silly cartoon race." };
        form.append("config", new Blob([JSON.stringify(config)], { type: "application/json" }));
        form.append("audio", wav(pcm), "phrase.wav");
        const response = await fetch(URL, { method: "POST", headers: { Authorization: token, "X-AAI-Model": MODEL }, body: form, signal: stop.signal });
        if (response.ok) return ((await response.json()) as { text?: string }).text?.trim() ?? "";
        // This laptop may have slept, and the stopwatch with it.
        if (response.status === 401 && attempt === 0) {
          this.pass = null;
          continue;
        }
        // Saying it again won't help with these, so the desk says what is really wrong.
        if (response.status === 429) throw new MicUnavailable("busy");
        // Out of credit, or a pass refused even when fresh.
        if (response.status === 401 || response.status === 402 || response.status === 403) throw new MicUnavailable("off");
        throw new Error(`AssemblyAI said ${response.status}`);
      }
    } finally {
      clearTimeout(late);
      signal.removeEventListener("abort", cancel);
    }
  }
}

let shared: Transcriber | undefined;
/** One per tab, so moving to another track doesn't use up another pass. */
export const transcriber = (getPass: () => Promise<Pass>): Transcriber => (shared ??= new Transcriber(getPass));

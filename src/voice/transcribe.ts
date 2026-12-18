import { serverNow } from "../lib/clock";
import { RATE } from "./segmenter";

// Speech goes straight from this browser to AssemblyAI with a short-lived pass
// from our server. Nothing is sent unless the mic button is on.

const URL = "https://sync.assemblyai.com/v1/transcribe";
/** Names and verbs the race understands, so "Crab" isn't heard as "grab". */
const KEYTERMS = [
  "Moose", "Grandma", "Toast", "Pigeon", "Crab", "Kevin", "slips", "trips", "banana", "jetpack", "trampoline", "tractor", "abducted by aliens",
  "explodes", "teleports", "falls asleep", "swaps places", "takes the lead", "overtakes", "piggyback", "earthquake", "disco", "blizzard", "lava",
];

/** Swap the pass this long before it runs out, so no phrase ever waits for a new one. */
const RENEW_MS = 60_000;

export type Pass = { status: "ok"; token: string; expiresAt: number } | { status: "busy" | "off" };

export class MicUnavailable extends Error {
  constructor(readonly reason: "busy" | "off") {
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
  private renewing = false;

  constructor(private readonly getPass: () => Promise<Pass>) {}

  /** Ask for the pass before the first word, so nobody waits for it. */
  async ready(): Promise<string> {
    const current = this.pass ? await this.pass.catch(() => null) : null;
    if (!current || current.status !== "ok" || current.expiresAt < serverNow()) this.pass = this.getPass();
    else if (current.expiresAt < serverNow() + RENEW_MS) this.renew();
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
    this.getPass()
      .then((next) => { if (next.status === "ok") this.pass = Promise.resolve(next); })
      .catch(() => undefined)
      .finally(() => { this.renewing = false; });
  }

  async transcribe(pcm: Int16Array, signal: AbortSignal): Promise<string> {
    for (let attempt = 0; ; attempt++) {
      const token = await this.ready();
      const form = new FormData();
      const config = { keyterms_prompt: KEYTERMS, language_codes: ["en"], prompt: "Live commentary of a silly cartoon race." };
      form.append("config", new Blob([JSON.stringify(config)], { type: "application/json" }));
      form.append("audio", wav(pcm), "phrase.wav");
      const response = await fetch(URL, { method: "POST", headers: { Authorization: token, "X-AAI-Model": "universal-3-6-pro" }, body: form, signal });
      if (response.ok) return ((await response.json()) as { text?: string }).text?.trim() ?? "";
      // A pass can run out early if this computer's clock is wrong.
      if (response.status === 401 && attempt === 0) {
        this.pass = null;
        continue;
      }
      throw new Error(`AssemblyAI said ${response.status}`);
    }
  }
}

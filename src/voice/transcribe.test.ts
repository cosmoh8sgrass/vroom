import { afterEach, expect, test, vi } from "vitest";
import { MicUnavailable, Transcriber } from "./transcribe";

afterEach(() => vi.unstubAllGlobals());

/** What one phrase turns into when AssemblyAI answers every phrase with this status. */
async function outcome(status: number): Promise<string> {
  vi.stubGlobal("fetch", (_url: string, init: RequestInit) => Promise.resolve(new Response(init.method === "OPTIONS" ? null : "{}", { status: init.method === "OPTIONS" ? 200 : status })));
  const transcriber = new Transcriber(async () => ({ status: "ok", token: "pass", lastsMs: 100_000 }));
  try {
    await transcriber.transcribe(new Int16Array(320), new AbortController().signal);
    return "words";
  } catch (error) {
    return error instanceof MicUnavailable ? error.reason : "a plain failure";
  }
}

test.each([
  [429, "busy"],
  [402, "off"],
  [403, "off"],
  // Even with a fresh pass.
  [401, "off"],
])("AssemblyAI answering %i means the mic is %s, not that the speaker mumbled", async (status, reason) => {
  expect(await outcome(status)).toBe(reason);
});

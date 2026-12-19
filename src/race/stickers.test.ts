import { afterEach, expect, it, vi } from "vitest";
import { Stickers } from "./stickers";

afterEach(() => vi.unstubAllGlobals());

/** A canvas that draws nothing, and reads back as a solid square, so every picture makes a sticker. */
function fakeCanvas() {
  const canvas = { width: 0, height: 0, getContext: () => context };
  const context: unknown = new Proxy({}, {
    get: (_, key) => key === "getImageData"
      ? (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4).map((_, i) => (i % 4 === 3 ? 255 : 0)) })
      : key === "measureText" ? () => ({ width: 0 }) : () => undefined,
    set: () => true,
  });
  return canvas;
}

it("swaps in a redrawn picture of a thing, even with the old one already up", async () => {
  const fetched: string[] = [];
  vi.stubGlobal("document", { createElement: fakeCanvas });
  vi.stubGlobal("createImageBitmap", async () => ({ close: () => undefined }));
  vi.stubGlobal("fetch", async (url: string) => { fetched.push(url); return new Response("picture"); });
  const stickers = new Stickers();

  stickers.update([{ word: "kazoo", status: "ready", url: "https://pictures/old" }]);
  await vi.waitFor(() => expect(stickers.pop("kazoo")).toBeLessThan(1));
  const old = stickers.get("kazoo");

  stickers.update([{ word: "kazoo", status: "ready", url: "https://pictures/new" }]);
  await vi.waitFor(() => expect(stickers.get("kazoo")).not.toBe(old));
  expect(fetched).toEqual(["https://pictures/old", "https://pictures/new"]);
});

it("keeps the newest picture when an older one finishes loading after it", async () => {
  vi.stubGlobal("document", { createElement: fakeCanvas });
  vi.stubGlobal("createImageBitmap", async () => ({ close: () => undefined }));
  const answers = new Map<string, () => void>();
  vi.stubGlobal("fetch", (url: string) => new Promise<Response>((done) => answers.set(url, () => done(new Response(url)))));
  const stickers = new Stickers();

  stickers.update([{ word: "kazoo", status: "ready", url: "https://pictures/old" }]);
  stickers.update([{ word: "kazoo", status: "ready", url: "https://pictures/new" }]);
  answers.get("https://pictures/new")!();
  await vi.waitFor(() => expect(stickers.pop("kazoo")).toBeLessThan(1));
  const newest = stickers.get("kazoo");
  answers.get("https://pictures/old")!();
  await new Promise((done) => setTimeout(done, 20));
  expect(stickers.get("kazoo")).toBe(newest);
});

import { expect, test } from "vitest";
import { RACERS } from "../shared/cast";
import { HOUSE_LINES } from "../shared/house";
import { casterName as nameInBrowser } from "../shared/names";
import { THINGS } from "../shared/things";
import { casterName, cleanText } from "./text";

test("a browser works out its own caster name, and it is the one the server always gave it", () => {
  // Names already on the museum wall and in replays came from these exact ids before the browser knew how.
  const before = {
    "anna-secret-browser-id": "Thunder Kettle",
    "ben-secret-browser-id": "Panicky Otter",
    "0f8fad5b-d9cb-469f-a165-70867728950e": "Booming Pickle",
    "7c9e6679-7425-40de-944b-e07fc1f90ae7": "Thunder Otter",
    "made-up-browser-7": "Thunder Mango",
    "rush-42": "Dramatic Kettle",
  };
  for (const [id, name] of Object.entries(before)) {
    expect(casterName(id)).toBe(name);
    expect(nameInBrowser(id)).toBe(name);
  }
});

test("the swear filter never stars out a racer, a thing from the list or a house line", () => {
  const innocent = [
    ...[...THINGS.keys()].map((thing) => `Kevin is chased by a ${thing}`),
    ...RACERS.flatMap((r) => r.aliases.map((name) => `${name} falls over`)),
    ...HOUSE_LINES.map((l) => l.text),
  ];
  expect(innocent.filter((line) => cleanText(line) !== line)).toEqual([]);
});

test("spelling a swear word out doesn't get it past the filter", () => {
  for (const dirty of ["f u c k", "f.u.c.k", "f-u-c-k", "fu.ck", "F _ U _ C _ K"]) expect(cleanText(`Kevin trips ${dirty} you`)).toBe("Kevin trips **** you");
  expect(cleanText("heil hitler Kevin trips")).toBe("**** ****** Kevin trips");
  for (const clean of ["Kevin gets hit", "Push it, Kevin. Push it", "3... 2... 1... go Kevin", "It hails on K.E.V.I.N."]) expect(cleanText(clean)).toBe(clean);
});

test("text that could scramble the screen comes out plain", () => {
  // Right-to-left override, stacked accents, and the length limit landing in the middle of an emoji.
  expect(cleanText("\u202EKevin falls")).toBe("Kevin falls");
  expect(cleanText("K\u0336\u0337\u0338evin falls")).toBe("Kevin falls");
  expect(cleanText(`Kevin${"\u0e49\u20d2".repeat(30)} falls`)).toBe("Kevin falls");
  expect(cleanText("a".repeat(218) + "🦀🦀🦀")).toBe("a".repeat(218) + "🦀🦀");
  expect(cleanText("\uD83E Kevin falls")).toBe("Kevin falls");
  expect(cleanText("Kevin eats a crème brûlée 🦀")).toBe("Kevin eats a crème brûlée 🦀");
});

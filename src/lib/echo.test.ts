import { expect, test } from "vitest";
import { HOUSE_LINES, WINNER_LINES } from "../../shared/house";
import { echoes } from "./echo";

const spoken = [...HOUSE_LINES, ...WINNER_LINES].map((l) => l.text);

test.each(["Kevin takes the lead!", "nobody can believe it", "Moose is taking a nap.", "Crab is dancing", "Kevin is furious!", "Grandma wins it!"])(
  "%s, one sentence of a line we read out, is an echo",
  (heard) => expect(echoes(heard, spoken)).toBe(true),
);

test.each(["Kevin takes a nap", "Crab is dancing with Grandma", "Toast trips over a trombone"])("%s is somebody calling the race", (heard) => {
  expect(echoes(heard, spoken)).toBe(false);
});

test.each([
  ["Moose takes the lead", "Kevin takes the lead! Nobody can believe it."],
  ["Toast slips on a banana", "Moose slips on a banana!"],
  ["Nana takes the lead", "Kevin takes the lead! Nobody can believe it."],
])("%s, right after we said %s, names somebody else and is a call", (heard, line) => {
  expect(echoes(heard, [line])).toBe(false);
});

test("a piece of a long recap is still the recap", () => {
  const recap = "Moose was flattened by a piano and Toast caught fire. An inquiry will follow.";
  expect(echoes("and Toast caught fire", [recap], true)).toBe(true);
  expect(echoes("and Toast caught fire", [recap])).toBe(false);
  // Somebody else's runner, or a call that only shares a word or two, is still a call.
  expect(echoes("and Kevin caught fire", [recap], true)).toBe(false);
  expect(echoes("Toast explodes", [recap], true)).toBe(false);
});

test("a call that borrows words from two sentences of the recap is still a call", () => {
  const recap = "Kevin tripped over a banana and fell flat, and still won! Moose and Toast caught fire. That is racing.";
  expect(echoes("Moose trips over a banana", [recap], true)).toBe(false);
  expect(echoes("Toast trips over a banana", [recap], true)).toBe(false);
  expect(echoes("Moose and Toast caught fire", [recap], true)).toBe(true);
  expect(echoes(recap, [recap], true)).toBe(true);
});

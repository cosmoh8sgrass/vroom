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

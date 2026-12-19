import { parseCall } from "./parser";
import { makeRandom, type TimedCall } from "./sim";

// When nobody has the mic, the house caster calls the race, so the page is
// never silent or empty. The plan comes from the race seed: every screen hears
// the same lines at the same time and nothing is written to the database.
// The spoken versions are made once with AssemblyAI text to speech.

export interface HouseLine { key: string; text: string }

export const HOUSE_LINES: readonly HouseLine[] = [
  { key: "moose-banana", text: "Moose slips on a banana!" },
  { key: "moose-nap", text: "Moose is taking a nap. In the middle of a race." },
  { key: "moose-jetpack", text: "Moose has found a jetpack!" },
  { key: "moose-giant", text: "Moose becomes absolutely enormous!" },
  { key: "moose-love", text: "Moose falls in love with a traffic cone." },
  { key: "grandma-tractor", text: "Grandma steals a tractor!" },
  { key: "grandma-tea", text: "Grandma stops for a cup of tea." },
  { key: "grandma-kevin", text: "Grandma kicks Kevin!" },
  { key: "grandma-trombone", text: "Grandma picks up a trombone." },
  { key: "grandma-asleep", text: "Grandma has fallen asleep at the wheel." },
  { key: "toast-fire", text: "Toast is on fire!" },
  { key: "toast-toaster", text: "Toast turns into a toaster." },
  { key: "toast-wind", text: "Toast gets a second wind!" },
  { key: "toast-confused", text: "Toast looks very confused." },
  { key: "toast-explodes", text: "Toast explodes!" },
  { key: "pigeon-aliens", text: "The pigeon has been abducted by aliens!" },
  { key: "pigeon-croissant", text: "Pigeon stops for a croissant." },
  { key: "pigeon-flies", text: "Pigeon remembers it can fly!" },
  { key: "pigeon-selfie", text: "Pigeon takes a selfie." },
  { key: "pigeon-crab", text: "Pigeon swaps places with Crab!" },
  { key: "crab-wrong", text: "Crab is running the wrong way!" },
  { key: "crab-shark", text: "Crab is being chased by a shark!" },
  { key: "crab-dances", text: "Crab is dancing. Nobody knows why." },
  { key: "crab-tiny", text: "Crab shrinks!" },
  { key: "crab-skateboard", text: "Crab hops on a skateboard!" },
  { key: "kevin-fridge", text: "Kevin is crushed by a fridge!" },
  { key: "kevin-call", text: "Kevin gets a phone call from work." },
  { key: "kevin-parking", text: "Kevin is furious! Someone took his parking space." },
  { key: "kevin-lead", text: "Kevin takes the lead! Nobody can believe it." },
  { key: "kevin-coffee", text: "Kevin drinks an espresso!" },
  { key: "kevin-hole", text: "Kevin falls down a hole." },
];

export const INTRO_LINE: HouseLine = { key: "intro", text: "And they're off!" };
export const WINNER_LINES: readonly HouseLine[] = [
  { key: "win-0", text: "Moose wins it! Those are some happy antlers." },
  { key: "win-1", text: "Grandma wins it! Dinner is at five." },
  { key: "win-2", text: "Toast wins it! Golden on both sides." },
  { key: "win-3", text: "Pigeon wins it! And it has left a mark on the trophy." },
  { key: "win-4", text: "Crab wins it! Sideways, the whole way." },
  { key: "win-5", text: "Kevin wins it! He will mention this at work." },
];
export const ALL_SPOKEN_LINES: readonly HouseLine[] = [INTRO_LINE, ...HOUSE_LINES, ...WINNER_LINES];

export interface HouseCall extends TimedCall { key: string; text: string }

const PARSED = new Map(HOUSE_LINES.map((l) => [l.key, parseCall(l.text).events]));
const HOUSE_ID = "house:";
export const isHouseCall = (id: string) => id.startsWith(HOUSE_ID);

export function planHouse(seed: number): HouseCall[] {
  const random = makeRandom(seed ^ 0x5bd1e995);
  const pool = [...HOUSE_LINES];
  const plan: HouseCall[] = [];
  for (let at = 2600; at < 36_000; at += 3600 + random() * 1600) {
    const [line] = pool.splice(Math.floor(random() * pool.length), 1);
    if (!line) break;
    const atMs = Math.round(at);
    plan.push({ id: `${HOUSE_ID}${line.key}`, key: line.key, text: line.text, atMs, events: PARSED.get(line.key)! });
  }
  return plan;
}

/** The house caster waits this long after somebody speaks before filling in. */
export const HOUSE_WAITS_MS = 9000;

/**
 * Everything that happens in a race: what people said, plus the house caster
 * wherever people have gone quiet. Browsers and the server both use this, so
 * they always agree.
 */
export function allCalls(seed: number, calls: readonly TimedCall[]): TimedCall[] {
  const quiet = (at: number) => !calls.some((c) => c.atMs <= at && at - c.atMs < HOUSE_WAITS_MS);
  return [...planHouse(seed).filter((h) => quiet(h.atMs)), ...calls];
}

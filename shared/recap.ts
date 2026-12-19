import { RACERS } from "./cast";
import { withArticle, type EffectId } from "./effects";
import { isHouseCall } from "./house";
import { makeRandom, type Moment, type RaceState } from "./sim";

// The few words the house caster says after a race somebody called: what the
// callers did to the runners. Built from what happened in the race, never from
// what people typed, so it is always safe to read out loud.

const PAST: Partial<Record<EffectId, (thing: string, other: string) => string>> = {
  sleep: () => "took a nap",
  trip: () => "fell flat",
  hole: () => "fell down a hole",
  ufo: () => "was taken by aliens",
  zap: () => "was struck by lightning",
  explode: () => "exploded",
  fire: () => "caught fire",
  freeze: () => "froze solid",
  backwards: () => "ran the wrong way",
  cry: () => "had a little cry",
  phone: () => "took a phone call",
  dance: () => "stopped to dance",
  fart: () => "did something unforgivable",
  giant: () => "became enormous",
  tiny: () => "shrank",
  teleport: () => "bent the laws of physics",
  stuck: () => "got stuck",
  dizzy: () => "got very confused",
  tired: () => "ran out of puff",
  stop: () => "stopped dead",
  scared: () => "panicked",
  angry: () => "lost the plot",
  celebrate: () => "celebrated far too early",
  dropback: () => "drifted to the back",
  spin: () => "spun out",
  sing: () => "burst into song",
  ghost: () => "turned invisible",
  clone: () => "multiplied",
  boost: () => "found another gear",
  fly: () => "took off",
  lead: () => "went for the lead",
  love: (thing, other) => (other || thing ? `fell in love with ${other || thing}` : "fell in love"),
  tripOver: (thing) => `tripped over ${thing}`,
  drop: (thing) => `was flattened by ${thing}`,
  chasedBy: (thing) => `was chased by ${thing}`,
  eatenBy: (thing) => `was swallowed by ${thing}`,
  eat: (thing) => `ate ${thing}`,
  ride: (thing) => `rode ${thing}`,
  become: (thing) => `turned into ${thing}`,
  wear: (thing) => `wore ${thing}`,
  hold: (thing) => `carried ${thing}`,
  throw: (thing, other) => `threw ${thing} at ${other}`,
  kick: (_, other) => `walloped ${other}`,
  swap: (_, other) => `swapped places with ${other}`,
  fight: (_, other) => `fought ${other}`,
  piggyback: (_, other) => `rode on ${other}`,
  hug: (_, other) => `hugged ${other}`,
  chase: (_, other) => `chased ${other}`,
  overtake: (_, other) => `overtook ${other}`,
};
/** A winner who only had these just won. Anything else and they "still won". */
const NOT_A_SETBACK = new Set<string>(["boost", "fly", "lead", "ride", "overtake", "kick", "throw", "chase", "piggyback"]);

const WORLD_PAST: Partial<Record<EffectId, string>> = {
  rain: "It poured with rain", snow: "It snowed", storm: "A storm blew through", night: "The lights went out", disco: "The track turned into a disco",
  earthquake: "The ground shook", lowgravity: "Gravity switched off", slowmo: "Time slowed down", wind: "A gale blew through", fog: "The fog rolled in",
  lava: "The floor was lava", confetti: "It rained confetti",
};

const QUIPS = ["We wish them well.", "An inquiry will follow.", "That is racing.", "The insurers have been told.", "Nobody saw that coming."];
const CALM = ["What a race.", "Extraordinary scenes."];

interface Tale { name: string; lines: string[]; count: number; newest: number; setback: boolean }

/** What people's calls did to one runner: each different thing once, newest last. */
function tale(called: Moment[], who: number): Tale {
  const said: string[] = [];
  let newest = -1;
  let setback = false;
  for (const m of called) {
    const line = m.who === who ? PAST[m.type as EffectId]?.(m.thing ? withArticle(m.thing) : "", m.other === undefined ? "" : RACERS[m.other].name) : undefined;
    if (!line) continue;
    said.push(line);
    newest = m.tick;
    setback ||= !NOT_A_SETBACK.has(m.type);
  }
  return { name: RACERS[who].name, lines: [...new Set(said.reverse())].reverse(), count: said.length, newest, setback };
}

const and = (lines: string[]) => lines.join(" and ");

/** The runners who got the worst of it, worst first, in at most `room` short clauses. */
function others(hit: Tale[], room: number): string {
  if (hit.length === 0) return "";
  const [a, b] = hit;
  if (!b || room === 1) return `${a.name} ${and(a.lines.slice(-room))}`;
  const line = a.lines.at(-1)!;
  // "Moose and Toast caught fire", not "Moose caught fire and Toast caught fire".
  return line === b.lines.at(-1) ? `${a.name} and ${b.name} ${line.replace(/^was\b/, "were")}` : `${a.name} ${line} and ${b.name} ${b.lines.at(-1)}`;
}

export function recap(state: RaceState, seed: number): string {
  const random = makeRandom(seed ^ 0x2545f491);
  const pick = <T>(list: readonly T[]): T => list[Math.floor(random() * list.length)]!;
  // The house caster only fills the quiet. What people called is the story.
  const called = state.moments.filter((m) => m.call !== undefined && !isHouseCall(m.call));
  const winner = state.finishers[0];
  const tales = RACERS.map((r) => tale(called, r.id));
  const won = tales[winner];
  const mine = won.lines.slice(-2);
  // Ties go to whoever it happened to last: the freshest disaster is the one people remember.
  const hit = tales.filter((t, id) => id !== winner && t.count > 0).sort((a, b) => b.count - a.count || b.newest - a.newest);
  const weather = called.filter((m) => WORLD_PAST[m.type as EffectId]).at(-1);
  const rest = others(hit, mine.length === 2 ? 1 : 2) || (weather ? WORLD_PAST[weather.type as EffectId]! : "");
  // The podium already says who won, so an untouched winner gets a line of its own.
  // A kick or a chase aimed at the winner is told from the other runner's side, so it isn't in the winner's own lines.
  const targeted = called.some((m) => m.other === winner);
  const opening =
    mine.length > 0 ? `${won.name} ${and(mine)}, and ${won.setback ? "still " : ""}won!`
    : targeted ? `${won.name} took all that and won anyway!`
    : `Not one of you laid a finger on ${won.name}.`;
  return [opening, rest && `${rest}.`, pick(hit.length > 0 || mine.length > 0 ? QUIPS : CALM)].filter(Boolean).join(" ");
}

import { RACERS } from "./cast";
import { withArticle, type EffectId } from "./effects";
import { makeRandom, type Moment, type RaceState } from "./sim";

// The few words the house caster says after a race somebody called. Built from
// what happened in the race, never from what people typed, so it is always safe
// to read out loud.

const PAST: Partial<Record<EffectId, (m: Moment, thing: string, other: string) => string>> = {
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
  tripOver: (_, thing) => `tripped over ${thing}`,
  drop: (_, thing) => `was flattened by ${thing}`,
  chasedBy: (_, thing) => `was chased by ${thing}`,
  eatenBy: (_, thing) => `was swallowed by ${thing}`,
  eat: (_, thing) => `ate ${thing}`,
  ride: (_, thing) => `rode ${thing}`,
  become: (_, thing) => `turned into ${thing}`,
  wear: (_, thing) => `wore ${thing}`,
  hold: (_, thing) => `carried ${thing}`,
  kick: (_, __, other) => `walloped ${other}`,
  swap: (_, __, other) => `swapped places with ${other}`,
  fight: (_, __, other) => `fought ${other}`,
  piggyback: (_, __, other) => `rode on ${other}`,
};

function story(state: RaceState, who: number, limit: number): string {
  const seen = new Set<string>();
  for (const m of state.moments) {
    if (m.who !== who || m.type === "finish" || m.type === "start") continue;
    const line = PAST[m.type]?.(m, m.thing ? withArticle(m.thing) : "", m.other === undefined ? "" : RACERS[m.other]!.name);
    if (line) seen.add(line);
  }
  const lines = [...seen].slice(-limit);
  return lines.length < 2 ? (lines[0] ?? "") : `${lines.slice(0, -1).join(", ")} and ${lines[lines.length - 1]}`;
}

export function recap(state: RaceState, seed: number): string {
  const random = makeRandom(seed ^ 0x2545f491);
  const pick = <T>(list: readonly T[]): T => list[Math.floor(random() * list.length)]!;
  const winner = state.finishers[0]!;
  const name = RACERS[winner]!.name;
  const how = story(state, winner, 2);
  const opening = how ? `${name} ${how}, and still won.` : `${name} wins, and somehow nothing happened to ${name} at all.`;
  const others = RACERS.filter((r) => r.id !== winner)
    .map((r) => ({ name: r.name, count: state.moments.filter((m) => m.who === r.id && PAST[m.type as EffectId]).length, text: story(state, r.id, 2) }))
    .filter((r) => r.text)
    .sort((a, b) => b.count - a.count);
  const worst = others[0];
  const closing = worst ? `${worst.name} ${worst.text}. ${pick(["We wish them well.", "An inquiry will follow.", "That is racing.", "The insurers have been told.", "Nobody saw that coming."])}` : pick(["What a race.", "Extraordinary scenes."]);
  return `${opening} ${closing}`;
}

import { RACERS } from "../../shared/cast";

const words = (text: string): string[] => text.toLowerCase().match(/[a-z']+/g) ?? [];
const RUNNER = new Map(RACERS.flatMap((r) => r.aliases.map((a): [string, number] => [a, r.id])));
const runners = (said: string[]): Set<number> => new Set(said.flatMap((w) => RUNNER.get(w.replace(/'s?$/, "")) ?? []));

/** Did a microphone just hear one of these lines read out, rather than somebody calling the race? */
export function echoes(heard: string, spoken: readonly string[]): boolean {
  const said = words(heard);
  const named = runners(said);
  // A breath between two sentences is enough to make the microphone send them on their own.
  const lines = spoken.flatMap((line) => [line, ...line.split(/(?<=[.!?])\s+/)]);
  return said.length > 0 && lines.some((line) => {
    const all = words(line);
    // "Moose takes the lead" right after we said Kevin did is somebody joining in, however many words they share.
    const theirs = runners(all);
    if ([...named].some((id) => !theirs.has(id))) return false;
    return said.filter((w) => all.includes(w)).length >= Math.max(2, Math.max(said.length, all.length) * 0.7);
  });
}

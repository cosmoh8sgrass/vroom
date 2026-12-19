import { RACERS } from "../../shared/cast";

const words = (text: string): string[] => text.toLowerCase().match(/[a-z']+/g) ?? [];
const RUNNER = new Map(RACERS.flatMap((r) => r.aliases.map((a): [string, number] => [a, r.id])));
const runners = (said: string[]): Set<number> => new Set(said.flatMap((w) => RUNNER.get(w.replace(/'s?$/, "")) ?? []));

/**
 * Did a microphone just hear one of these lines read out, rather than somebody calling the race?
 * In part mode a few words from the middle of a line count too: a long recap reaches the mic in pieces.
 */
export function echoes(heard: string, spoken: readonly string[], part = false): boolean {
  const said = words(heard);
  const named = runners(said);
  const close = (line: string, piece: boolean) => {
    const all = words(line);
    // "Moose takes the lead" right after we said Kevin did is somebody joining in, however many words they share.
    const theirs = runners(all);
    if ([...named].some((id) => !theirs.has(id))) return false;
    const shared = said.filter((w) => all.includes(w)).length;
    if (piece) return said.length >= 3 && shared >= said.length * 0.8;
    return shared >= Math.max(2, Math.max(said.length, all.length) * 0.7);
  };
  return said.length > 0 && spoken.some((line) => {
    // A breath between two sentences is enough to make the microphone send them on their own.
    const sentences = line.split(/(?<=[.!?])\s+/);
    // A piece is looked for one sentence at a time: words from all over a long recap make up new calls.
    return [line, ...sentences].some((l) => close(l, false)) || (part && sentences.some((s) => close(s, true)));
  });
}

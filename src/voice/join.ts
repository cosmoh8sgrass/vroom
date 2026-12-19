import { RACERS } from "../../shared/cast";
import { namedNobody } from "../ui/moments";
import type { Heard } from "./mic";

/**
 * How long a phrase that stopped mid-sentence waits for the rest once the speaker has gone quiet. Any pause over
 * 380 ms ends a phrase, and a commentator pausing for effect ("Kevin… falls asleep") is back well within this.
 */
export const JOIN_MS = 1200;
/** The rest takes as long to say as to come back, but somebody mumbling on and on doesn't hold a call longer than this. */
const TALKING_MS = 4000;
/** Somebody who keeps trailing off still gets their call, as soon as it is this long. */
const LONGEST = 200;

const NAMES = new Set(RACERS.flatMap((r) => r.aliases));
const FILLER = new Set(["and", "the", "oh", "um", "uh", "then"]);
/**
 * Words a call can't end on. "Come on" and the like are whole, though. "Over" and "on" are not here:
 * "Kevin falls over" is a whole call far more often than a pause before "…a banana", and holding it would cost a second.
 */
const DANGLING = /\b(?:a|an|the|some|his|her|their|and|or|but|then|is|are|gets|becomes|turns|into|onto|with|at|to|of|by|from)$/;
/** Somebody being added to a group: "Moose and… Crab explode" is one call even though "Crab explodes" is whole. */
const GATHERING = /\b(?:and|or)$/;
/**
 * Words that still need a runner after them. Only a phrase that names nobody yet waits on them: "A piano falls on… Kevin".
 * Not "over" or "hits": "A storm rolls over" and "A meteor hits" are whole.
 */
const AIMED = /\b(?:on|onto|upon|at|into|with|by|chases|crushes|squashes|grabs|follows|catches)$/;
/** How a call about a group of runners starts. */
const GROUP = /^(?:everyone|everybody|whoever|all of them|the leader|the last)\b/;

type Parsed = { events: readonly { who?: number }[]; improvised: boolean };
const words = (text: string): string[] => text.toLowerCase().match(/[a-z']+/g) ?? [];
const trailing = /[\s.,!?;:…-]+$/u;

/** Only a name so far, or a sentence that stops before the thing that happens. */
export function unfinished(text: string, parsed: Parsed): boolean {
  // A phrase that made nothing happen gets its own answer straight away.
  if (parsed.events.length === 0) return false;
  const said = words(text);
  // A call the race only half understood is still a whole call: glued onto the next one, it would be lost.
  const joined = said.join(" ");
  if (said.every((w) => NAMES.has(w) || FILLER.has(w)) || DANGLING.test(joined)) return true;
  return AIMED.test(joined) && parsed.events.every((e) => e.who === undefined);
}

/** A call of its own, about the runners it names first: "Toast explodes" after "Kevin eats the" is not the rest of it. */
function startsAfresh(text: string, parsed: Parsed): boolean {
  const said = words(text);
  return (NAMES.has(said[0] ?? "") || GROUP.test(said.join(" "))) && parsed.events.length > 0 && !parsed.improvised;
}

/** Two phrases as the one sentence they were. The transcript ends each with a full stop and starts each with a capital. */
export function joinPhrases(held: string, next: string): string {
  const rest = next.trim();
  const [first = ""] = words(rest);
  const proper = first === "i" || first.startsWith("i'") || NAMES.has(first);
  return `${held.trim().replace(trailing, "")} ${proper ? rest : rest.charAt(0).toLowerCase() + rest.slice(1)}`;
}

/** Holds a spoken phrase that stopped mid-sentence, so a pause makes one right call instead of two wrong ones. */
export class Joiner {
  private held: { text: string; at: number; heardMs: number; timer: ReturnType<typeof setTimeout> | null } | null = null;
  private quiet = true;

  constructor(private readonly parse: (text: string) => Parsed, private readonly send: (heard: Heard) => void) {}

  hear({ text, heardMs }: Heard): void {
    const before = this.held;
    this.stop();
    if (before && !GATHERING.test(words(before.text).join(" ")) && startsAfresh(text, this.parse(text))) {
      this.send({ text: before.text, heardMs: before.heardMs + Date.now() - before.at });
      return this.hear({ text, heardMs });
    }
    const said = before ? joinPhrases(before.text, text) : text;
    if (said.length >= LONGEST || !unfinished(said, this.parse(said))) return this.send({ text: said, heardMs });
    this.held = { text: said, at: Date.now(), heardMs, timer: null };
    this.wait();
  }

  /** The mic hears somebody speaking, or a phrase of theirs is still on its way back. */
  talking(on: boolean): void {
    this.quiet = !on;
    if (this.held) this.wait();
  }

  stop(): void {
    if (this.held?.timer) clearTimeout(this.held.timer);
    this.held = null;
  }

  private wait(): void {
    const held = this.held!;
    if (held.timer) clearTimeout(held.timer);
    const left = held.at + TALKING_MS - Date.now();
    held.timer = setTimeout(() => {
      this.held = null;
      // The wait counts towards the time from mouth to track, as it is part of it.
      this.send({ text: held.text, heardMs: held.heardMs + Date.now() - held.at });
    }, Math.max(0, Math.min(this.quiet ? JOIN_MS : TALKING_MS, left)));
  }
}

/** What to say about a spoken phrase that made nothing happen. The first one is usually "testing", so it always gets an answer. */
export function spokenNothing(text: string, checkingMic: boolean): { hint: string; waitMs: number } | null {
  if (!checkingMic) return namedNobody(text, "voice");
  return { hint: `Heard “${text.trim().replace(trailing, "").slice(0, 40)}”. The mic works. Now name a runner, like “Kevin falls asleep”.`, waitMs: 0 };
}

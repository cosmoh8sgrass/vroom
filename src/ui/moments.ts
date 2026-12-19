import { RACERS } from "../../shared/cast";
import { TICKS_PER_SECOND } from "../../shared/sim";
import type { CallView, Caption, Show } from "../race/show";
import type { PictureView } from "../race/stickers";

/** The text box stops here, often in the middle of a word. */
export const MAX_TYPED = 200;

/**
 * A commentator warming up ("Oh no, ...") usually names somebody in the next breath, so wait this long to see.
 * The real call is a whole phrase to say and send, and came 2.3 s after its lead-in when this was measured.
 */
export const SPOKEN_GRACE_MS = 2500;

/** What to tell somebody whose call named nobody, and how long to wait first. Null says nothing at all. */
export function namedNobody(text: string, source: "voice" | "typed" | "tap"): { hint: string; waitMs: number } | null {
  if (source !== "voice") return { hint: "Name a runner or a thing, like “Crab trips over a trombone”.", waitMs: 0 };
  // "Oh no!" or "Wow" is just a commentator being a commentator.
  if (text.trim().split(/\s+/).length <= 2) return null;
  return { hint: `Heard “${text.slice(0, 60)}”. Name a runner, like “Crab falls asleep”.`, waitMs: SPOKEN_GRACE_MS };
}

/** Said before it happens, this gets CALLED IT! stamped on the podium. */
export const prediction = (racer: number) => `${RACERS[racer].name} is going to win this`;

/** Words that back a runner to win. "Kevin overtakes everyone" also puts Kevin in front, but that made it happen. */
const PREDICTS = /\b(?:win|wins|winning|winner|won|money|bet|backing|my pick)\b/i;

/** The first call that said the winner would win, made before the winner crossed the line. */
export function calledIt(calls: readonly CallView[], winner: number, finishedMs: number): CallView | null {
  const said = calls.filter((c) => c.atMs < finishedMs && PREDICTS.test(c.text) && c.events.some((e) => e.effect === "lead" && e.who === winner));
  return said.sort((a, b) => a.atMs - b.atMs)[0] ?? null;
}

/** Who gets the stamp on the podium, if anybody. */
export function podiumCaller(show: Show | null, calls: readonly CallView[], finishers: readonly number[]): { name: string; mine: boolean } | null {
  const winner = finishers[0];
  const tick = winner === undefined ? null : show?.stage.state.racers[winner]?.finishedAt;
  const call = tick == null ? null : calledIt(calls, winner, (tick / TICKS_PER_SECOND) * 1000);
  return call && { name: call.casterName, mine: show?.isMine(call.id) ?? false };
}

/** A thing in this call that nobody had a drawing of: being drawn right now, or just arrived. */
export function firstEver(caption: Caption | null, pictures: readonly PictureView[], seenDrawing: ReadonlySet<string>): { word: string; url: string | null } | null {
  if (!caption || caption.by === null) return null;
  for (const { thing } of caption.events) {
    const picture = pictures.find((p) => p.word === thing);
    if (picture?.status === "drawing") return { word: picture.word, url: null };
    if (picture?.status === "ready" && picture.url && seenDrawing.has(picture.word)) return { word: picture.word, url: picture.url };
  }
  return null;
}

/** A call that filled the text box was cut off by it, so end on the last whole word. */
export function clip(text: string): string {
  if (text.length < MAX_TYPED || !/[\p{L}\p{N}]$/u.test(text)) return text;
  const cut = text.lastIndexOf(" ");
  return cut > 0 ? `${text.slice(0, cut).replace(/[\s,;:-]+$/, "")}…` : text;
}

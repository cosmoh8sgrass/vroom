import { RACERS } from "../../shared/cast";
import type { GameEvent } from "../../shared/effects";
import { backsToWin } from "../../shared/parser";
import { standings, TICKS_PER_SECOND } from "../../shared/sim";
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
  if (source !== "voice") return { hint: "Name a runner, a thing or the weather, like “Crab trips over a trombone”.", waitMs: 0 };
  // "Oh no!" or "Wow" is just a commentator being a commentator.
  if (text.trim().split(/\s+/).length <= 2) return null;
  return { hint: `Heard “${text.slice(0, 60)}”. Name a runner, like “Crab falls asleep”.`, waitMs: SPOKEN_GRACE_MS };
}

/** Said before it happens, this gets CALLED IT! stamped on the podium. */
export const prediction = (racer: number) => `${RACERS[racer].name} is going to win this`;

/** The runners a call bets on to win. "Everyone wins" backs nobody, and "Kevin takes the lead" isn't a bet. */
export function backs(call: { text: string; events: readonly GameEvent[] }): number[] {
  if (!backsToWin(call.text)) return [];
  return call.events.flatMap((e) => (e.effect === "lead" && e.who !== undefined && e.who >= 0 ? [e.who] : []));
}

/** The first call that said the winner would win, made before the winner crossed the line. */
export function calledIt(calls: readonly CallView[], winner: number, finishedMs: number): CallView | null {
  const said = calls.filter((c) => c.atMs < finishedMs && backs(c).includes(winner));
  return said.sort((a, b) => a.atMs - b.atMs)[0] ?? null;
}

/** What the podium says about who said who would win. */
export interface Verdict {
  /** The first to call the winner gets CALLED IT! stamped on the podium with their name. */
  stamp: { name: string; mine: boolean } | null;
  /** The runner this browser last backed, when that runner lost, and where it came: 1 is second. */
  missed: { racer: number; place: number } | null;
}

/** Who called it, and how this browser's own bet went. The order is every runner, first to last. */
export function verdict(calls: readonly CallView[], order: readonly number[], finishedMs: number, isMine: (id: string) => boolean): Verdict {
  const winner = order[0];
  const called = calledIt(calls, winner, finishedMs);
  const stamp = called && { name: called.casterName, mine: isMine(called.id) };
  // A bet that lost still counted, and hearing so is how somebody finds out that calling the winner is the game.
  const bets = calls.filter((c) => c.atMs < finishedMs && isMine(c.id) && backs(c).length > 0);
  const last = bets.reduce<CallView | null>((was, c) => (was && was.atMs > c.atMs ? was : c), null);
  const racer = last && !stamp?.mine && !backs(last).includes(winner) ? backs(last)[0] : undefined;
  return { stamp, missed: racer === undefined ? null : { racer, place: order.indexOf(racer) } };
}

/** What the podium says, once there is a winner. */
export function podiumCaller(show: Show | null, calls: readonly CallView[], finishers: readonly number[]): Verdict | null {
  const winner = finishers[0];
  const state = show?.stage.state;
  const tick = winner === undefined ? null : state?.racers[winner]?.finishedAt;
  if (!show || !state || tick == null) return null;
  // The runners behind the podium can still be running. Where they are now is where they came.
  const order = [winner, ...standings(state).filter((id) => id !== winner)];
  return verdict(calls, order, (tick / TICKS_PER_SECOND) * 1000, (id) => show.isMine(id));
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

/** A few things said in a race, to quote before its replay plays. A bet would give away who won, so none are quoted. */
export function teasers(calls: readonly { text: string }[], most = 3): string[] {
  const said = calls.filter((c) => !backsToWin(c.text)).map((c) => c.text.trim()).filter(Boolean);
  return [...new Set(said.map((text) => clip(text[0].toUpperCase() + text.slice(1))))].slice(0, most);
}

/** The words that go with a replay link. Calling the winner is the one thing worth bragging about, so it leads. */
export function shareLine(winner: number, caller: Verdict | null): string {
  const won = `${RACERS[winner].name} won`;
  if (caller?.stamp?.mine) return `I called it: ${won}. Watch the race:`;
  if (caller?.stamp) return `${caller.stamp.name} called it: ${won}. Watch the race:`;
  return `${won}, and whatever the commentator said happened. Watch the race:`;
}

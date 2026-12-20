/** Phones have a real share sheet. A computer is better served by its clipboard, or by the phone beside it. */
export const touch = () => matchMedia("(pointer: coarse)").matches;

/**
 * A replay link and the words that go with it: the share sheet on a phone, the clipboard on a computer.
 * True once the words are on the clipboard, so the button can say so.
 */
export function shareReplay(url: string, text: string): Promise<boolean> {
  // The share sheet only opens from inside the tap, so nothing may be awaited before it.
  if (navigator.share && touch()) return navigator.share({ title: "Vroom", text, url }).then(() => false, () => false);
  const words = `${text} ${url}`;
  return navigator.clipboard.writeText(words).then(() => true, () => {
    window.prompt("Copy this and send it", words);
    return false;
  });
}

/**
 * One hold of the podium lasts 8 s on the server, and picking who to send a replay to in a share sheet takes longer,
 * so it is held again every so often until the sheet closes. A sheet that never answers would otherwise hold every
 * later podium in the tab too, so the holding also stops once this podium is gone.
 */
export function holdUntil<T>(work: Promise<T>, hold: () => void, everyMs: number, gone: AbortSignal): Promise<T> {
  hold();
  const holding = setInterval(hold, everyMs);
  gone.addEventListener("abort", () => clearInterval(holding), { once: true });
  return work.finally(() => clearInterval(holding));
}

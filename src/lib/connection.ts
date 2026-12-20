// A phone changing networks, or a venue's Wi-Fi going dead, can leave the socket looking open for a
// minute (the Convex client only gives up after 60 s of silence). All that time calls queue up unseen
// and the tab runs a race of its own.

/** What a tab can see of its line to the track. */
export interface Line {
  /** False means no network at all. True promises nothing: a dead access point still says true. */
  onLine: boolean;
  connected: boolean;
  inflightMutations: number;
  inflightActions: number;
  /** When the oldest unanswered request was sent, in ms, or null with none waiting. */
  oldestRequest: number | null;
}

/** A socket that drops is often back within a second, after a deploy or a blip. */
export const DOWN_GRACE_MS = 2500;
/** Calls and heartbeats are answered in well under a second, so one still waiting after this has gone nowhere. */
export const STUCK_MS = 4000;

/**
 * "down": the tab knows it is cut off, though it may well be back in a moment.
 * "stuck": it looks connected, but nothing it sends is being answered.
 */
export function trouble(line: Line, now: number): "down" | "stuck" | null {
  // An action may take long on purpose, like a voice upload on a slow phone, and the oldest request
  // time can't say whose it is. Mutations alone never take this long.
  const { oldestRequest } = line;
  if (line.inflightMutations > 0 && line.inflightActions === 0 && oldestRequest !== null && now - oldestRequest > STUCK_MS) return "stuck";
  if (!line.onLine || !line.connected) return "down";
  return null;
}

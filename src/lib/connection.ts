// A phone changing networks, or a venue's Wi-Fi going dead, can leave the socket looking open for a
// minute (the Convex client only gives up after 60 s of silence). All that time calls queue up unseen
// and the tab runs a race of its own.

/** What a tab can see of its line to the track. */
export interface Line {
  /** False means no network at all. True promises nothing: a dead access point still says true. */
  onLine: boolean;
  connected: boolean;
  /** How many times a socket has opened so far. */
  connections: number;
  visible: boolean;
  inflightMutations: number;
  inflightActions: number;
  /** When the oldest unanswered request was first sent, in ms, or null with none waiting. */
  oldestRequest: number | null;
}

/** A socket that drops is often back within a second, after a deploy or a blip. */
export const DOWN_GRACE_MS = 2500;
/** Calls and heartbeats are answered in well under a second, so one still waiting after this has gone nowhere. */
export const STUCK_MS = 4000;
/** The line is looked at every second while the page is awake, so a longer gap means it was frozen or asleep. */
export const ASLEEP_MS = 2500;

/**
 * "down": the tab knows it is cut off, though it may well be back in a moment.
 * "stuck": it looks connected, but nothing it sends is being answered.
 */
export function trouble(line: Line, now: number): "down" | "stuck" | null {
  if (!line.onLine || !line.connected) return "down";
  // An action may take long on purpose, like a voice upload on a slow phone, and the oldest request
  // time can't say whose it is. Mutations alone never take this long.
  const { oldestRequest } = line;
  if (line.inflightMutations > 0 && line.inflightActions === 0 && oldestRequest !== null && now - oldestRequest > STUCK_MS) return "stuck";
  return null;
}

/** What the banner carries from one look at the line to the next. */
export interface Seen {
  at: number;
  /** Silence on the line only counts from here. */
  heedFrom: number;
  connections: number;
  troubleSince: number | null;
  banner: boolean;
}

export function look(seen: Seen | null, line: Line, now: number): Seen {
  // A hidden tab says goodbye, and a phone can sleep before the answer comes. A new socket sends
  // what was waiting again, still dated from the first time. So silence only counts while the page
  // is awake and in view, on the same socket, with no action in the way.
  const awake = seen !== null && now - seen.at <= ASLEEP_MS;
  const heeding = awake && line.visible && line.connected && line.inflightActions === 0 && line.connections === seen.connections;
  const heedFrom = heeding ? seen.heedFrom : now;
  const why = trouble({ ...line, oldestRequest: line.oldestRequest === null ? null : Math.max(line.oldestRequest, heedFrom) }, now);
  if (why === null) return { at: now, heedFrom, connections: line.connections, troubleSince: null, banner: false };
  const troubleSince = seen?.troubleSince ?? now;
  // Once up, it stays up until the line is fine again, rather than flickering as the reason changes.
  const banner = seen?.banner === true || why === "stuck" || now - troubleSince >= DOWN_GRACE_MS;
  return { at: now, heedFrom, connections: line.connections, troubleSince, banner };
}

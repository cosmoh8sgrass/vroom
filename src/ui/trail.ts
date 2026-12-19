// The front page always opens a new track, so pages without a race of their own lead back to this one.
// A track page starts afresh when you come back to it, so it keeps its last replay here too.
let lastTrack: string | null = null;
const replays = new Map<string, LastRace>();

export interface LastRace { id: string; number: number }

export const visitTrack = (code: string): void => { lastTrack = code; };
export const backToTrack = (): string | null => lastTrack;
export const keepReplay = (code: string, race: LastRace): void => { replays.set(code, race); };
export const keptReplay = (code: string): LastRace | null => replays.get(code) ?? null;

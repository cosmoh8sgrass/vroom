import { useMutation } from "convex/react";
import { useEffect, useSyncExternalStore } from "react";
import { api } from "../../convex/_generated/api";

// Races start at a moment on the server's clock, and people's computers are
// often wrong by seconds. The quickest of a few round trips gives the best guess.
let offset = 0;
let best = Infinity;

export const serverNow = (): number => Date.now() + offset;

const waiting = new Set<() => void>();
const wait = (tell: () => void) => { waiting.add(tell); return () => waiting.delete(tell); };
/** False until the server has told us the time once. A race drawn before that could be minutes out. */
export const useClockSet = (): boolean => useSyncExternalStore(wait, () => best < Infinity);

export function useServerClock(): void {
  const clock = useMutation(api.rooms.clock);
  useEffect(() => {
    let stopped = false;
    const measure = async (rounds: number) => {
      // Old measurements fade, in case this computer's clock was corrected since.
      best += 40;
      for (let i = 0; i < rounds && !stopped; i++) {
        const sent = Date.now();
        const server = await clock({});
        const back = Date.now();
        if (back - sent < best) {
          best = back - sent;
          offset = server - (sent + back) / 2;
          for (const tell of waiting) tell();
        }
      }
    };
    const run = (rounds: number) => void measure(rounds).catch(() => undefined);
    run(4);
    const timer = setInterval(() => run(2), 60_000);
    return () => {
      stopped = true;
      clearInterval(timer);
    };
  }, [clock]);
}

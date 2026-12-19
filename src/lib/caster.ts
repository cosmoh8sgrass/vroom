import { recall, remember } from "./storage";

// There is no login. This browser makes up a secret id, and it is turned into
// a silly name (shared/names.ts). The id itself is never shown to anybody else.
const KEY = "called-it:caster";

function load(): string {
  const saved = recall(KEY);
  if (saved) return saved;
  const fresh = crypto.randomUUID();
  remember(KEY, fresh);
  return fresh;
}

export const casterId = load();
/** Only for counting who is watching. Different for every tab, so it gives nothing away. */
export const tabId = crypto.randomUUID();

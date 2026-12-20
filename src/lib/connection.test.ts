import { describe, expect, it } from "vitest";
import { look, trouble, type Line, type Seen } from "./connection";

const NOW = 1_000_000;
const fine: Line = { onLine: true, connected: true, connections: 1, visible: true, inflightMutations: 0, inflightActions: 0, oldestRequest: null };
const line = (change: Partial<Line>): Line => ({ ...fine, ...change });

describe("trouble", () => {
  it("sees a call that went nowhere, though the socket still looks open", () => {
    expect(trouble(line({ inflightMutations: 1, oldestRequest: NOW - 5000 }), NOW)).toBe("stuck");
  });
  it("believes the device when it says there is no network", () => {
    expect(trouble(line({ onLine: false }), NOW)).toBe("down");
    expect(trouble(line({ connected: false }), NOW)).toBe("down");
  });
  it("leaves a call alone while it is still on its way", () => {
    expect(trouble(line({ inflightMutations: 1, oldestRequest: NOW - 1000 }), NOW)).toBeNull();
    expect(trouble(fine, NOW)).toBeNull();
  });
  it("doesn't blame the line for a slow voice upload", () => {
    // The oldest time can be the upload's, so a heartbeat sent beside it proves nothing either.
    expect(trouble(line({ inflightActions: 1, oldestRequest: NOW - 10_000 }), NOW)).toBeNull();
    expect(trouble(line({ inflightActions: 1, inflightMutations: 1, oldestRequest: NOW - 10_000 }), NOW)).toBeNull();
  });
  it("gives a closed socket its grace, however old the call waiting on it", () => {
    expect(trouble(line({ connected: false, inflightMutations: 1, oldestRequest: NOW - 60_000 }), NOW)).toBe("down");
  });
});

describe("look", () => {
  it("doesn't blame the line for a goodbye left unanswered while the phone was put away", () => {
    const goodbye = { inflightMutations: 1, oldestRequest: NOW };
    let seen: Seen = look(null, fine, NOW - 1000);
    // Hidden, the tab says goodbye. The phone ticks on for a while, then sleeps before the answer comes.
    for (let t = NOW; t <= NOW + 6000; t += 1000) seen = look(seen, line({ visible: false, ...goodbye }), t);
    expect(seen.banner).toBe(false);
    // It wakes to the old socket still looking open, the answer not read yet...
    seen = look(seen, line(goodbye), NOW + 16_000);
    expect(seen.banner).toBe(false);
    // ...though the socket died in its sleep. A new one sends the goodbye again, still dated before it.
    seen = look(seen, line({ connected: false, ...goodbye }), NOW + 16_050);
    expect(seen.banner).toBe(false);
    for (let t = NOW + 16_900; t <= NOW + 20_900; t += 1000) {
      seen = look(seen, line({ connections: 2, ...goodbye }), t);
      expect(seen.banner).toBe(false);
    }
    // Unanswered for longer than that on the new socket, the line is dead after all.
    seen = look(seen, line({ connections: 2, ...goodbye }), NOW + 21_900);
    expect(seen.banner).toBe(true);
  });
  it("doesn't blame the line for a hold that waited behind a slow voice upload", () => {
    const hold = { inflightMutations: 1, oldestRequest: NOW - 6000 };
    let seen: Seen = look(null, fine, NOW - 7000);
    for (let t = NOW - 6000; t <= NOW; t += 1000) seen = look(seen, line({ inflightActions: 1, ...hold }), t);
    expect(seen.banner).toBe(false);
    // The upload is in, and the hold queued behind it is answered next, so its age says nothing yet.
    seen = look(seen, line(hold), NOW + 1000);
    expect(seen.banner).toBe(false);
    // Still unanswered well after that, it went nowhere.
    for (let t = NOW + 2000; t <= NOW + 5000; t += 1000) seen = look(seen, line(hold), t);
    expect(seen.banner).toBe(true);
  });
});

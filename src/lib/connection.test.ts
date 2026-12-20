import { describe, expect, it } from "vitest";
import { trouble, type Line } from "./connection";

const NOW = 1_000_000;
const fine: Line = { onLine: true, connected: true, inflightMutations: 0, inflightActions: 0, oldestRequest: null };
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
  it("stays stuck once the socket finally gives up, so the banner doesn't wait all over again", () => {
    expect(trouble(line({ connected: false, inflightMutations: 1, oldestRequest: NOW - 60_000 }), NOW)).toBe("stuck");
  });
});

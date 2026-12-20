import { describe, expect, it } from "vitest";
import { LEADER, RACERS } from "../../shared/cast";
import type { GameEvent } from "../../shared/effects";
import { parseCall } from "../../shared/parser";
import type { CallView, Caption } from "../race/show";
import { backs, calledIt, clip, firstEver, namedNobody, prediction, shareLine, teasers, verdict } from "./moments";

const call = (id: string, atMs: number, events: GameEvent[], text = "Kevin will win"): CallView => ({ id, casterName: `Caster ${id}`, text, source: "typed", atMs, events, improvised: false, heardMs: null });
const caption = (events: GameEvent[], by: string | null = "Velvet Otter"): Caption => ({ key: "k", text: "", by, mine: false, events, improvised: false, heardMs: null });

describe("calledIt", () => {
  const KEVIN = 5;
  it("finds the first call that backed the winner", () => {
    const calls = [call("late", 9000, [{ effect: "lead", who: KEVIN }]), call("early", 4000, [{ effect: "trip", who: 0 }, { effect: "lead", who: KEVIN }])];
    expect(calledIt(calls, KEVIN, 30_000)?.id).toBe("early");
  });
  it("doesn't count backing somebody else, or saying it once it had happened", () => {
    expect(calledIt([call("a", 4000, [{ effect: "lead", who: 0 }])], KEVIN, 30_000)).toBeNull();
    expect(calledIt([call("a", 31_000, [{ effect: "lead", who: KEVIN }])], KEVIN, 30_000)).toBeNull();
    expect(calledIt([call("a", 4000, [{ effect: "boost", who: KEVIN }])], KEVIN, 30_000)).toBeNull();
  });
  it("counts a prediction, not making it happen", () => {
    const lead: GameEvent[] = [{ effect: "lead", who: KEVIN }];
    expect(calledIt([call("a", 4000, lead, "Kevin overtakes everyone")], KEVIN, 30_000)).toBeNull();
    expect(calledIt([call("a", 4000, lead, "Kevin takes the lead")], KEVIN, 30_000)).toBeNull();
    expect(calledIt([call("a", 4000, lead, "Kevin picks up speed and takes the lead")], KEVIN, 30_000)).toBeNull();
    for (const text of ["Kevin is going to win this", "My money's on Kevin", "Kevin wins it", "I bet Kevin takes it", "Kevin for the win"]) {
      expect(calledIt([call("a", 4000, lead, text)], KEVIN, 30_000)?.id).toBe("a");
    }
  });
  it("counts the game's own words for a prediction, and the everyday ones", () => {
    const lead: GameEvent[] = [{ effect: "lead", who: KEVIN }];
    const said = [
      "Calling it now, Kevin", "Called it: Kevin", "Kevin. Call it.", "I predict Kevin", "My prediction: Kevin",
      "I pick Kevin", "Kevin is my pick", "My bet's on Kevin", "I'm betting on Kevin", "I'm rooting for Kevin", "Kevin FTW",
      "I call Kevin", "I'm calling Kevin", "I'm going with Kevin", "I choose Kevin",
    ];
    expect(said.filter((text) => calledIt([call("a", 4000, lead, text)], KEVIN, 30_000) === null)).toEqual([]);
  });
  it("doesn't take a bet word in the middle of commentary for a bet", () => {
    const lead: GameEvent[] = [{ effect: "lead", who: KEVIN }];
    const said = ["Kevin, pick up the pace and take the lead!", "Kevin takes the lead, you bet", "Kevin overtakes everyone, call it a comeback"];
    expect(said.filter((text) => calledIt([call("a", 4000, lead, text)], KEVIN, 30_000) !== null)).toEqual([]);
  });
});

describe("backs", () => {
  const bet = (text: string) => backs({ text, events: parseCall(text, { lastRacer: null }).events });

  it("is the runner a bet is on, said, typed or tapped", () => {
    expect(bet(prediction(5))).toEqual([5]);
    expect(bet("Calling it: Grandma")).toEqual([1]);
    expect(bet("My money's on Crab")).toEqual([4]);
  });

  it("is nobody for a call that only makes something happen, or backs every runner at once", () => {
    expect(bet("Kevin takes the lead")).toEqual([]);
    expect(bet("Everyone wins")).toEqual([]);
  });
});

describe("verdict", () => {
  const KEVIN = 5;
  const MOOSE = 2;
  /** Kevin won and Moose came 4th. */
  const order = [KEVIN, 0, 1, MOOSE, 3, 4];
  const mine = (...ids: string[]) => (id: string) => ids.includes(id);
  const backs = (id: string, atMs: number, who: number) => call(id, atMs, [{ effect: "lead", who }], `${RACERS[who].name} is going to win this`);

  it("tells this browser where the runner it backed came, when that runner lost", () => {
    expect(verdict([backs("a", 4000, MOOSE)], order, 30_000, mine("a"))).toEqual({ stamp: null, missed: { racer: MOOSE, place: 3 } });
  });
  it("goes by the last bet this browser made before the finish", () => {
    const calls = [backs("a", 4000, 0), backs("b", 9000, MOOSE), backs("late", 31_000, 1), backs("theirs", 12_000, 4)];
    expect(verdict(calls, order, 30_000, mine("a", "b", "late"))?.missed).toEqual({ racer: MOOSE, place: 3 });
  });
  it("says nothing about a bet that came good, somebody else's bet, or a call that wasn't a bet", () => {
    expect(verdict([backs("a", 4000, MOOSE), backs("b", 9000, KEVIN)], order, 30_000, mine("a", "b"))).toEqual({ stamp: { name: "Caster b", mine: true }, missed: null });
    expect(verdict([backs("a", 4000, KEVIN), backs("b", 9000, MOOSE)], order, 30_000, mine("a", "b"))?.missed).toBeNull();
    expect(verdict([backs("theirs", 4000, MOOSE)], order, 30_000, mine())?.missed).toBeNull();
    expect(verdict([call("a", 4000, [{ effect: "lead", who: MOOSE }], "Moose takes the lead")], order, 30_000, mine("a"))?.missed).toBeNull();
    expect(verdict([call("a", 4000, [{ effect: "lead", who: LEADER }], "The leader is going to win this")], order, 30_000, mine("a"))?.missed).toBeNull();
  });
  it("still stamps whoever called it, when this browser backed the wrong one", () => {
    const calls = [backs("theirs", 3000, KEVIN), backs("a", 5000, MOOSE)];
    expect(verdict(calls, order, 30_000, mine("a"))).toEqual({ stamp: { name: "Caster theirs", mine: false }, missed: { racer: MOOSE, place: 3 } });
  });
});

describe("firstEver", () => {
  const trombone = caption([{ effect: "drop", who: 3, thing: "trombone" }]);
  it("announces a thing while it is being drawn", () => {
    expect(firstEver(trombone, [{ word: "trombone", status: "drawing", url: null }], new Set())).toEqual({ word: "trombone", url: null });
  });
  it("shows the picture only if it was being drawn during this call", () => {
    const ready = [{ word: "trombone", status: "ready" as const, url: "https://x/t.webp" }];
    expect(firstEver(trombone, ready, new Set())).toBeNull();
    expect(firstEver(trombone, ready, new Set(["trombone"]))).toEqual({ word: "trombone", url: "https://x/t.webp" });
  });
  it("stays quiet for the house caster and for drawings that failed", () => {
    expect(firstEver(caption([{ effect: "drop", thing: "trombone" }], null), [{ word: "trombone", status: "drawing", url: null }], new Set())).toBeNull();
    expect(firstEver(trombone, [{ word: "trombone", status: "failed", url: null }], new Set(["trombone"]))).toBeNull();
  });
});

describe("clip", () => {
  it("ends a call the text box cut off on its last whole word", () => {
    const cut = `Kevin steals a tractor, drives it ${"straight into the duck pond ".repeat(8)}`.slice(0, 200);
    expect(cut).toMatch(/ duck pon$/);
    expect(clip(cut)).toBe(`${cut.slice(0, -4)}…`);
  });
  it("leaves shorter calls, finished sentences and one endless word alone", () => {
    expect(clip("Moose slips on a banana")).toBe("Moose slips on a banana");
    const finished = `${"Moose runs ".repeat(18)}fast.`.padStart(200, "a");
    expect(clip(finished)).toBe(finished);
    expect(clip("a".repeat(200))).toBe("a".repeat(200));
  });
});

describe("teasers", () => {
  it("quotes the first things said, but no bets, as they would give away who won", () => {
    const said = ["moose slips on a banana", "Calling it: Toast", "Kevin is going to win this", "A shark chases Kevin", "moose slips on a banana", "My money's on Crab", "Make Grandma giant", "The floor is lava"];
    expect(teasers(said.map((text) => ({ text })))).toEqual(["Moose slips on a banana", "A shark chases Kevin", "Make Grandma giant"]);
  });
});

describe("shareLine", () => {
  const TOAST = 2;
  it("brags when this browser called the winner, and otherwise names the winner", () => {
    expect(shareLine(TOAST, { stamp: { name: "Velvet Otter", mine: true }, missed: null })).toBe("I called it: Toast won. Watch the race:");
    expect(shareLine(TOAST, { stamp: { name: "Velvet Otter", mine: false }, missed: { racer: 5, place: 3 } })).toBe("Velvet Otter called it: Toast won. Watch the race:");
    expect(shareLine(TOAST, null)).toBe("Toast won, and whatever the commentator said happened. Watch the race:");
  });
});

describe("namedNobody", () => {
  it("says nothing about a short spoken lead-in, as the real call is on its way", () => {
    expect(namedNobody("Oh no!", "voice")).toBeNull();
    expect(namedNobody(" Wow ", "voice")).toBeNull();
  });
  it("waits before telling a longer spoken phrase off, but tells typing straight away", () => {
    expect(namedNobody("Oh my goodness look at that", "voice")?.waitMs).toBeGreaterThanOrEqual(1000);
    expect(namedNobody("Oh no", "typed")).toMatchObject({ waitMs: 0 });
  });
});

describe("prediction", () => {
  it("is heard as backing that runner, which is what the podium stamp looks for", () => {
    for (const { id } of RACERS) {
      const said = { ...call("p", 4000, [], prediction(id)), events: parseCall(prediction(id), { lastRacer: null }).events };
      expect(calledIt([said], id, 30_000)?.id).toBe("p");
    }
  });
});

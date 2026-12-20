import usePresence from "@convex-dev/presence/react";
import { useAction, useConvex, useMutation, useQuery } from "convex/react";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { parseCall } from "../../shared/parser";
import { sound } from "../audio/sound";
import { casterId, tabId } from "../lib/caster";
import { serverNow, useClockSet } from "../lib/clock";
import { holdUntil, shareReplay, touch } from "../lib/share";
import { recall, remember } from "../lib/storage";
import { Show, type RaceView, type Snapshot } from "../race/show";
import { Joiner, spokenNothing } from "../voice/join";
import { Mic, type Heard, type MicState } from "../voice/mic";
import { transcriber } from "../voice/transcribe";
import { Button, EyeIcon, FriendIcon, Link, Logo, MicIcon, NewTab, ReplayIcon, ShareIcon, SoundButton } from "./bits";
import { Desk } from "./Desk";
import { backs, namedNobody, podiumCaller, shareLine, SPOKEN_GRACE_MS } from "./moments";
import { CaptionBand, Countdown, Result } from "./Overlay";
import { qr } from "./qr";
import { keepReplay, keptReplay, visitTrack } from "./trail";

const EMPTY: Snapshot = { phase: "waiting", count: null, caption: null, finishers: [], podiumFor: 0 };
/** Saving a voice or sending a replay can outlast one hold of the podium (8 s on the server), so it holds again this often. */
const HOLD_AGAIN_MS = 5000;
/** Backed this far in, a runner wins about four races in ten. Backed at the start, hardly more than one in four. */
const BET_FROM_MS = 15_000;
/** Set once this browser has made a call, so the ideas stop asking to be pressed. */
const CALLED_KEY = "called-it:called";
/** Set once this browser has been shown how to bring in a second screen, so it is never asked again. */
const INVITED_KEY = "called-it:invited";
const INVITE_ON_PODIUM_MS = 1500;
const TEXT_LINK = "font-bold text-cream underline decoration-2 underline-offset-4 hover:text-milk";
/** The podium's buttons, smaller where the screen is low so they fit two to a row. */
const ON_PODIUM = "py-3 low:px-3.5 low:py-1.5 low:text-[15px]";
/** Races that run with nobody calling before the track goes quiet. */
const IDLE_RACES = 4;
/** An open mic that nobody calls into switches itself off. */
const MIC_IDLE_MS = 4 * 60_000;

/** A stretch of your own voice, kept in this tab until you choose to share it. */
interface Take { raceId: string; fromMs: number; toMs: number; blob: Promise<Blob> }

/**
 * The open invite card: a code for the phone next to a computer, or on a phone, the link to send.
 * One that opened by itself goes away again, as somebody calling by voice may never click to close it.
 */
type Inviting = { share: boolean } | null;

/** Who "he" means: whoever the last call was about. */
const lastRacer = (view: RaceView) => view.calls.at(-1)?.events.map((e) => e.who).find((w) => w !== undefined && w >= 0) ?? null;

export function Track({ code }: { code: string }) {
  const convex = useConvex();
  const watched = useQuery(api.rooms.watch, { code });
  const view = watched as RaceView | null | undefined;
  /** When every screen moves on together, unless somebody presses Next race sooner. */
  const podiumUntil = watched?.podiumUntil ?? null;
  const lines = useQuery(api.voice.lines, {});
  const call = useMutation(api.rooms.call);
  const finish = useMutation(api.rooms.finish);
  const nextRace = useMutation(api.rooms.nextRace);
  const holdPodium = useMutation(api.rooms.holdPodium);
  const wake = useMutation(api.rooms.wake);
  // Just the socket: only tabs move a race on, so a browser that wrongly says it's offline mustn't stall the track.
  const online = useCallback(() => convex.connectionState().isWebSocketConnected, [convex]);

  // An old track has no race until somebody opens its link again.
  const [missing, setMissing] = useState(false);
  useEffect(() => {
    if (view === null) void wake({ code }).then((exists) => setMissing(!exists)).catch(() => undefined);
  }, [view, wake, code]);
  useEffect(() => visitTrack(code), [code]);

  // Once the next race is on, the last one's replay link would be gone for good.
  const [onScreen, setOnScreen] = useState<{ id: string; number: number; called: boolean } | null>(null);
  const [lastCalled, setLastCalled] = useState(() => keptReplay(code));
  if (view && (onScreen?.id !== view.id || onScreen.called !== view.calls.length > 0)) {
    if (onScreen?.called && onScreen.id !== view.id) setLastCalled({ id: onScreen.id, number: onScreen.number });
    setOnScreen({ id: view.id, number: view.number, called: view.calls.length > 0 });
  }
  useEffect(() => { if (lastCalled) keepReplay(code, lastCalled); }, [code, lastCalled]);

  const [show, setShow] = useState<Show | null>(null);
  const canvas = useCallback((element: HTMLCanvasElement) => {
    const made = new Show(element, (race) => serverNow() - race.startsAt);
    if (import.meta.env.DEV) Object.assign(window, { show: made });
    setShow(made);
    return () => { made.destroy(); setShow(null); };
  }, []);
  const snapshot = useSyncExternalStore(show?.subscribe ?? never, show?.getSnapshot ?? empty);
  // The near lane stays above the desk, however many lines its words take this time. On a low screen the
  // words float above the desk instead of making it taller, so the lane has to clear them too.
  const deskBox = useCallback((box: HTMLDivElement | null) => {
    const desk = box?.firstElementChild;
    if (!show || !desk) return;
    const parts = [desk, ...desk.querySelectorAll("[data-floats]")];
    const watch = new ResizeObserver(() => {
      const top = Math.min(...parts.filter((p) => p.getClientRects().length > 0).map((p) => p.getBoundingClientRect().top));
      show.stage.setDesk(Math.ceil(desk.getBoundingClientRect().bottom - top));
    });
    for (const part of parts) watch.observe(part);
    return () => watch.disconnect();
  }, [show]);

  const [hint, setHint] = useState<string | null>(null);
  const hintTimer = useRef(0);
  const tell = useCallback((text: string) => {
    setHint(text);
    clearTimeout(hintTimer.current);
    hintTimer.current = window.setTimeout(() => setHint(null), 4200);
  }, []);
  /** A spoken phrase that named nobody, held back to see if the real call comes next. */
  const doubt = useRef<{ timer: number; hint: string } | null>(null);
  const lastTaken = useRef(0);

  const clockSet = useClockSet();
  useEffect(() => { if (show && view && clockSet) show.load(view); }, [show, view, clockSet]);
  useEffect(() => { if (show && lines) show.setLines(lines); }, [show, lines]);

  // ---------- calling ----------

  /** Races in a row that nobody has called. */
  const idle = useRef(0);
  const lastUseful = useRef(0);
  const raceId = view?.id;
  const over = snapshot.phase === "podium";
  /** How many tabs have this track open, this one included. */
  const [people, setPeople] = useState(1);
  const alone = people < 2;
  const latest = useRef({ show, view, snapshot, podiumUntil, alone });
  useEffect(() => { latest.current = { show, view, snapshot, podiumUntil, alone }; });
  // Read when it is called, as a voice being saved calls it again once the save is done.
  const hold = useCallback(() => {
    const { view, snapshot } = latest.current;
    if (!view || snapshot.phase !== "podium") return;
    void holdPodium({ raceId: view.id as Id<"races">, casterId }).catch(() => undefined);
  }, [holdPodium]);

  // The prediction idea waits for the second half of the race, where backing a runner has a fair chance of coming true.
  const startsAt = view?.startsAt;
  const [betRace, setBetRace] = useState<string | null>(null);
  useEffect(() => {
    if (!raceId || startsAt === undefined || !clockSet) return;
    const timer = setTimeout(() => setBetRace(raceId), Math.max(0, startsAt + BET_FROM_MS - serverNow()));
    return () => clearTimeout(timer);
  }, [raceId, startsAt, clockSet]);
  // One bet a race, said, typed or tapped, or tapping through every runner would make the stamp a sure thing.
  const [backedRace, setBackedRace] = useState<string | null>(null);
  // A reload in the middle of the race still knows, from the calls this browser made.
  const backed = backedRace === raceId || (view?.calls.some((c) => (show?.isMine(c.id) ?? false) && backs(c).length > 0) ?? false);
  const betTime = betRace === raceId && !backed && !over;

  const [veteran, setVeteran] = useState(() => recall(CALLED_KEY) !== null);
  const markCalled = useCallback(() => { remember(CALLED_KEY, "yes"); setVeteran(true); }, []);

  const [inviting, setInviting] = useState<Inviting>(null);
  // Every visit opens a track of its own, so somebody playing alone never sees a call happen on another screen.
  // The ask waits for the podium: in the race it would cover the caption of the call that just landed.
  const inviteDue = useRef(false);
  /** The race whose podium invite button asks to be pressed, once. */
  const [nudgeRace, setNudgeRace] = useState<string | null>(null);
  const offerInvite = useCallback(() => {
    if (recall(INVITED_KEY) === null) inviteDue.current = true;
  }, []);
  useEffect(() => {
    if (snapshot.phase !== "podium" || !inviteDue.current || !alone) return;
    // Once the winner has had a moment of their own.
    // The podium button asks, rather than the card opening by itself: the card would cover who won.
    const timer = setTimeout(() => {
      inviteDue.current = false;
      // Used up only once it is seen: a reload before this podium would otherwise lose it for good.
      remember(INVITED_KEY, "yes");
      setNudgeRace(raceId ?? null);
    }, INVITE_ON_PODIUM_MS);
    return () => clearTimeout(timer);
  }, [snapshot.phase, alone, raceId]);

  /** The next spoken phrase is the first since the mic went live, which is nearly always somebody testing it. */
  const micCheck = useRef(false);

  /** True if the race took it. */
  const send = useCallback((text: string, source: "voice" | "typed" | "tap", heardMs: number | null = null): boolean => {
    const { show, view, snapshot } = latest.current;
    const no = (why: string) => { tell(why); return false; };
    if (source === "voice" && (!show || !view || show.isEcho(text))) return false;
    // A slow phone can show the desk before the track has arrived. A shake alone would look like a refusal.
    if (!show || !view) return no("Getting the track ready. Try again in a second.");
    // A mic left on hears the podium being read out and the room cheering. None of that is a late call.
    if (snapshot.phase === "podium") return source === "voice" ? false : no("That race is over. Save it for the next one.");
    // Sent now, it would wait for the connection and land long after its moment. The socket can look
    // open for a minute after the network under it has gone.
    if (!navigator.onLine || !online()) return no("You're offline, so the track can't hear you. Hang on.");
    const checkingMic = source === "voice" && (micCheck.current || !veteran);
    if (source === "voice") micCheck.current = false;
    const { events, improvised } = parseCall(text, { lastRacer: lastRacer(view) });
    if (events.length === 0) {
      const nobody = source === "voice" ? spokenNothing(text, checkingMic) : namedNobody(text, source);
      if (nobody?.waitMs === 0) return no(nobody.hint);
      // Answers can overtake each other, so the lead-in may turn up just after the call it led into.
      if (!nobody || Date.now() - lastTaken.current < SPOKEN_GRACE_MS) return false;
      // Somebody who keeps talking still hears about it in time, about the last thing they said.
      if (doubt.current) doubt.current.hint = nobody.hint;
      else {
        const waiting = { hint: nobody.hint, timer: window.setTimeout(() => { doubt.current = null; tell(waiting.hint); }, nobody.waitMs) };
        doubt.current = waiting;
      }
      return false;
    }
    // A word about an earlier call would read as being about this one.
    clearTimeout(doubt.current?.timer);
    doubt.current = null;
    clearTimeout(hintTimer.current);
    setHint(null);
    lastTaken.current = Date.now();
    idle.current = 0;
    lastUseful.current = Date.now();
    markCalled();
    const atMs = Math.max(0, Math.round(show.raceMs));
    if (show.raceMs < 0) tell("Saved for the starting gun.");
    const local = show.addLocal({ text, source, atMs, events, improvised, heardMs });
    // Straight away, so a second tap can't place a second bet before the first is answered.
    const bet = backs({ text, events }).length > 0;
    if (bet) setBackedRace(view.id);
    const sent = call({ raceId: view.id as Id<"races">, casterId, text, source, atMs, ...(heardMs === null ? {} : { heardMs }) });
    void sent.catch(() => null).then((answer) => {
      show.settle(local, answer?.status === "ok" ? answer.callId : null);
      // A bet that never reached the track can be made again.
      if (bet && answer?.status !== "ok") setBackedRace((r) => (r === view.id ? null : r));
      if (answer?.status === "ok") offerInvite();
      if (!answer) tell("That one didn't reach the track. Try it again.");
      else if (answer.status === "limited") tell("Easy! Let them catch their breath for a second.");
      else if (answer.status === "full") tell("This race can't take any more. Save it for the next one.");
      else if (answer.status === "over") tell("Just too late. Save it for the next race.");
    });
    return true;
  }, [call, online, tell, markCalled, veteran, offerInvite]);

  // ---------- microphone ----------

  const [micState, setMicState] = useState<MicState>("off");
  const [talking, setTalking] = useState(false);
  const [mic, setMic] = useState<Mic | null>(null);
  const sendNow = useRef(send);
  useEffect(() => { sendNow.current = send; }, [send]);
  // Any pause ends a phrase, so "Kevin… falls asleep" arrives in two halves that each mean the wrong thing.
  const joiner = useRef<Joiner | null>(null);
  useEffect(() => {
    const made = new Joiner(
      (text) => {
        const { view } = latest.current;
        return view ? parseCall(text, { lastRacer: lastRacer(view) }) : { events: [], improvised: false };
      },
      (h) => { sendNow.current(h.text, "voice", h.heardMs); },
    );
    joiner.current = made;
    return () => made.stop();
  }, []);
  const hear = useCallback((h: Heard) => {
    const { show, snapshot } = latest.current;
    // Not even held for joining: it would be glued onto the next real call.
    if (show?.isEcho(h.text) || snapshot.phase === "podium") return;
    joiner.current?.hear(h);
  }, []);
  const toggleMic = useCallback(() => {
    let current = mic;
    if (!current) {
      current = new Mic(transcriber(() => convex.action(api.voice.micToken, { casterId })), {
        state: setMicState,
        talking: (on) => {
          setTalking(on);
          joiner.current?.talking(on);
        },
        heard: hear,
        trouble: (error) => {
          console.warn("Speech failed", error);
          // Blaming the speaker for a slow connection only gets them shouting.
          tell(error instanceof DOMException && error.name === "TimeoutError" ? "Your connection is slow, so that one got lost. Say it again, or type it." : "Didn't catch that. Say it again?");
        },
      });
      setMic(current);
    }
    if (current.state === "live" || current.state === "asking") {
      current.stop();
      sound.play("micOff");
    } else {
      lastUseful.current = Date.now();
      void current.start().then(() => {
        if (current.state !== "live") return;
        micCheck.current = true;
        sound.play("micOn");
      });
    }
  }, [mic, convex, tell, hear]);
  useEffect(() => () => mic?.stop(), [mic]);
  // Nobody should be on air without knowing it: not from another tab, and not after they stopped playing.
  useEffect(() => {
    if (!mic || micState !== "live") return;
    const hide = () => {
      if (!document.hidden) return;
      mic.stop();
      tell("The mic went off when you left. Take it again whenever you like.");
    };
    const timer = setInterval(() => {
      if (Date.now() - lastUseful.current < MIC_IDLE_MS) return;
      mic.stop();
      tell("The mic went off because nothing was being called.");
    }, 5000);
    document.addEventListener("visibilitychange", hide);
    return () => { document.removeEventListener("visibilitychange", hide); clearInterval(timer); };
  }, [mic, micState, tell]);
  useEffect(() => { show?.setMicLive(micState === "live"); }, [show, micState]);
  // A mic that drops out on its own (a phone call, a lost headset) passes through "off" on the way, and
  // the desk only says what it is now, so without this it looks as if the button had never been pressed.
  const micWas = useRef<MicState>("off");
  useEffect(() => {
    if (micState === "off") return;
    // When it gave up on transcribing, the desk's own "type instead" is the right advice, not "tap again".
    if (micWas.current === "live" && (micState === "missing" || micState === "unavailable") && !mic?.gaveUp) tell("Your mic went off. Tap to try again.");
    micWas.current = micState;
  }, [micState, tell, mic]);

  // Space works the mic, unless somebody is typing or on a button.
  useEffect(() => {
    const press = (e: KeyboardEvent) => {
      idle.current = 0;
      if (e.code !== "Space" || e.repeat || (e.target instanceof HTMLElement && e.target.closest("input,button,a"))) return;
      e.preventDefault();
      // Somebody still typing when the race ended would take the mic without meaning to.
      if (latest.current.snapshot.phase === "podium" && mic?.state !== "live") return;
      toggleMic();
    };
    addEventListener("keydown", press);
    return () => removeEventListener("keydown", press);
  }, [mic, toggleMic]);

  // ---------- your own voice, for the replay ----------

  const takes = useRef<Take[]>([]);
  useEffect(() => {
    if (!mic || !show || !raceId || micState !== "live" || over) return;
    const blob = mic.record();
    if (!blob) return;
    const take: Take = { raceId, fromMs: Math.round(show.raceMs), toMs: Infinity, blob };
    takes.current = [...takes.current.filter((t) => t.raceId === raceId), take];
    return () => {
      take.toMs = show.raceMs;
      mic.stopRecording();
    };
  }, [mic, show, raceId, micState, over]);

  // ---------- keeping the races coming ----------

  /** The race after which nobody seemed to be here. */
  const [restingAfter, setRestingAfter] = useState<string | null>(null);
  const resting = restingAfter !== null && restingAfter === raceId;
  useEffect(() => {
    if (!raceId) return;
    return () => { idle.current += 1; };
  }, [raceId]);
  useEffect(() => {
    let busy = 0;
    const timer = setInterval(() => {
      const { show, view, snapshot, podiumUntil } = latest.current;
      if (!show || !view || document.hidden || Date.now() < busy || !online()) return;
      const stale = show.raceMs > 80_000 && snapshot.podiumFor < 2;
      if (snapshot.phase === "podium" && !view.result) {
        busy = Date.now() + 1200;
        void finish({ raceId: view.id as Id<"races"> }).catch(() => undefined);
      } else if (snapshot.phase === "podium" && ((podiumUntil !== null && serverNow() >= podiumUntil) || stale)) {
        if (idle.current >= IDLE_RACES) return setRestingAfter(view.id);
        busy = Date.now() + 2500;
        void nextRace({ code, after: view.number }).catch(() => undefined);
      }
    }, 300);
    return () => clearInterval(timer);
  }, [code, finish, nextRace, online]);
  const skip = () => {
    idle.current = 0;
    setRestingAfter(null);
    if (!view) return;
    void nextRace({ code, after: view.number, casterId }).then(
      (answer) => { if (answer === "held") tell("Hang on, somebody's still sharing this race."); },
      () => tell("Couldn't reach the track."),
    );
  };

  const [text, setText] = useState("");

  if (view === null && missing) {
    return (
      <main className="grid h-full place-items-center bg-sun p-6 text-center text-ink">
        <div className="flex flex-col items-center gap-6">
          <Logo />
          <p className="font-display text-2xl">There's no track called {code}.</p>
          <Link to="/" className="press sticker-sm rounded-full bg-tomato px-5 py-3 font-bold text-milk">Open a new one</Link>
        </div>
      </main>
    );
  }

  const caller = view ? podiumCaller(show, view.calls, snapshot.finishers) : null;
  const shared = view && view.calls.length > 0 ? { raceId: view.id, text: shareLine(snapshot.finishers[0] ?? 0, caller) } : null;

  return (
    <main className="relative h-full overflow-hidden bg-sun select-none" onPointerDown={() => { idle.current = 0; }}>
      <h1 className="sr-only">Vroom: a race where whatever the commentator says happens</h1>
      <canvas ref={canvas} className="absolute inset-0 size-full" aria-hidden />
      {/* Above the podium's words, so the invite card opens over them. Only the buttons take clicks. */}
      <header className="group/head pointer-events-none absolute inset-x-0 top-0 z-40 flex items-start justify-between p-4 *:pointer-events-auto short:p-2.5">
        <Logo className="shrink-0 max-[359px]:shrink" />
        <div className="flex items-center gap-2.5 sm:gap-3.5">
          {view && <Watching code={code} onCount={setPeople} />}
          {/* The progress strip stops 340 px short of the right edge, or 280 px on screens 480 px tall or less (Stage.drawStrip), so the words only show where
              they fit, and a narrow phone has no room for both. The podium has its own replay button. */}
          {lastCalled && !over && (
            <NewTab
              href={`/replay/${lastCalled.id}`}
              aria-label={`Watch race ${lastCalled.number} again`}
              title={`Watch race ${lastCalled.number} again`}
              className="max-[1400px]:px-3 group-has-[[data-watching]]/head:px-3 max-[409px]:group-has-[[data-watching]]/head:hidden"
              data-replay
            >
              <ReplayIcon /><span className="max-[1400px]:hidden group-has-[[data-watching]]/head:hidden">Replay of race {lastCalled.number}</span>
            </NewTab>
          )}
          <Invite inviting={inviting} setInviting={setInviting} />
          <SoundButton />
        </div>
      </header>

      <CaptionBand caption={snapshot.caption} talking={talking && snapshot.phase !== "podium"} pictures={view?.pictures} />
      <Countdown count={snapshot.count} />
      {snapshot.phase !== "podium" && <div ref={deskBox} className="contents"><Desk mic={mic} micState={micState} talking={talking} hint={hint} text={text} setText={setText} onMic={toggleMic} onSend={send} firstTime={!veteran} betTime={betTime} alone={alone} /></div>}

      <Result snapshot={snapshot} recap={view?.recapText ?? null} caller={caller}>
        <Button tone="tomato" className={`px-6 text-lg max-sm:px-4 max-sm:text-base ${ON_PODIUM}`} onClick={skip}>
          {resting ? "Still there? Race again" : <>Next race<NextIn until={podiumUntil} /></>}
        </Button>
        {view && view.calls.length > 0 && (
          <>
            <NewTab href={`/replay/${view.id}`} tone="sun" className={ON_PODIUM} onClick={hold}>
              <ReplayIcon /><span className="low:hidden">Watch the replay</span><span className="hidden low:inline">Replay</span>
            </NewTab>
            {/* Calling the winner is the moment somebody wants to tell a friend about, so then it gets a button of its own. */}
            {shared && caller?.stamp?.mine && <ShareReplay key={`brag:${shared.raceId}`} {...shared} onShare={hold} brag />}
            {/* The server takes a voice only once it has settled who won. */}
            {view.result && <AddVoice key={view.id} raceId={view.id} takes={takes} tell={tell} hold={hold} spoken={view.calls.filter((c) => c.source === "voice" && (show?.isMine(c.id) ?? false)).map((c) => c.atMs)} />}
          </>
        )}
        {micState === "live" && <Button className={`text-tomato! ${ON_PODIUM}`} onClick={toggleMic}><MicIcon className="size-5" />On air</Button>}
        {/* The wait for the next race is the moment to bring in a second screen, and the reason to. */}
        {alone && (
          <Button className={ON_PODIUM} onClick={() => shareTrack(setInviting)} style={nudgeRace !== null && nudgeRace === view?.id ? { animation: "nudge 1.5s ease-in-out infinite" } : undefined}>
            <FriendIcon />
            {touch() ? "Invite a friend" : <><span className="low:hidden">Play on your phone too</span><span className="hidden low:inline">Add your phone</span></>}
          </Button>
        )}
        <div className="flex w-full flex-wrap items-center gap-x-5 gap-y-2 tall:justify-center low:gap-x-3 low:gap-y-1 low:text-[15px]">
          {shared && !caller?.stamp?.mine && <ShareReplay key={shared.raceId} {...shared} onShare={hold} />}
          <Link to="/museum" className={TEXT_LINK}>Things people called</Link>
        </div>
        {hint && <p className="w-full text-[15px] text-sun" role="status">{hint}</p>}
      </Result>
    </main>
  );
}

const never = () => () => undefined;
const empty = () => EMPTY;

/** The seconds left on the podium. Every screen counts down to the same moment. */
function NextIn({ until }: { until: number | null }) {
  const [, tick] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => tick((n) => n + 1), 250);
    return () => clearInterval(timer);
  }, []);
  const left = until === null ? 0 : Math.ceil((until - serverNow()) / 1000);
  return left > 0 ? ` in ${left}` : null;
}

function Watching({ code, onCount }: { code: string; onCount: (people: number) => void }) {
  const people = usePresence(api.presence, code, tabId, 20_000)?.filter((p) => p.online).length ?? 1;
  useEffect(() => onCount(people), [people, onCount]);
  if (people < 2) return null;
  return (
    <span className="sticker-sm inline-flex items-center gap-1.5 rounded-full bg-ink px-3 py-2 font-bold text-cream" title={`${people} people on this track`} data-watching>
      <EyeIcon />{people}
    </span>
  );
}

const SHARED = { title: "Vroom", text: "Whatever we say happens in this race:" };

/** Phones have a real share sheet. A computer shows a code for the phone next to it. */
function shareTrack(setInviting: (inviting: Inviting) => void): void {
  if (navigator.share && touch()) void navigator.share({ ...SHARED, url: location.href }).catch(() => undefined);
  else setInviting({ share: false });
}

function Invite({ inviting, setInviting }: { inviting: Inviting; setInviting: (inviting: Inviting) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const close = useCallback(() => setInviting(null), [setInviting]);
  useEffect(() => {
    if (!inviting) return;
    const away = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) close(); };
    const escape = (e: KeyboardEvent) => { if (e.key === "Escape") close(); };
    addEventListener("pointerdown", away);
    addEventListener("keydown", escape);
    return () => { removeEventListener("pointerdown", away); removeEventListener("keydown", escape); };
  }, [inviting, close]);
  return (
    <div ref={box} className="relative flex">
      <Button onClick={() => (inviting ? close() : shareTrack(setInviting))} aria-label="Invite a friend to this track" aria-expanded={inviting !== null} className="max-lg:px-3"><FriendIcon /><span className="max-lg:hidden short:hidden">Invite</span></Button>
      {inviting && <InviteCard url={location.href} share={inviting.share} />}
    </div>
  );
}

function InviteCard({ url, share }: { url: string; share: boolean }) {
  const code = useMemo(() => {
    if (share) return null;
    try {
      return qr(url);
    } catch {
      return null;
    }
  }, [url, share]);
  const [copied, setCopied] = useState(false);
  const copy = () => void navigator.clipboard.writeText(url).then(() => setCopied(true), () => window.prompt("Copy this link", url));
  const sheet = share && typeof navigator.share === "function";
  return (
    <div role="dialog" aria-label="Invite a friend" className="sticker absolute top-full right-0 mt-5 flex w-[250px] flex-col items-center gap-3 rounded-2xl bg-milk p-4 text-center text-ink" style={{ animation: "pop-in 220ms var(--ease-pop)" }}>
      {code && <QrCode grid={code} />}
      <p className="text-[15px] leading-snug font-bold text-balance">
        {share ? "Send this track to a friend. Whatever you say happens on their screen too." : code ? "Point your phone here. Whatever you say there happens here." : "Send this link. Whatever they say there happens here."}
      </p>
      {sheet
        ? <Button tone="tomato" onClick={() => void navigator.share({ ...SHARED, url }).catch(() => undefined)}>Send the link</Button>
        : <Button tone="tomato" onClick={copy}>{copied ? "Link copied" : "Copy the link"}</Button>}
    </div>
  );
}

function QrCode({ grid }: { grid: boolean[][] }) {
  // Scanners need four light modules all round.
  const n = grid.length + 8;
  const dark = grid.flatMap((row, y) => row.flatMap((on, x) => (on ? [`M${x + 4} ${y + 4}h1v1h-1z`] : []))).join("");
  return (
    <svg viewBox={`0 0 ${n} ${n}`} className="size-[200px] rounded-lg bg-white" shapeRendering="crispEdges" role="img" aria-label="QR code for this track">
      <path d={dark} fill="#1b1431" />
    </svg>
  );
}

/** The replay, with a line saying who won. A loud button when you called the winner, and a quiet link when you didn't. */
function ShareReplay({ raceId, text, onShare, brag = false }: { raceId: string; text: string; onShare: () => void; brag?: boolean }) {
  const [copied, setCopied] = useState(false);
  const gone = useRef<AbortController | null>(null);
  useEffect(() => {
    const podium = new AbortController();
    gone.current = podium;
    return () => podium.abort();
  }, []);
  // The next race would start behind the share sheet, on every screen, while the sender is still picking a friend.
  const send = () => {
    if (!gone.current) return;
    void holdUntil(shareReplay(`${location.origin}/replay/${raceId}`, text), onShare, HOLD_AGAIN_MS, gone.current.signal).then(setCopied);
  };
  if (brag) {
    // Both labels take the same room, so the button doesn't jump rows under the cursor when it says it copied.
    return (
      <Button tone="sky" className={ON_PODIUM} onClick={send}>
        <ShareIcon />
        <span className="grid">
          <span className={`col-start-1 row-start-1 ${copied ? "invisible" : ""}`}>Brag about it</span>
          <span className={`col-start-1 row-start-1 ${copied ? "" : "invisible"}`}>Copied!</span>
        </span>
      </Button>
    );
  }
  return <button type="button" className={TEXT_LINK} onClick={send}>{copied ? "Replay copied" : "Send the replay"}</button>;
}

interface VoiceProps {
  raceId: string;
  takes: { readonly current: Take[] };
  /** When you called something out loud, in race time. */
  spoken: number[];
  tell: (text: string) => void;
  /** Keeps the podium up on every screen, so the next race doesn't take the button away mid-save, and again so the answer can be read. */
  hold: () => void;
}

function AddVoice({ raceId, takes, spoken, tell, hold }: VoiceProps) {
  const share = useAction(api.replays.share);
  const [voice, setVoice] = useState<"idle" | "saving" | "saved">("idle");
  const addVoice = async () => {
    // The mic may have gone off and on again. Share the stretch with the most calls in it.
    const calls = (t: Take) => spoken.filter((at) => at >= t.fromMs && at <= t.toMs + 3000).length;
    const best = takes.current.filter((t) => t.raceId === raceId).sort((a, b) => calls(b) - calls(a))[0];
    if (!best) return tell("There's no recording of you from this race.");
    hold();
    const holding = setInterval(hold, HOLD_AGAIN_MS);
    setVoice("saving");
    try {
      const blob = await best.blob;
      const answer = await share({ raceId: raceId as Id<"races">, casterId, audio: await blob.arrayBuffer(), type: blob.type, offsetMs: best.fromMs });
      if (answer === "refused") throw new Error("The server turned it down");
      setVoice(answer === "saved" ? "saved" : "idle");
      tell(answer === "saved" ? "Your voice is in the replay. Anyone with the link can hear it." : "Six people are in this replay already, so it's full.");
    } catch (error) {
      console.warn("Recording not saved", error);
      setVoice("idle");
      tell("Your voice couldn't be added this time.");
    } finally {
      clearInterval(holding);
      hold();
    }
  };
  if (spoken.length === 0) return null;
  return <Button tone="mint" className={ON_PODIUM} disabled={voice !== "idle"} onClick={() => void addVoice()}>{voice === "saved" ? "Your voice is in it" : voice === "saving" ? "Adding…" : "Put my voice in it"}</Button>;
}

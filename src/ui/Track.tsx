import usePresence from "@convex-dev/presence/react";
import { useAction, useConvex, useMutation, useQuery } from "convex/react";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { parseCall } from "../../shared/parser";
import { sound } from "../audio/sound";
import { casterId, tabId } from "../lib/caster";
import { serverNow, useClockSet } from "../lib/clock";
import { Show, type RaceView, type Snapshot } from "../race/show";
import { Mic, type Heard, type MicState } from "../voice/mic";
import { transcriber } from "../voice/transcribe";
import { Button, EyeIcon, FriendIcon, Link, Logo, MicIcon, SoundButton } from "./bits";
import { Desk } from "./Desk";
import { CaptionBand, Countdown, Result } from "./Overlay";

const EMPTY: Snapshot = { phase: "waiting", count: null, caption: null, finishers: [], podiumFor: 0 };
const PODIUM_SECONDS = 11;
/** Races that run with nobody calling before the track goes quiet. */
const IDLE_RACES = 4;
/** An open mic that nobody calls into switches itself off. */
const MIC_IDLE_MS = 4 * 60_000;

/** A stretch of your own voice, kept in this tab until you choose to share it. */
interface Take { raceId: string; fromMs: number; toMs: number; blob: Promise<Blob> }

export function Track({ code }: { code: string }) {
  const convex = useConvex();
  const view = useQuery(api.rooms.watch, { code }) as RaceView | null | undefined;
  const lines = useQuery(api.voice.lines, {});
  const call = useMutation(api.rooms.call);
  const finish = useMutation(api.rooms.finish);
  const nextRace = useMutation(api.rooms.nextRace);
  const wake = useMutation(api.rooms.wake);
  const online = useCallback(() => convex.connectionState().isWebSocketConnected, [convex]);

  // An old track has no race until somebody opens its link again.
  const [missing, setMissing] = useState(false);
  useEffect(() => {
    if (view === null) void wake({ code }).then((exists) => setMissing(!exists)).catch(() => undefined);
  }, [view, wake, code]);

  const [show, setShow] = useState<Show | null>(null);
  const canvas = useCallback((element: HTMLCanvasElement) => {
    const made = new Show(element, (race) => serverNow() - race.startsAt);
    if (import.meta.env.DEV) Object.assign(window, { show: made });
    setShow(made);
    return () => { made.destroy(); setShow(null); };
  }, []);
  const snapshot = useSyncExternalStore(show?.subscribe ?? never, show?.getSnapshot ?? empty);

  const [hint, setHint] = useState<string | null>(null);
  const hintTimer = useRef(0);
  const tell = useCallback((text: string) => {
    setHint(text);
    clearTimeout(hintTimer.current);
    hintTimer.current = window.setTimeout(() => setHint(null), 4200);
  }, []);

  const clockSet = useClockSet();
  useEffect(() => { if (show && view && clockSet) show.load(view); }, [show, view, clockSet]);
  useEffect(() => { if (show && lines) show.setLines(lines); }, [show, lines]);

  // ---------- calling ----------

  /** Races in a row that nobody has called. */
  const idle = useRef(0);
  const lastUseful = useRef(0);
  const latest = useRef({ show, view, snapshot });
  useEffect(() => { latest.current = { show, view, snapshot }; });

  /** True if the race took it. */
  const send = useCallback((text: string, source: "voice" | "typed" | "tap", heardMs: number | null = null): boolean => {
    const { show, view, snapshot } = latest.current;
    const no = (why: string) => { tell(why); return false; };
    if (!show || !view || (source === "voice" && show.isEcho(text))) return false;
    if (snapshot.phase === "podium") return no("That race is over. Save it for the next one.");
    // Sent now, it would wait for the connection and land long after its moment.
    if (!online()) return no("You're offline, so the track can't hear you. Hang on.");
    const before = view.calls.at(-1)?.events.map((e) => e.who).find((w) => w !== undefined && w >= 0) ?? null;
    const { events, improvised } = parseCall(text, { lastRacer: before });
    if (events.length === 0) {
      return no(source === "voice" ? `Heard “${text.slice(0, 60)}”. Name a runner, like “Crab falls asleep”.` : "Name a runner or a thing, like “Crab trips over a trombone”.");
    }
    idle.current = 0;
    lastUseful.current = Date.now();
    const atMs = Math.max(0, Math.round(show.raceMs));
    if (show.raceMs < 0) tell("Saved for the starting gun.");
    const local = show.addLocal({ text, source, atMs, events, improvised, heardMs });
    const sent = call({ raceId: view.id as Id<"races">, casterId, text, source, atMs, ...(heardMs === null ? {} : { heardMs }) });
    void sent.catch(() => null).then((answer) => {
      show.settle(local, answer?.status === "ok" ? answer.callId : null);
      if (!answer) tell("That one didn't reach the track. Try it again.");
      else if (answer.status === "limited") tell("Easy! Let them catch their breath for a second.");
      else if (answer.status === "full") tell("This race can't take any more. Save it for the next one.");
      else if (answer.status === "over") tell("Just too late. Save it for the next race.");
    });
    return true;
  }, [call, online, tell]);

  // ---------- microphone ----------

  const [micState, setMicState] = useState<MicState>("off");
  const [talking, setTalking] = useState(false);
  const [mic, setMic] = useState<Mic | null>(null);
  const heard = useRef<(h: Heard) => void>(() => undefined);
  useEffect(() => { heard.current = (h) => { send(h.text, "voice", h.heardMs); }; }, [send]);
  const toggleMic = useCallback(() => {
    let current = mic;
    if (!current) {
      current = new Mic(transcriber(() => convex.action(api.voice.micToken, { casterId })), {
        state: setMicState,
        talking: setTalking,
        heard: (h) => heard.current(h),
        trouble: (error) => { console.warn("Speech failed", error); tell("Didn't catch that. Say it again?"); },
      });
      setMic(current);
    }
    if (current.state === "live" || current.state === "asking") {
      current.stop();
      sound.play("micOff");
    } else {
      lastUseful.current = Date.now();
      void current.start().then(() => { if (current.state === "live") sound.play("micOn"); });
    }
  }, [mic, convex, tell]);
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
  const raceId = view?.id;
  const over = snapshot.phase === "podium";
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
      const { show, view, snapshot } = latest.current;
      if (!show || !view || document.hidden || Date.now() < busy || !online()) return;
      const stale = show.raceMs > 80_000 && snapshot.podiumFor < 2;
      if (snapshot.phase === "podium" && !view.result) {
        busy = Date.now() + 1200;
        void finish({ raceId: view.id as Id<"races"> }).catch(() => undefined);
      } else if (snapshot.phase === "podium" && (snapshot.podiumFor >= PODIUM_SECONDS || stale)) {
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
    if (view) void nextRace({ code, after: view.number }).catch(() => tell("Couldn't reach the track."));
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

  return (
    <main className="relative h-full overflow-hidden bg-sun select-none" onPointerDown={() => { idle.current = 0; }}>
      <h1 className="sr-only">Called It: a race where whatever the commentator says happens</h1>
      <canvas ref={canvas} className="absolute inset-0 size-full" aria-hidden />
      <header className="absolute inset-x-0 top-0 z-30 flex items-start justify-between p-4 short:p-2.5">
        <Logo />
        <div className="flex items-center gap-3.5">
          {view && <Watching code={code} />}
          <Invite onCopied={() => tell("Link copied. Anyone who opens it can call this race too.")} />
          <SoundButton />
        </div>
      </header>

      <CaptionBand caption={snapshot.caption} talking={talking && snapshot.phase !== "podium"} />
      <Countdown count={snapshot.count} />
      {snapshot.phase !== "podium" && <Desk mic={mic} micState={micState} talking={talking} hint={hint} text={text} setText={setText} onMic={toggleMic} onSend={send} />}

      <Result snapshot={snapshot} recap={view?.recapText ?? null}>
        <Button tone="tomato" className="px-6 py-3 text-lg" onClick={skip}>
          {resting ? "Still there? Race again" : `Next race${snapshot.podiumFor < PODIUM_SECONDS ? ` in ${PODIUM_SECONDS - snapshot.podiumFor}` : ""}`}
        </Button>
        {view && view.calls.length > 0 && (
          <ShareReplay key={view.id} raceId={view.id} takes={takes} tell={tell} spoken={view.calls.filter((c) => c.source === "voice" && (show?.isMine(c.id) ?? false)).map((c) => c.atMs)} />
        )}
        {micState === "live" && <Button className="py-3 text-tomato!" onClick={toggleMic}><MicIcon className="size-5" />On air</Button>}
        <Link to="/museum" className="font-bold text-cream underline decoration-2 underline-offset-4 hover:text-milk">Things people called</Link>
        {hint && <p className="w-full text-[15px] text-sun" role="status">{hint}</p>}
      </Result>
    </main>
  );
}

const never = () => () => undefined;
const empty = () => EMPTY;

function Watching({ code }: { code: string }) {
  const people = usePresence(api.presence, code, tabId, 20_000)?.filter((p) => p.online).length ?? 1;
  if (people < 2) return null;
  return (
    <span className="sticker-sm inline-flex items-center gap-1.5 rounded-full bg-ink px-3 py-2 font-bold text-cream" title={`${people} people on this track`}>
      <EyeIcon />{people}
    </span>
  );
}

function Invite({ onCopied }: { onCopied: () => void }) {
  const share = async () => {
    const url = location.href;
    // Phones have a real share sheet. On a computer it is mostly in the way.
    if (navigator.share && matchMedia("(pointer: coarse)").matches) await navigator.share({ title: "Called It", text: "Whatever we say happens in this race:", url }).catch(() => undefined);
    else await navigator.clipboard.writeText(url).then(onCopied, () => window.prompt("Copy this link", url));
  };
  return <Button onClick={() => void share()} aria-label="Invite a friend to this track" className="max-sm:px-3"><FriendIcon /><span className="max-sm:hidden short:hidden">Invite</span></Button>;
}

interface ShareProps {
  raceId: string;
  takes: { readonly current: Take[] };
  /** When you called something out loud, in race time. */
  spoken: number[];
  tell: (text: string) => void;
}

function ShareReplay({ raceId, takes, spoken, tell }: ShareProps) {
  const share = useAction(api.replays.share);
  const [voice, setVoice] = useState<"idle" | "saving" | "saved">("idle");
  const copy = async () => {
    const url = `${location.origin}/replay/${raceId}`;
    await navigator.clipboard.writeText(url).then(() => tell("Replay link copied."), () => window.prompt("Copy this link", url));
  };
  const addVoice = async () => {
    // The mic may have gone off and on again. Share the stretch with the most calls in it.
    const calls = (t: Take) => spoken.filter((at) => at >= t.fromMs && at <= t.toMs + 3000).length;
    const best = takes.current.filter((t) => t.raceId === raceId).sort((a, b) => calls(b) - calls(a))[0];
    if (!best) return tell("There's no recording of you from this race.");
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
    }
  };
  return (
    <>
      <Button tone="sun" className="py-3" onClick={() => void copy()}>Copy replay link</Button>
      {spoken.length > 0 && <Button tone="mint" className="py-3" disabled={voice !== "idle"} onClick={() => void addVoice()}>{voice === "saved" ? "Your voice is in it" : voice === "saving" ? "Adding…" : "Put my voice in it"}</Button>}
    </>
  );
}

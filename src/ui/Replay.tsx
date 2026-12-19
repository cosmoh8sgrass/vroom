import { useQuery } from "convex/react";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { api } from "../../convex/_generated/api";
import { sound } from "../audio/sound";
import { Show, type RaceView, type Snapshot } from "../race/show";
import { Button, Link, Logo, SoundButton } from "./bits";
import { podiumCaller } from "./moments";
import { CaptionBand, Countdown, Result } from "./Overlay";

const EMPTY: Snapshot = { phase: "waiting", count: null, caption: null, finishers: [], podiumFor: 0 };
const never = () => () => undefined;
const empty = () => EMPTY;
const LEAD_IN_MS = 3000;
/** Until somebody presses play, everyone waits at the start line. */
const BEFORE_MS = -10_000;

/** The same race again, worked out from the same calls. Nothing was filmed. */
export function Replay({ raceId }: { raceId: string }) {
  const replay = useQuery(api.replays.get, { raceId });
  const lines = useQuery(api.voice.lines, {});
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const clock = useRef<number | null>(null);
  useEffect(() => { clock.current = startedAt; }, [startedAt]);
  const [show, setShow] = useState<Show | null>(null);
  const canvas = useCallback((element: HTMLCanvasElement) => {
    const made = new Show(element, () => (clock.current === null ? BEFORE_MS : performance.now() - clock.current));
    setShow(made);
    return () => { made.destroy(); setShow(null); };
  }, []);
  const snapshot = useSyncExternalStore(show?.subscribe ?? never, show?.getSnapshot ?? empty);

  useEffect(() => { if (show && lines) show.setLines(lines); }, [show, lines]);
  useEffect(() => {
    if (!show || !replay) return;
    if (startedAt === null) return show.load(replay.race as RaceView);
    // A fresh id makes the show start from the beginning every time.
    show.load({ ...(replay.race as RaceView), id: `${replay.race.id}:${startedAt}` });
    const timers = replay.recordings.flatMap((r) => {
      if (!r.url) return [];
      const url = r.url;
      sound.warm(url);
      const wait = r.offsetMs - (performance.now() - startedAt);
      return [window.setTimeout(() => void sound.playTake(url, Math.max(0, -wait / 1000)), Math.max(0, wait))];
    });
    return () => { timers.forEach(clearTimeout); sound.stopTakes(); sound.hush(); };
  }, [show, replay, startedAt]);

  const play = () => {
    void sound.ready().then(() => setStartedAt(performance.now() + LEAD_IN_MS));
  };

  return (
    <main className="relative h-full overflow-hidden bg-sun select-none">
      <canvas ref={canvas} className="absolute inset-0 size-full" aria-hidden />
      <header className="absolute inset-x-0 top-0 z-30 flex items-start justify-between p-4"><Logo /><SoundButton /></header>
      <CaptionBand caption={snapshot.caption} talking={false} />
      <Countdown count={snapshot.count} />
      {startedAt === null && (
        <div className="absolute inset-0 z-20 flex flex-col items-center justify-between gap-6 px-4 pt-24 pb-10 text-center">
          {replay === undefined ? <p className="sticker rounded-2xl bg-ink px-6 py-3 font-display text-xl" role="status">Rewinding the tape…</p> : replay === null ? (
            <>
              <h1 className="sticker rounded-2xl bg-ink px-6 py-3 font-display text-2xl">That race isn't here.</h1>
              <Link to="/" className="press sticker rounded-full bg-tomato px-8 py-4 font-display text-xl text-milk">Call your own race</Link>
            </>
          ) : (
            <>
              <h1 className="sticker max-w-[900px] rotate-[-1.2deg] rounded-2xl bg-ink px-6 py-4 font-display text-[clamp(20px,3.1vw,42px)] leading-[1.12] text-balance">
                <span className="text-sun">{casters(replay.race.calls.map((c) => c.casterName))}</span> called this race. Everything they said happened.
              </h1>
              <div className="flex flex-col items-center gap-4">
                <Button tone="tomato" className="sticker px-10 py-5 font-display text-2xl" onClick={play}>Watch it happen</Button>
                <p className="font-bold text-milk">{replay.race.calls.length} {replay.race.calls.length === 1 ? "call" : "calls"}{replay.recordings.length > 0 ? ", with the caster's own voice. Sound on." : ""}</p>
              </div>
            </>
          )}
        </div>
      )}
      {snapshot.phase !== "podium" && startedAt !== null && (
        <div className="absolute inset-x-0 bottom-6 z-10 flex justify-center">
          <Link to="/" className="press sticker rounded-full bg-tomato px-7 py-4 font-display text-xl text-milk">Call your own race</Link>
        </div>
      )}
      <Result snapshot={snapshot} recap={replay?.race.recapText ?? null} caller={replay ? podiumCaller(show, replay.race.calls as RaceView["calls"], snapshot.finishers) : null}>
        <Link to="/" className="press sticker-sm rounded-full bg-tomato px-6 py-3 text-lg font-bold text-milk">Call your own race</Link>
        <Button className="py-3" onClick={play}>Watch again</Button>
      </Result>
    </main>
  );
}

function casters(names: string[]): string {
  const all = [...new Set(names)];
  if (all.length === 0) return "Nobody";
  return all.length > 2 ? `${all[0]} and ${all.length - 1} others` : all.join(" and ");
}

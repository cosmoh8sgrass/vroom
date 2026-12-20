import { useQuery } from "convex/react";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { api } from "../../convex/_generated/api";
import { sound } from "../audio/sound";
import { shareReplay } from "../lib/share";
import { Show, type RaceView, type Snapshot } from "../race/show";
import { Button, Link, Logo, ShareIcon, SoundButton } from "./bits";
import { podiumCaller, shareLine, teasers } from "./moments";
import { CaptionBand, Countdown, Result } from "./Overlay";

const EMPTY: Snapshot = { phase: "waiting", count: null, caption: null, finishers: [], podiumFor: 0 };
const never = () => () => undefined;
const empty = () => EMPTY;
const LEAD_IN_MS = 3000;
/** Until somebody presses play, everyone waits at the start line. */
const BEFORE_MS = -10_000;
/**
 * On an upright phone the runners stand down to two thirds of the way, so the grass under them, and with it
 * the room for quotes, shrinks with the height. With the browser's bars showing, one is often all that fits.
 */
const ROOM_FOR = ["", "tall:[@media(max-height:700px)]:hidden", "low:hidden"];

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

  const who = replay ? casters(replay.race.calls.map((c) => c.casterName)) : null;
  // A tab named after the winner would spoil the race for whoever it was sent to.
  useEffect(() => {
    if (!who) return;
    const was = document.title;
    document.title = `${who} called a race · Vroom`;
    return () => { document.title = was; };
  }, [who]);
  const quotes = replay ? teasers(replay.race.calls) : [];
  const caller = replay ? podiumCaller(show, replay.race.calls as RaceView["calls"], snapshot.finishers) : null;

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
                <span className="text-sun">{who}</span> called this race. Everything they said happened.
              </h1>
              <div className="flex max-w-full flex-col items-center gap-4">
                {/* Down here, clear of the runners at the start line, who take up the left third of a wide screen and more higher up. A long call is cut short before it reaches them. A landscape phone has no room for any. */}
                {quotes.length > 0 && (
                  <ul className="flex max-w-[min(460px,40vw)] flex-wrap justify-center gap-2 short:hidden tall:max-w-[min(100%,460px)]" aria-label="Some of what they said">
                    {quotes.map((quote, i) => (
                      <li key={quote} className={`max-w-[min(100%,30vw)] truncate rounded-full border-[2.5px] border-ink bg-milk px-3.5 py-1 text-[15px] font-bold text-ink sm:text-base tall:max-w-full ${ROOM_FOR[i]}`}>“{quote}”</li>
                    ))}
                  </ul>
                )}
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
      <Result snapshot={snapshot} recap={replay?.race.recapText ?? null} caller={caller}>
        <Link to="/" className="press sticker-sm rounded-full bg-tomato px-6 py-3 text-lg font-bold text-milk">Call your own race</Link>
        <Button className="py-3" onClick={play}>Watch again</Button>
        <SendRace raceId={raceId} text={shareLine(snapshot.finishers[0] ?? 0, caller)} />
      </Result>
    </main>
  );
}

/** Whoever was sent a replay can send it on. */
function SendRace({ raceId, text }: { raceId: string; text: string }) {
  const [copied, setCopied] = useState(false);
  const send = () => void shareReplay(`${location.origin}/replay/${raceId}`, text).then(setCopied);
  return <Button className="py-3" onClick={send}><ShareIcon />{copied ? "Copied!" : "Send this race"}</Button>;
}

function casters(names: string[]): string {
  const all = [...new Set(names)];
  if (all.length === 0) return "Nobody";
  return all.length > 2 ? `${all[0]} and ${all.length - 1} others` : all.join(" and ");
}

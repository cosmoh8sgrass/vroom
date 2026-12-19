import { useEffect, useState, type ReactNode } from "react";
import { RACERS } from "../../shared/cast";
import { describe } from "../../shared/effects";
import { casterName } from "../../shared/names";
import { sound } from "../audio/sound";
import { casterId } from "../lib/caster";
import type { Caption, Snapshot } from "../race/show";
import type { PictureView } from "../race/stickers";
import { Called } from "./bits";
import { clip, firstEver, type Verdict } from "./moments";

const NOTHING: ReadonlySet<string> = new Set();
/** Everyone else sees your calls under this name, so it is how you find yourself in a replay or the museum. */
const ME = casterName(casterId);

/** The words, as big as they were said, and what the race did about them. */
export function CaptionBand({ caption, talking, pictures = [] }: { caption: Caption | null; talking: boolean; pictures?: readonly PictureView[] }) {
  const words = caption ? clip(caption.text[0].toUpperCase() + caption.text.slice(1)) : "";
  const size = words.length > 62 ? "text-[clamp(15px,1.75vw,25px)]" : words.length > 34 ? "text-[clamp(17px,2.2vw,32px)]" : "text-[clamp(22px,3.5vw,48px)]";
  // A picture that turns up while its call is on screen is news. One that was already there isn't.
  const key = caption?.key ?? null;
  const [seen, setSeen] = useState<{ key: string | null; words: ReadonlySet<string> }>({ key: null, words: NOTHING });
  const drawing = caption?.events.flatMap(({ thing }) => (pictures.some((p) => p.word === thing && p.status === "drawing") ? [thing!] : [])) ?? [];
  const known = seen.key === key ? seen.words : NOTHING;
  if (seen.key !== key || drawing.some((w) => !known.has(w))) setSeen({ key, words: new Set([...known, ...drawing]) });
  const fresh = firstEver(caption, pictures, known);
  return (
    <div className="pointer-events-none absolute inset-x-3 top-[112px] z-10 flex flex-col items-center gap-3 text-center sm:top-[72px] short:top-[52px]!" aria-live="polite">
      {/* Your own call stays up while you carry on talking: its time from mouth to track is the proof the app is quick. */}
      {talking && !caption?.mine ? (
        <div className="sticker flex h-14 items-center gap-1.5 rounded-2xl bg-tomato px-6" style={{ animation: "pop-in 160ms var(--ease-pop)" }}>
          <span className="sr-only">Listening</span>
          {[0, 1, 2, 3, 4, 5, 6].map((i) => (
            <span key={i} className="h-7 w-1.5 rounded-full bg-milk" style={{ animation: `talk ${380 + ((i * 67) % 210)}ms ease-in-out ${i * 55}ms infinite` }} />
          ))}
        </div>
      ) : caption ? (
        <div key={caption.key} className="flex max-w-[min(92vw,1080px)] flex-col items-center gap-2.5">
          <p
            className={`sticker rounded-2xl bg-ink px-5 py-2.5 font-display leading-[1.12] text-balance wrap-anywhere text-milk sm:px-7 sm:py-3.5 short:px-4! short:py-1.5! short:text-[19px]! ${size}`}
            style={{ animation: "caption-in 420ms both" }}
          >
            <Called text={words} />
          </p>
          <p className="flex flex-wrap items-center justify-center gap-1.5 text-[13px] font-bold sm:text-sm short:hidden" style={{ animation: "pop-in 260ms 140ms both" }}>
            <Chip tone={caption.by ? "bg-sun text-ink" : "bg-milk text-ink"}>{caption.by === null ? "House commentator" : caption.mine ? `Your call · ${ME}` : caption.by}</Chip>
            {fresh && (
              <span key={fresh.url ?? "drawing"} className="inline-flex" style={{ animation: "pop-in 260ms both" }}>
                {fresh.url ? (
                  <span className="inline-flex items-center gap-2 rounded-2xl border-[2.5px] border-ink bg-milk py-1 pr-3 pl-1 text-ink">
                    <img src={fresh.url} alt={fresh.word} className="size-12 rounded-xl bg-white object-contain sm:size-14" />Now in the museum
                  </span>
                ) : (
                  <Chip tone="bg-tomato text-milk">First ever {fresh.word}. Drawing it now…</Chip>
                )}
              </span>
            )}
            {caption.by !== null && caption.events.slice(0, 3).map(describe).filter((d) => plain(d) !== plain(words)).map((d) => <Chip key={d} tone="bg-mint text-ink">{d}</Chip>)}
            {caption.improvised && <Chip tone="bg-grape text-milk">the race improvised</Chip>}
            {caption.heardMs !== null && caption.heardMs < 5000 && <Chip tone="bg-sky text-ink">{(caption.heardMs / 1000).toFixed(1)}s from mouth to track</Chip>}
          </p>
        </div>
      ) : null}
    </div>
  );
}

const plain = (text: string) => text.toLowerCase().replace(/[^a-z0-9 ]/g, "");

const Chip = ({ tone, children }: { tone: string; children: ReactNode }) => (
  <span className={`rounded-full border-[2.5px] border-ink px-2.5 py-0.5 ${tone}`}>{children}</span>
);

export function Countdown({ count }: { count: number | null }) {
  if (count === null) return null;
  return (
    <div className="pointer-events-none absolute inset-0 z-20 grid place-items-center pb-[12vh]" role="status">
      <span
        key={count}
        className="font-display text-[clamp(110px,24vw,300px)] leading-none text-sun"
        style={{ animation: "count-in 960ms both", WebkitTextStroke: "clamp(12px,2vw,26px) #1b1431", paintOrder: "stroke fill" }}
      >
        {count === 0 ? "GO!" : count}
      </span>
    </div>
  );
}

/**
 * Who won, in words. The racers themselves stand on the canvas, so the words keep to where the
 * podium isn't: beside it on a wide screen, under it on a tall one. Both follow Stage.drawPodium.
 */
export function Result({ snapshot, recap, caller, children }: { snapshot: Snapshot; recap: string | null; caller: Verdict | null; children: ReactNode }) {
  if (snapshot.phase !== "podium") return null;
  const winner = RACERS[snapshot.finishers[0] ?? 0];
  const missed = caller?.missed ?? null;
  return (
    <>
      {caller?.stamp && <Stamp caller={caller.stamp} />}
      <section
        className="absolute top-20 right-3 bottom-3 left-[calc(31%+min(44.8vw,38.7dvh)+24px)] z-30 flex max-w-[560px] flex-col overflow-y-auto short:top-14 tall:inset-x-2 tall:top-[calc(58.5%+min(2.6vw,1.45%)+6px)] tall:bottom-1 tall:max-w-none"
        style={{ animation: "pop-in 400ms 900ms both" }}
      >
        {/* On a low screen it all has to fit without scrolling, as nothing shows that it would scroll. The recap is
            read out in full, so two lines of it are enough there, and the headline keeps to one line. */}
        <div className="my-auto flex flex-col gap-4 p-2.5 md:gap-6 short:gap-3! tall:items-center tall:gap-3! tall:text-center low:gap-2! low:py-1">
          {/* Only the result is read out. The button below it counts down every second. */}
          <div className="flex flex-col gap-4 md:gap-6 short:gap-2! tall:items-center tall:gap-2! low:gap-1.5!" aria-live="polite">
            <h2 className="font-display text-[clamp(34px,5.4vw,78px)] leading-[0.95] text-balance text-sun uppercase short:text-[clamp(28px,4.4vw,40px)] tall:text-[clamp(28px,8vw,58px)] tall:low:text-[clamp(20px,6vw,58px)]">
              {winner.name}<br className="tall:hidden" /> <span className="text-milk">wins it!</span>
            </h2>
            {missed && <Missed {...missed} />}
            {recap && (
              <p className={`max-w-[44ch] text-[clamp(15px,1.5vw,21px)] leading-snug text-cream short:text-sm tall:text-[clamp(14px,2.2vw,19px)] low:text-[13px] ${missed ? "low:line-clamp-2" : "low:line-clamp-3"}`}>{recap}</p>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-3 md:gap-4 short:gap-2.5! tall:justify-center low:gap-2.5!">{children}</div>
        </div>
      </section>
    </>
  );
}

const PLACES = ["1st", "2nd", "3rd", "4th", "5th", "6th"];

/** The runner you backed, and how that went. */
function Missed({ racer, place }: NonNullable<Verdict["missed"]>) {
  const { name } = RACERS[racer];
  return (
    <p className="max-w-[44ch] text-[clamp(16px,1.7vw,23px)] leading-snug font-bold text-milk short:text-[15px] tall:text-[clamp(15px,2.4vw,20px)] low:text-[14px]">
      You backed <span className="text-sun">{name}</span>. {name} came {place === RACERS.length - 1 ? "last" : PLACES[place]}.{place === 1 ? " So close!" : ""}
    </p>
  );
}

/** Slapped on the winner's step. Calling the winner is the one thing a commentator can get right, so it gets the biggest moment. */
function Stamp({ caller }: { caller: NonNullable<Verdict["stamp"]> }) {
  useEffect(() => {
    const landed = setTimeout(() => { sound.play("bonk"); sound.play("cheer", { volume: 0.8 }); }, 1950);
    return () => clearTimeout(landed);
  }, []);
  return (
    <div className="on-podium pointer-events-none absolute z-20 -translate-x-1/2 -translate-y-1/2" role="status">
      <p
        className="sticker flex flex-col items-center rounded-2xl bg-tomato px-[calc(13*var(--u))] py-[calc(5*var(--u))] text-center font-display leading-none whitespace-nowrap text-milk"
        style={{ animation: "stamp 450ms 1.7s var(--ease-pop) both" }}
      >
        <span className="text-[max(11px,calc(11*var(--u)))] text-sun">{caller.mine ? "You" : caller.name}</span>
        <span className="text-[max(22px,calc(28*var(--u)))]">CALLED IT!</span>
      </p>
    </div>
  );
}

import type { ReactNode } from "react";
import { RACERS } from "../../shared/cast";
import { describe } from "../../shared/effects";
import type { Caption, Snapshot } from "../race/show";
import { Called } from "./bits";

/** The words, as big as they were said, and what the race did about them. */
export function CaptionBand({ caption, talking }: { caption: Caption | null; talking: boolean }) {
  const words = caption ? caption.text[0].toUpperCase() + caption.text.slice(1) : "";
  const size = words.length > 62 ? "text-[clamp(15px,1.75vw,25px)]" : words.length > 34 ? "text-[clamp(17px,2.2vw,32px)]" : "text-[clamp(22px,3.5vw,48px)]";
  return (
    <div className="pointer-events-none absolute inset-x-3 top-[112px] z-10 flex flex-col items-center gap-3 text-center sm:top-[72px] short:top-[52px]!" aria-live="polite">
      {talking ? (
        <div className="sticker flex h-14 items-center gap-1.5 rounded-2xl bg-tomato px-6" style={{ animation: "pop-in 160ms var(--ease-pop)" }}>
          <span className="sr-only">Listening</span>
          {[0, 1, 2, 3, 4, 5, 6].map((i) => (
            <span key={i} className="h-7 w-1.5 rounded-full bg-milk" style={{ animation: `talk ${380 + ((i * 67) % 210)}ms ease-in-out ${i * 55}ms infinite` }} />
          ))}
        </div>
      ) : caption ? (
        <div key={caption.key} className="flex max-w-[min(92vw,1080px)] flex-col items-center gap-2.5">
          <p
            className={`sticker rounded-2xl bg-ink px-5 py-2.5 font-display leading-[1.12] text-balance text-milk sm:px-7 sm:py-3.5 short:px-4! short:py-1.5! short:text-[19px]! ${size}`}
            style={{ animation: "caption-in 420ms both" }}
          >
            <Called text={words} />
          </p>
          <p className="flex flex-wrap items-center justify-center gap-1.5 text-[13px] font-bold sm:text-sm short:hidden" style={{ animation: "pop-in 260ms 140ms both" }}>
            <Chip tone={caption.by ? "bg-sun text-ink" : "bg-milk text-ink"}>{caption.by === null ? "House caster" : caption.mine ? "You called it" : caption.by}</Chip>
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

/** Who won, in words. The racers themselves stand on the canvas. */
export function Result({ snapshot, recap, children }: { snapshot: Snapshot; recap: string | null; children: ReactNode }) {
  if (snapshot.phase !== "podium") return null;
  const winner = RACERS[snapshot.finishers[0] ?? 0];
  return (
    <section
      className="absolute z-30 flex flex-col gap-4 max-md:inset-x-4 max-md:bottom-6 max-md:items-center max-md:text-center md:top-1/2 md:left-[58%] md:w-[min(38vw,520px)] md:-translate-y-1/2 md:gap-6 short:gap-3!"
      style={{ animation: "pop-in 400ms 900ms both" }}
    >
      {/* Only the result is read out. The button below it counts down every second. */}
      <div className="flex flex-col gap-4 md:gap-6 short:gap-3! max-md:items-center" aria-live="polite">
        <h2 className="font-display text-[clamp(34px,5.4vw,78px)] leading-[0.95] text-sun uppercase">
          {winner.name}<br /><span className="text-milk">wins it!</span>
        </h2>
        {recap && <p className="max-w-[44ch] text-[clamp(15px,1.5vw,21px)] leading-snug text-cream">{recap}</p>}
      </div>
      <div className="flex flex-wrap items-center gap-4 max-md:justify-center">{children}</div>
    </section>
  );
}

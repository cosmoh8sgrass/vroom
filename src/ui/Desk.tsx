import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { RACERS } from "../../shared/cast";
import type { Mic, MicState } from "../voice/mic";
import { Button, MicIcon, SendIcon } from "./bits";
import { MAX_TYPED, prediction } from "./moments";

/** Lines that show off something different each time. */
const IDEAS = [
  "Moose slips on a banana", "Grandma steals a tractor", "A shark chases Kevin", "Toast explodes", "Pigeon is abducted by aliens", "A piano falls on Crab",
  "Kevin gets a phone call", "The floor is lava", "Crab swaps places with Grandma", "Pigeon turns into a pineapple", "Moose falls in love with a traffic cone",
  "Toast becomes enormous", "Grandma kicks Kevin", "Everybody dance", "Kevin falls down a hole", "It starts to snow", "Crab rides a rocket", "Moose falls asleep",
  "Toast throws a pie at Pigeon", "Pigeon eats a pizza", "Grandma is on fire", "Gravity turns off", "Kevin is swallowed by a whale", "Crab puts on a top hat",
];

const SAYS: Record<MicState, [title: string, more: string]> = {
  off: ["Whatever you say, happens.", "You're the commentator. Take the mic and call the race."],
  asking: ["Say yes to the microphone", "AssemblyAI turns your speech into text. Your voice isn't kept unless you share it."],
  live: ["You're live. Just talk.", "Name a runner and say what happens to them."],
  blocked: ["The mic is blocked", "Allow it from the icon in your address bar, or type your call here."],
  missing: ["No microphone found", "Type your call instead. It works just the same."],
  busy: ["A lot of people are shouting", "Type your call for now, or try the mic again in a minute."],
  spent: ["The mic is done for today", "It can only listen for so long each day. Type your call instead. It works just the same."],
  unavailable: ["The mic is taking a break", "Type your call instead. It works just the same."],
};

interface Props {
  mic: Mic | null;
  micState: MicState;
  talking: boolean;
  hint: string | null;
  /** What is being typed. It lives outside, because this desk goes away between races. */
  text: string;
  setText: (text: string) => void;
  onMic: () => void;
  /** False if nothing came of it, so the words can stay for another go. */
  onSend: (text: string, source: "typed" | "tap") => boolean;
  /** Nobody in this browser has called anything yet. */
  firstTime: boolean;
  /** Far enough into the race that backing a runner has a fair chance of coming true. */
  betTime: boolean;
  /** Nobody else is watching this track. */
  alone: boolean;
}

/** Typing stops dead at the limit, so say how close it is. */
const COUNT_FROM = 160;

/** Somebody was in the middle of typing when the last race ended. */
let midSentence = false;

export function Desk({ mic, micState, talking, hint, text, setText, onMic, onSend, firstTime, betTime, alone }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const form = useRef<HTMLFormElement>(null);
  /** The words of a call that was turned down, until they are edited. */
  const turnedDown = useRef<string | null>(null);
  // The reason shows in small words above. A shake says where to look.
  const refused = () => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    form.current?.animate([0, -9, 8, -5, 3, 0].map((x) => ({ transform: `translateX(${x}px)` })), { duration: 340, easing: "ease-out" });
  };
  useLayoutEffect(() => {
    const box = input.current;
    if (midSentence) box?.focus();
    return () => { midSentence = document.activeElement === box; };
  }, []);
  const [start, setStart] = useState(() => Math.floor(Math.random() * IDEAS.length));
  const live = micState === "live";
  const [title, said] = SAYS[micState];
  // Every visit opens a track of its own, so without this nobody would find out a call happens on every screen watching.
  const more = firstTime && micState === "off" ? `${said} ${alone ? "Anyone you invite sees it too." : "Everyone watching sees it too."}` : said;
  // Held sideways there is only room for words that matter right now.
  // A first visit gets the explanation too, or a phone held sideways shows only a button and a box.
  const urgent = hint !== null || (micState !== "off" && !live) || firstTime;
  const picks = [0, 1, 2, 3].map((i) => IDEAS[(start + i) % IDEAS.length]);
  // Backed early, a runner hardly ever holds on, and a lost bet teaches nothing about CALLED IT. Late, it often comes true.
  const bet = betTime ? prediction(start % RACERS.length) : null;
  const ideas = bet ? [bet, ...picks.slice(0, 3)] : picks;
  const label = bet ? "Call the winner:" : firstTime ? "Try one:" : null;
  const example = bet ?? picks[0];

  return (
    <div className="absolute inset-x-0 bottom-0 z-10 mx-auto flex max-w-[940px] items-center gap-7 px-4 pb-4 max-md:flex-col max-md:gap-3.5 max-md:pb-4 short:flex-row! short:gap-4! short:pb-3!">
      <MicButton mic={mic} state={micState} onClick={onMic} />
      <div className="flex min-w-0 flex-1 flex-col gap-3 max-md:w-full">
        {/* The ground under it can be anything from grass to fresh snow, so the words bring their own background. */}
        <div data-floats className={`w-fit rounded-xl bg-ink/80 px-3.5 py-2 text-milk max-md:self-center max-md:text-center ${urgent ? "short:absolute short:bottom-full short:left-4 short:bg-ink short:px-3 short:py-1.5" : "short:hidden"}`}>
          <p className="short:hidden font-display text-[clamp(19px,2.1vw,27px)] leading-tight">{live && talking ? "Go on…" : title}</p>
          <p className={`text-[15px] leading-snug text-balance ${hint ? "font-bold text-sun" : "text-milk/95"}`} role="status">{hint ?? (live ? <>{bet ? "Call the winner:" : "Try"} “{example}”.</> : more)}</p>
        </div>
        <form
          ref={form}
          className="sticker-sm flex items-center gap-1 rounded-full bg-milk p-1.5 pl-5 text-ink"
          onSubmit={(e) => {
            e.preventDefault();
            if (!text.trim()) return;
            if (onSend(text.trim(), "typed")) {
              setText("");
              // A phone's keyboard pushes the caption off the top, so the proof the call landed would go unseen.
              // A laptop keeps the box, to type the next one straight away.
              if (matchMedia("(pointer: coarse)").matches) input.current?.blur();
            } else {
              refused();
              // Kept to fix or send again, but the next thing typed replaces it instead of gluing on.
              turnedDown.current = text;
              input.current?.select();
            }
          }}
        >
          <input
            ref={input}
            value={text}
            onChange={(e) => { turnedDown.current = null; setText(e.target.value); }}
            // Clicking or tapping back into the box would drop the selection and glue new words onto the old ones.
            onPointerUp={(e) => { if (turnedDown.current !== null && turnedDown.current === text) { e.preventDefault(); input.current?.select(); } }}
            maxLength={MAX_TYPED}
            aria-label="Type what happens in the race"
            placeholder={`…or type it: ${example}`}
            enterKeyHint="send"
            autoComplete="off"
            className="min-w-0 flex-1 bg-transparent text-[17px] font-semibold outline-none placeholder:text-ink/55"
          />
          {text.length > COUNT_FROM && (
            <span className={`shrink-0 px-1 text-[13px] font-bold tabular-nums ${text.length >= MAX_TYPED ? "text-tomato" : "text-ink/55"}`} aria-live="polite">{MAX_TYPED - text.length} left</span>
          )}
          <button type="submit" aria-label="Make it happen" className="press grid size-10 shrink-0 place-items-center rounded-full bg-tomato text-milk hover:bg-[#ff6142]"><SendIcon /></button>
        </form>
        <div className="scrollbar-none short:hidden [mask-image:linear-gradient(90deg,#000_93%,transparent)] -mx-4 flex gap-2 overflow-x-auto px-4 pt-1 pb-1.5 md:mx-0 md:px-0" aria-label="Ideas. Press one and it happens.">
          {label && <span className="shrink-0 self-center rounded-full bg-ink px-2.5 py-1 text-[14px] font-bold text-sun">{label}</span>}
          {ideas.map((idea, i) => (
            <button
              key={idea}
              type="button"
              onClick={() => {
                const taken = onSend(idea, "tap");
                if (!taken) refused();
                if (idea !== bet) setStart((s) => s + 1 + picks.indexOf(idea));
              }}
              className={`press shrink-0 rounded-full border-[2.5px] border-ink px-3 py-1 text-[14px] font-bold text-ink ${label && i === 0 ? "bg-sun hover:bg-[#ffd34f]" : "bg-cream hover:bg-white"}`}
              // Highlighted for everyone, but only a newcomer's keeps asking to be pressed.
              style={label && i === 0 && firstTime ? { animation: "nudge 1.5s ease-in-out infinite" } : undefined}
            >
              {idea}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

function MicButton({ mic, state, onClick }: { mic: Mic | null; state: MicState; onClick: () => void }) {
  const ring = useRef<HTMLSpanElement>(null);
  const live = state === "live";
  // The ring follows your voice 60 times a second, so it skips React.
  useEffect(() => {
    if (!live || !mic) return;
    let id = 0;
    const draw = () => {
      if (ring.current) ring.current.style.transform = `scale(${1 + mic.level * 0.55})`;
      id = requestAnimationFrame(draw);
    };
    draw();
    return () => cancelAnimationFrame(id);
  }, [live, mic]);
  return (
    <div className="relative grid shrink-0 place-items-center">
      <span ref={ring} className={`absolute inset-0 rounded-full bg-sun ${live ? "opacity-90" : "opacity-0"}`} aria-hidden />
      <Button
        tone={live ? "milk" : "tomato"}
        onClick={onClick}
        aria-pressed={live}
        className={`sticker relative gap-3 font-display text-[20px] md:size-[140px] md:flex-col md:gap-1.5 md:px-2 md:text-[15px] max-md:px-7 max-md:py-3.5 short:h-auto! short:w-auto! short:flex-row! short:gap-2! short:px-5! short:py-3! short:text-[15px]! ${live ? "text-tomato!" : ""}`}
      >
        <MicIcon className="size-7 md:size-11 short:size-6!" />
        {live ? "On air" : state === "asking" ? "Asking…" : "Take the mic"}
      </Button>
    </div>
  );
}

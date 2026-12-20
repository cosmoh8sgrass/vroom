import { useConvex } from "convex/react";
import { useEffect, useState, useSyncExternalStore, type ComponentProps, type ReactNode } from "react";
import { RACERS } from "../../shared/cast";
import { sound } from "../audio/sound";
import { DOWN_GRACE_MS, trouble } from "../lib/connection";
import { go } from "../lib/route";

export function Link({ to, className = "", children }: { to: string; className?: string; children: ReactNode }) {
  return (
    <a
      href={to}
      className={className}
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
        e.preventDefault();
        go(to);
      }}
    >
      {children}
    </a>
  );
}

export function Logo({ className = "" }: { className?: string }) {
  return (
    <a
      href="/"
      aria-label="Vroom, start a new track"
      className={`press sticker-sm inline-block -rotate-3 rounded-xl bg-tomato px-2.5 py-1.5 font-display text-[17px] leading-[0.92] text-milk sm:px-3.5 sm:py-2 sm:text-[25px] short:px-2.5! short:py-1.5! short:text-[17px]! ${className}`}
    >
      VR<span className="text-sun">OO</span>M
    </a>
  );
}

const TONES = {
  tomato: "bg-tomato text-milk hover:bg-[#ff6142]",
  sun: "bg-sun text-ink hover:bg-[#ffd34f]",
  milk: "bg-milk text-ink hover:bg-white",
  ink: "bg-ink text-cream hover:bg-plum",
  mint: "bg-mint text-ink hover:bg-[#7cecc2]",
  sky: "bg-sky text-ink hover:bg-[#74d1ff]",
} as const;

const BUTTON = "press sticker-sm inline-flex items-center justify-center gap-2 rounded-full px-4 py-2 font-bold whitespace-nowrap";

export function Button({ tone = "milk", className = "", ...props }: ComponentProps<"button"> & { tone?: keyof typeof TONES }) {
  return <button type="button" {...props} className={`${BUTTON} disabled:opacity-60 ${TONES[tone]} ${className}`} />;
}

/** Looks like a button, and opens in a new tab so the race here keeps going. */
export function NewTab({ tone = "milk", className = "", ...props }: ComponentProps<"a"> & { tone?: keyof typeof TONES }) {
  return <a target="_blank" rel="noopener" {...props} className={`${BUTTON} ${TONES[tone]} ${className}`} />;
}

const svg = {
  viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2.6, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true,
} as const;

export const MicIcon = ({ className = "size-6" }: { className?: string }) => (
  <svg {...svg} className={className}>
    <rect x="8.5" y="2.5" width="7" height="12" rx="3.5" fill="currentColor" />
    <path d="M5 11.5a7 7 0 0 0 14 0M12 18.5v3M8.5 21.5h7" />
  </svg>
);
const SoundIcon = ({ on }: { on: boolean }) => (
  <svg {...svg} className="size-5">
    <path d="M4 9.5v5h3.5L12.5 19V5L7.500 9.500Z" fill="currentColor" />
    <path d={on ? "M16 9a4.5 4.5 0 0 1 0 6M18.8 6.2a8.5 8.5 0 0 1 0 11.6" : "m16.5 9.5 5 5m0-5-5 5"} />
  </svg>
);
export const ReplayIcon = () => (
  <svg {...svg} className="size-5">
    <path d="M3 12a9 9 0 1 0 2.6-6.4L3 8.200M3 3v5.200h5.200" />
    <path d="M10 8.500v7l5.500-3.500Z" fill="currentColor" strokeWidth={1.6} />
  </svg>
);
export const SendIcon = () => (
  <svg {...svg} className="size-5"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
);
export const ShareIcon = () => (
  <svg {...svg} className="size-5"><path d="M12 14.5V3.5M7.5 8 12 3.5 16.5 8M5 12.5v8h14v-8" /></svg>
);
export const EyeIcon = () => (
  <svg {...svg} className="size-5">
    <path d="M2.5 12S6 5.500 12 5.500 21.500 12 21.500 12 18 18.500 12 18.500 2.500 12 2.500 12Z" />
    <circle cx="12" cy="12" r="2.600" fill="currentColor" />
  </svg>
);
export const FriendIcon = () => (
  <svg {...svg} className="size-5">
    <circle cx="9.500" cy="8" r="4" fill="currentColor" />
    <path d="M2.500 20.500c.6-4 3.400-6 7-6s6.400 2 7 6M19 7v6M16 10h6" />
  </svg>
);

export function SoundButton() {
  useSyncExternalStore(sound.subscribe, sound.snapshot);
  const waiting = sound.on && !sound.unlocked;
  return (
    <Button
      tone={waiting ? "sun" : "milk"}
      aria-label={sound.on ? "Turn sound off" : "Turn sound on"}
      className="px-3"
      // The first touch anywhere switches sound on. It must not also count as switching it off.
      onPointerDown={(e) => { e.currentTarget.dataset.woke = String(waiting); }}
      onClick={(e) => {
        if (e.currentTarget.dataset.woke === "true") e.currentTarget.dataset.woke = "false";
        else sound.toggle();
      }}
    >
      <SoundIcon on={sound.on} />
      {/* A track's header has to stay clear of the progress strip, so there the words give way to the watchers and the replay.
          A phone stacks them in two small lines, no taller than the icon: whoever watches without touching would never hear the commentator. */}
      {waiting && (
        <span className="text-left max-sm:text-[12px] max-sm:leading-none short:text-[12px] short:leading-none max-[359px]:hidden group-has-[[data-watching]]/head:hidden group-has-[[data-replay]]/head:hidden">
          Tap for<br className="hidden max-sm:inline short:inline" /> sound
        </span>
      )}
    </Button>
  );
}

/** Calls wait in a queue while the connection is down, so without this everything would look fine. */
export function Offline() {
  const convex = useConvex();
  const [banner, setBanner] = useState<string | null>(null);
  useEffect(() => {
    let troubleSince: number | null = null;
    let lost = false;
    const check = () => {
      const state = convex.connectionState();
      const now = Date.now();
      const why = trouble({
        onLine: navigator.onLine,
        connected: state.isWebSocketConnected,
        inflightMutations: state.inflightMutations,
        inflightActions: state.inflightActions,
        oldestRequest: state.timeOfOldestInflightRequest?.getTime() ?? null,
      }, now);
      if (why === null) {
        troubleSince = null;
        lost = false;
      } else {
        troubleSince ??= now;
        // Once up, it stays up until the line is fine again, rather than flickering as the reason changes.
        lost ||= why === "stuck" || now - troubleSince >= DOWN_GRACE_MS;
      }
      setBanner(!lost ? null : state.hasEverConnected ? "Lost the track. Getting back on…" : "Can't reach the track yet. Still trying…");
    };
    check();
    const unsubscribe = convex.subscribeToConnectionState(check);
    // A request that goes unanswered only gets older, and the client says nothing about that.
    const ticker = setInterval(check, 1000);
    addEventListener("online", check);
    addEventListener("offline", check);
    return () => {
      unsubscribe();
      clearInterval(ticker);
      removeEventListener("online", check);
      removeEventListener("offline", check);
    };
  }, [convex]);
  if (!banner) return null;
  return (
    <p className="sticker-sm fixed inset-x-0 top-[70px] z-50 mx-auto w-fit rounded-full bg-tomato px-5 py-2 font-bold whitespace-nowrap text-milk sm:top-4 short:top-2.5" role="status">
      {banner}
    </p>
  );
}

const NAMES = new RegExp(`\\b(${RACERS.flatMap((r) => r.aliases).sort((a, b) => b.length - a.length).join("|")})\\b`, "gi");

/** Commentary with every racer's name picked out. */
export function Called({ text }: { text: string }) {
  return text.split(NAMES).map((part, i) => (i % 2 ? <span key={i} className="text-sun">{part}</span> : part));
}

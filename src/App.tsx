import { useMutation } from "convex/react";
import { useEffect, useRef, useState } from "react";
import { api } from "../convex/_generated/api";
import { casterId } from "./lib/caster";
import { useServerClock } from "./lib/clock";
import { go, usePath } from "./lib/route";
import { Button, Logo, Offline } from "./ui/bits";
import { Museum } from "./ui/Museum";
import { Replay } from "./ui/Replay";
import { Track } from "./ui/Track";

export default function App() {
  useServerClock();
  return <><Page /><Offline /></>;
}

function Page() {
  const path = usePath();
  const [, page, id] = path.split("/");
  if (page === "r" && id) return <Track key={id} code={id.toUpperCase()} />;
  if (page === "replay" && id) return <Replay key={id} raceId={id} />;
  if (page === "museum") return <Museum />;
  return <NewTrack />;
}

/** Everybody who opens the front page gets a race of their own straight away. */
function NewTrack() {
  const create = useMutation(api.rooms.create);
  const [trouble, setTrouble] = useState<string | null>(null);
  const asked = useRef(false);
  const open = () => {
    setTrouble(null);
    create({ casterId })
      .then((r) => (r.status === "ok" ? go(`/r/${r.code}`, true) : setTrouble("That's a lot of new races. Give it a few seconds.")))
      .catch(() => setTrouble("Couldn't reach the track."));
  };
  useEffect(() => {
    if (asked.current) return;
    asked.current = true;
    open();
  });
  return (
    <main className="grid h-full place-items-center bg-sun text-ink">
      <div className="flex flex-col items-center gap-6 text-center">
        <Logo />
        <p className="font-display text-xl" role="status">{trouble ?? "Waking up the moose…"}</p>
        {trouble && <Button tone="tomato" onClick={open}>Try again</Button>}
      </div>
    </main>
  );
}

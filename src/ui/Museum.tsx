import { useConvex } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useCallback, useEffect, useState } from "react";
import { api } from "../../convex/_generated/api";
import { RACERS } from "../../shared/cast";
import { casterName } from "../../shared/names";
import { casterId } from "../lib/caster";
import { EMOJI } from "../race/emoji";
import { BODIES } from "../race/racers";
import { Pen } from "../race/rig";
import { Link, Logo } from "./bits";
import { backToTrack } from "./trail";

/** Names are worked out from the browser's id, so this is the name on everything this browser called. */
const ME = casterName(casterId);
const FACTS = [["races", "Races"], ["wins", "Wins"], ["falls", "Falls"], ["naps", "Naps"], ["abductions", "Abductions"], ["thingsEaten", "Things eaten"]] as const;

export function Museum() {
  const convex = useConvex();
  const [data, setData] = useState<FunctionReturnType<typeof api.things.museum>>();
  // Fetched once. Live, it would send the whole wall again for every call anyone makes anywhere.
  useEffect(() => { void convex.query(api.things.museum, { casterId }).then(setData); }, [convex]);
  const [back] = useState(backToTrack);
  return (
    <main className="min-h-full bg-plum pb-20">
      <header className="flex items-center justify-between gap-4 bg-sun p-4 pb-5">
        <Logo />
        <Link to={back ? `/r/${back}` : "/"} className="press sticker-sm rounded-full bg-tomato px-5 py-2.5 font-bold text-milk">{back ? "Back to the race" : "Call a race"}</Link>
      </header>
      <div className="mx-auto flex max-w-6xl flex-col gap-14 px-5 pt-10">
        <section className="flex flex-col gap-6">
          <h1 className="font-display text-[clamp(30px,5vw,56px)] leading-[1.02] text-balance">The museum of things people called</h1>
          <p className="max-w-[62ch] text-lg text-cream/90">Say something nobody has said before and it gets drawn on the spot, then stays here with your caster name on it. Yours is <span className="font-bold text-sun">{ME}</span>.</p>
          {data === undefined ? <p role="status">Opening the doors…</p> : data.things.length === 0 ? (
            <p className="font-display text-xl text-sun">Nothing yet. The first thing you call goes on this wall.</p>
          ) : (
            <ul className="grid grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-5">
              {data.things.map((t) => (
                <li key={t.word} className="flex flex-col gap-2">
                  <div className="sticker-sm relative grid aspect-square place-items-center overflow-hidden rounded-2xl bg-white">
                    {t.url ? <img src={t.url} alt={t.word} loading="lazy" className="size-full object-contain" /> : <StandIn word={t.word} />}
                  </div>
                  <p className="mt-1 font-display text-[17px] leading-tight text-milk capitalize">{t.word}</p>
                  <p className="-mt-1 text-sm leading-snug text-cream/80">First called by {t.firstCaster}{t.mine && <span className="font-bold text-sun"> (that's you!)</span>}{t.count > 1 ? `, ${t.count} times since` : ""}</p>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section className="flex flex-col gap-5">
          <h2 className="font-display text-[clamp(24px,3.4vw,38px)]">Career records</h2>
          <div className="scrollbar-none overflow-x-auto">
            <table className="w-full min-w-[640px] border-separate border-spacing-y-2.5 text-left">
              <thead><tr className="text-sm text-cream/80"><th className="pl-3 font-bold">Runner</th>{FACTS.map(([key, name]) => <th key={key} className="px-2 text-right font-bold last:pr-5">{name}</th>)}</tr></thead>
              <tbody>
                {RACERS.map((r) => {
                  const row = data?.careers.find((c) => c.racer === r.id);
                  return (
                    <tr key={r.key} className="[&>*]:bg-ink">
                      <th scope="row" className="rounded-l-2xl py-2 pl-3"><span className="flex items-center gap-3 font-display text-lg text-milk"><Face id={r.id} />{r.name}</span></th>
                      {FACTS.map(([key]) => <td key={key} className="px-2 text-right font-display text-lg tabular-nums last:rounded-r-2xl last:pr-5">{row?.[key] ?? 0}</td>)}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </main>
  );
}

/** Until it is drawn, a thing looks like it does on the track: an emoji, or a crate with its name on. */
function StandIn({ word }: { word: string }) {
  const emoji = EMOJI.get(word);
  return (
    <>
      {emoji ? (
        <span className="text-[clamp(56px,9vw,84px)] leading-none" role="img" aria-label={word}>{emoji}</span>
      ) : (
        <span className="grid size-3/5 place-items-center rounded-xl border-4 border-ink bg-[#d9a05b] p-1.5 text-center font-display text-[13px] leading-tight break-words text-ink uppercase" role="img" aria-label={word}>{word}</span>
      )}
      <span className="absolute inset-x-0 bottom-2 text-center text-xs font-bold text-ink/55">Not drawn yet</span>
    </>
  );
}

function Face({ id }: { id: number }) {
  const draw = useCallback((canvas: HTMLCanvasElement | null) => {
    const c = canvas?.getContext("2d");
    if (!c) return;
    const { x, y, zoom } = BODIES[id].face;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, 112, 112);
    c.translate(56, 56);
    c.scale(zoom * 1.75, zoom * 1.75);
    c.translate(-x, -y);
    BODIES[id].draw(new Pen(c), { t: 0.9, phase: 0, stride: 0, air: false, arms: "down", eyes: "open", mouth: "smile" });
  }, [id]);
  return <canvas ref={draw} width={112} height={112} className="size-14 rounded-full border-[3px] border-cream bg-sun" aria-hidden />;
}

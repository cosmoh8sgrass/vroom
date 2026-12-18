# Hackathon log

- **Project:** Called It
- **Event:** Build Break
- **What it does:** A silly cartoon race where whatever the commentator says into their microphone happens on every screen watching.
- **Live app:** not deployed
- **Repo:** none
- **Frontend:** Convex static hosting
- **Convex deployment:** not deployed
- **Components:** @convex-dev/static-hosting, @convex-dev/rate-limiter, @convex-dev/presence
- **Partner stack:** convex, treg, assemblyai
- **Convex features:** schema, tables, indexes, queries, mutations, actions, crons, scheduled functions, file storage, realtime queries
- **Auth:** none
- **AI models:** AssemblyAI universal-3-6-pro (speech to text), AssemblyAI text to speech with the aai-brayden voice, FLUX Schnell through Treg (pictures)
- **Started:** 2026-12-18T17:00:44Z
- **Last updated:** 2026-12-18T18:44:43Z

## Partner evidence

- **Convex:** tracks, calls, the referee that replays each race, live updates, limits, files and website hosting (`convex/schema.ts`, `convex/rooms.ts`, `convex/convex.config.ts`)
- **Treg:** draws a new thing with FLUX Schnell the first time anybody says it (`convex/things.ts`)
- **AssemblyAI:** turns the commentator's speech into text straight from the browser with a short-lived pass, and speaks the house commentator and the race recap (`src/voice/transcribe.ts`, `convex/voice.ts`)

## Log

### 2026-12-18 - d89d49d
Started from the official Convex React + Vite starter and fixed its `npm run dev`
command so it also runs on Windows (`package.json`). The start time comes from
file times, because the first commit came half an hour later.

### 2026-12-18 - e67d43c
Built the race as a simulation that gives the same result everywhere from a seed
and a list of timed calls, so positions are never stored or sent (`shared/sim.ts`).
Added a hand-written parser that turns commentary into events without a language
model (`shared/parser.ts`). The server takes calls, replays each race to decide
the winner, has new things drawn through Treg, gives out five minute AssemblyAI
passes and speaks recaps, with limits on everything that costs money. Convex
features: schema, indexes, queries, mutations, actions, crons, scheduled
functions, file storage (`convex/rooms.ts`, `convex/things.ts`, `convex/voice.ts`).

### 2026-12-18 - 08b4030
Put it on screen: six runners, every effect, the scenery and the sounds are drawn
and made in code (`src/race/`, `src/audio/`). The microphone finds pauses and sends
each phrase while you breathe, so calls land about half a second after you stop
talking (`src/voice/`). Added the podium, replays with your own voice in them, the
museum of things people called, and layouts for phones. Two browsers on one track
showed the same positions at the same moment.

### 2026-12-18 - 8ef3487
Reviewed the whole app and fixed what turned up: sound on phones, rooms with
background noise, the mic switching itself off when you leave the tab, links that
stopped working after a day, lost connections, and swear words spelled out with
spaces (`src/voice/segmenter.ts`, `src/ui/Track.tsx`, `convex/rooms.ts`,
`convex/text.ts`). Real Treg drawings are still waiting for a spending limit to be
raised, so new things show up as emoji for now.

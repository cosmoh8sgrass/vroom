# Hackathon log

- **Project:** Vroom
- **Event:** Build Break
- **What it does:** A silly cartoon race where whatever the commentator says into their microphone happens on every screen watching.
- **Live app:** https://playvroom.pages.dev
- **Repo:** https://github.com/cosmoh8sgrass/vroom
- **Frontend:** Other
- **Convex deployment:** https://perceptive-jay-149.convex.cloud
- **Components:** @convex-dev/rate-limiter, @convex-dev/presence
- **Partner stack:** convex, treg, assemblyai
- **Convex features:** schema, tables, indexes, queries, mutations, actions, crons, scheduled functions, file storage, realtime queries
- **Auth:** none
- **AI models:** AssemblyAI universal-3-6-pro (speech to text), AssemblyAI text to speech with the aai-brayden voice, FLUX Schnell through Treg (pictures)
- **Started:** 2026-12-18T17:00:44Z
- **Last updated:** 2026-12-20T15:13:03Z

## Partner evidence

- **Convex:** tracks, calls, the referee that replays each race, live updates, limits and files (`convex/schema.ts`, `convex/rooms.ts`, `convex/convex.config.ts`)
- **Treg:** draws a new thing with FLUX Schnell the first time anybody says it (`convex/things.ts`)
- **AssemblyAI:** turns the commentator's speech into text straight from the browser with a short-lived pass, and speaks the house commentator and the race recap (`src/voice/transcribe.ts`, `convex/voice.ts`)

## Log

### 2026-12-18 - 0954e74
Started from the official Convex React + Vite starter and fixed its `npm run dev`
command so it also runs on Windows (`package.json`). The start time comes from
file times, because the first commit came half an hour later.

### 2026-12-18 - c079838
Built the race as a simulation that gives the same result everywhere from a seed
and a list of timed calls, so positions are never stored or sent (`shared/sim.ts`).
Added a hand-written parser that turns commentary into events without a language
model (`shared/parser.ts`). The server takes calls, replays each race to decide
the winner, has new things drawn through Treg, gives out five minute AssemblyAI
passes and speaks recaps, with limits on everything that costs money. Convex
features: schema, indexes, queries, mutations, actions, crons, scheduled
functions, file storage (`convex/rooms.ts`, `convex/things.ts`, `convex/voice.ts`).

### 2026-12-18 - 6e6a3f4
Put it on screen: six runners, every effect, the scenery and the sounds are drawn
and made in code (`src/race/`, `src/audio/`). The microphone finds pauses and sends
each phrase while you breathe, so calls land about half a second after you stop
talking (`src/voice/`). Added the podium, replays with your own voice in them, the
museum of things people called, and layouts for phones. Two browsers on one track
showed the same positions at the same moment.

### 2026-12-18 - c7394d9
Reviewed the whole app and fixed what turned up: sound on phones, rooms with
background noise, the mic switching itself off when you leave the tab, links that
stopped working after a day, lost connections, and swear words spelled out with
spaces (`src/voice/segmenter.ts`, `src/ui/Track.tsx`, `convex/rooms.ts`,
`convex/text.ts`). Real Treg drawings are still waiting for a spending limit to be
raised, so new things show up as emoji for now.

### 2026-12-18 - 9cc1b77
A shared link now shows a picture of the race in chat apps. The build adds the
preview image only when it knows the public address (`vite.config.ts`).

### 2026-12-19 - 42fde49
Second full review, and fixes for what it found. Limits now apply per network
before any shared allowance is spent, and mic passes last two minutes
(`convex/limits.ts`, `convex/voice.ts`). Two open mics hearing the same words make
it happen once. The parser understands "everyone except", "won't" and many more
everyday lines (`shared/parser.ts`). Somebody who predicts the winner gets a
CALLED IT stamp on the podium, and Invite shows a QR code (`src/ui/moments.ts`,
`src/ui/qr.ts`). Treg's spending limit was raised, so things are really drawn now.

### 2026-12-19 - 9d74117
Drawings come out in their real colours, and slow ones are checked again later
instead of failing (`convex/things.ts`). The camera only widens for a runner who
is out of view (`src/race/camera.ts`). The track is laid out from the measured
height of the desk below it, and survives a phone being turned on the podium
(`src/race/stage.ts`).

### 2026-12-19 - a77d308
Put it online with Convex static hosting. Two screens on
one track saw a typed call within about 0.6 s, and a spoken call landed too. The
recap tells the story of what people called (`shared/recap.ts`). The first
spoken call is as quick as the rest, and the browser remembers which calls were
yours after a reload (`src/voice/transcribe.ts`, `src/race/show.ts`). "My money's
on Kevin" and "I bet Kevin takes it" count as bets (`shared/parser.ts`).

### 2026-12-19 - 7139014
An improvement round after a third review. Bets can be said in everyday words
("Calling it, Kevin", "I pick Crab", "I'm going with Grandma"), the desk offers
one from 15 s in, once a race, and a lost bet says where your runner came
(`shared/parser.ts`, `src/ui/moments.ts`). A pause in the middle of a spoken
call makes one call, counted from when the speaker goes quiet
(`src/voice/join.ts`). The recap and the winner's line play over an open mic
without turning into calls (`src/race/show.ts`, `src/audio/sound.ts`). Every
screen leaves the podium at the same moment, and somebody sharing the replay
holds it for everyone (`convex/rooms.ts`). A splash shows what the game is
while it loads (`index.html`), and the museum marks the things you named first
(`convex/things.ts`). Redeployed and checked live on two screens.

### 2026-12-19 - 68e9a70
Renamed the game Vroom: the logo, the splash, the page title, the link preview
and the README (`src/ui/bits.tsx`, `index.html`, `README.md`). The website now
lives on Cloudflare Pages at the live URL above, and the backend stays on Convex
(`package.json` deploy script, `vite.config.ts` for the link preview picture).
New README and link preview pictures were taken from the live site. Checked live
on two screens: a typed call showed on the second screen in about 0.6 s, and a
spoken "Moose slips on a banana" landed on both.

### 2026-12-20 - fc33810
Took the second copy of the website off Convex static hosting, so the game
lives only at the live URL above (`convex/convex.config.ts`, the `package.json`
deploy script). Published the repository. Before publishing, the history was
rewritten to store commit times in UTC and to leave out the agent skill folders
that came with the starter; each commit's contents, message and moment are
otherwise unchanged, and the ids above point at the rewritten commits.

### 2026-12-20 - c6bfa53
An improvement round after a fourth review, from four angles: a first-time
player, a judge, robustness and sharing. On a phone, a runner's chaser ("A shark
chases Kevin") now stays on screen and in front of the other runners; before, it
was hidden or cut off in 4 of 6 calls (`src/race/stage.ts`, `src/race/acting.ts`).
A replay's first screen quotes the calls that were made, and the podium and the
replay page send the replay with a line of words, through the share sheet on a
phone (`src/ui/Replay.tsx`, `src/lib/share.ts`, `src/ui/Track.tsx`). The offline
banner shows within about 3 s when the network drops, instead of up to a minute
(`src/lib/connection.ts`, `src/ui/bits.tsx`). The traffic cone and pineapple were
redrawn through Treg. The README opens with a short clip and a replay link, and
gives the measured voice timing: over 17 spoken test calls, half landed on the
caller's track within 0.55 s of the end of speech. Lint and tests run on every
push (`.github/workflows/ci.yml`). Redeployed and checked live on a phone-sized
screen.

# Vroom

**A silly cartoon race where whatever the commentator says, happens.**

Built with [Convex](https://convex.dev) (the live track and the referee), [AssemblyAI](https://www.assemblyai.com)
(speech in and out) and [Treg](https://treg.to) (drawings, with FLUX Schnell).

**Play it:** https://playvroom.pages.dev. Open it on two screens, or press Invite and scan the code
with your phone.

**Watch one first:** [a race somebody already called](https://playvroom.pages.dev/replay/jd76j5d6v74agw1eegy72pcqj18me9ct),
replayed from their calls. It takes 45 seconds and needs no mic.

![Calls appearing at the top of the race, each one happening straight away: Moose slips on a banana, a shark chases Kevin, Grandma turns giant and Crab is abducted by aliens](docs/demo.gif)

Six runners set off: a moose, a grandma, a slice of toast, a pigeon, a crab and Kevin. You take the mic and
call the race. Say "Moose slips on a banana" and there is a banana, and there goes the moose, about half a
second after you stop talking. Everybody else on the track sees it at the same moment, and they can grab
their own mic and make it worse.

Whatever the commentator calls comes true, so name the winner before they cross the line and the podium
stamps CALLED IT! on the winner's step.

No login and nothing to install. No microphone? Type it instead.

## Try it in two minutes (no mic needed)

Open the link and a race starts by itself. Then:

1. **Back a runner.** Late in the race, press the "… is going to win this" idea under the text box, or type
   "Calling it: Grandma". It gives them a push: back them late and it nearly always comes true, back them
   early and it's a gamble. If they win, you called it.
2. **Drop a thing on somebody.** Type "A trombone falls on Pigeon", then something odd of your own: an
   animal, an instrument, a piece of furniture. It knows 1,200 things, and the first person ever to say one
   sees it drawn there and then. Every drawing ends up in the
   [museum](https://playvroom.pages.dev/museum).
3. **Watch it again.** When the race is over, press Watch the replay. The same race plays again, worked out
   from the calls alone.

## What you can say

- **Anything about a runner:** "Grandma steals a tractor", "Kevin gets a phone call", "Crab and Toast swap places"
- **Anything about the world:** "The floor is lava", "Gravity turns off", "It starts to snow"
- **Any thing at all:** "A trombone falls on Pigeon". There are 1,200 things it knows. The first time anybody
  says one, it gets drawn and goes into the museum with your caster name on it.

If nobody is talking, a house commentator calls the race, so it is never quiet.

| On a phone | At the end |
|---|---|
| <img src="docs/phone.png" alt="The race on a phone, with a crab being lifted into a UFO" width="260"> | <img src="docs/podium.png" alt="Grandma on the top step, with a You CALLED IT! stamp for the person who said she would win" width="560"> |

## How it works

**The race is never sent over the network.** It is worked out from a seed and a list of calls, each with the
moment it was made. Every browser runs the same simulation from the same list, so every screen shows the same
race down to the last decimal. To keep it that way the simulation only adds, subtracts, multiplies and
divides: `Math.sin` can differ between browsers in the last digit, and the races would drift apart. When a call
arrives late, the browser rewinds to that moment and plays forward again in under a frame. The referee is a
Convex mutation ([`finish` in `convex/rooms.ts`](convex/rooms.ts)): it runs the same simulation from the stored
seed and calls to decide who won, so no browser can claim a win it didn't earn. That also makes every race
replayable from a link, without filming anything.

**From your mouth to the track in about half a second.** The browser listens for pauses. 180 ms into a pause it
already sends the phrase to AssemblyAI to be transcribed, and throws the answer away if you carry on talking. By
the time it is sure you have finished, the words are usually back. AssemblyAI is also given the race's own words
(the runners' names and verbs like "slips") as key terms. The game times every spoken call and shows it under
the caption. Over the 17 spoken test calls on the live site so far, half took 0.55 s or less and 9 in 10 under
0.8 s, from the moment the caller stopped talking to the call landing on their track.

**Understanding commentary.** The words go through a hand-written parser (`shared/parser.ts`), not a language
model: it is instant, free, and gives every browser the same answer. It handles names speech recognition gets
wrong ("grab" for Crab), pronouns, two things happening in one sentence, and orders like "make Kevin tiny".
When it knows the runner but not the verb, the race improvises.

| Part | What it does | Where |
|---|---|---|
| [Convex](https://convex.dev) | Tracks, calls, results, limits, live updates and files, with the rate limiter and presence components | `convex/` |
| [Cloudflare Pages](https://pages.cloudflare.com) | Serves the website at the address above | `dist/` after a build |
| [AssemblyAI](https://www.assemblyai.com) | Turns speech into text, and speaks the house commentator and the recap | `src/voice/transcribe.ts`, `convex/voice.ts` |
| [Treg](https://treg.to) | Draws new things with FLUX Schnell | `convex/things.ts` |
| React and canvas | The characters and effects are all drawn in code, and all the sounds are made in the browser | `src/race/`, `src/audio/` |

## Run it

```
npm install
npm run dev
```

That starts a Convex backend and the website. Two keys switch on the extras: `ASSEMBLYAI_API_KEY` for speech to
text and the spoken lines, and `TREG_TOKEN` for drawing new things. Without them you can still type calls, and
things show up as emoji. Each command asks for the key:

```
npx convex env set ASSEMBLYAI_API_KEY
npx convex env set TREG_TOKEN
```

Then speak the house commentator's lines once, and draw a few things before anyone visits:

```
npx convex run voice:prepare
npx convex run things:prepare '{"words":["banana","trombone"]}'
```

In Windows PowerShell, put a backslash before each inner quote:

```
npx convex run things:prepare '{\"words\":[\"banana\",\"trombone\"]}'
```

To put it online, set `SITE_URL` to the public address (for the link preview picture), then `npm run deploy`. It
pushes the backend, builds the website against it, and puts the build on Cloudflare Pages.

`npm test` runs the simulation, parser, voice and server tests. `npm run lint` checks types and style.

## Your voice

Speech goes from your browser straight to AssemblyAI to be turned into text, and only while the mic button is
on. Vroom doesn't keep the sound. After a race you can choose to add your voice to the replay; then anybody
with the replay link can hear it. The words you call are part of the race, so anybody on the track or with the
replay link can read them.

## License

Apache 2.0, see [LICENSE.txt](LICENSE.txt). Vroom started from the Convex React + Vite starter by Convex, Inc.

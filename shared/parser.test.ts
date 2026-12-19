import { describe, expect, test } from "vitest";
import { type GameEvent, describe as label } from "./effects";
import { HOUSE_LINES } from "./house";
import { parseCall, backsToWin } from "./parser";

// Each line is something a person might shout, and what the race must do.
const LINES: [said: string, happens: string[]][] = [
  // Falls, stops and moods
  ["Moose slips on a banana", ["Moose trips over a banana"]],
  ["Moose slips on a banana!", ["Moose trips over a banana"]],
  ["And Moose trips over a banana peel", ["Moose trips over a banana"]],
  ["Grandma falls over", ["Grandma falls over"]],
  ["Kevin faceplants", ["Kevin falls over"]],
  ["Down goes Kevin", ["Kevin falls over"]],
  ["Toast is on fire, and Crab falls asleep", ["Toast is on fire", "Crab falls asleep"]],
  ["Moose and Crab fall asleep", ["Moose falls asleep", "Crab falls asleep"]],
  ["the pigeon is taking a nap", ["Pigeon falls asleep"]],
  ["Kevin stops to take a selfie", ["Kevin takes a call"]],
  ["Kevin gets a phone call", ["Kevin takes a call"]],
  ["Crab starts dancing", ["Crab dances"]],
  ["Grandma bursts into tears", ["Grandma bursts into tears"]],
  ["Kevin is running the wrong way", ["Kevin runs the wrong way"]],
  ["Toast gets stuck in the mud", ["Toast gets stuck"]],
  ["Pigeon freezes", ["Pigeon freezes solid"]],
  ["Kevin has an existential crisis", ["Kevin bursts into tears"]],
  ["Grandma is furious", ["Grandma is furious"]],
  ["Crab panics", ["Crab panics"]],
  ["Moose farts", ["Moose is gas powered"]],
  ["Kevin falls down a hole", ["Kevin falls down a hole"]],
  ["Toast explodes", ["Toast explodes"]],
  ["Moose is struck by lightning", ["Moose is struck by lightning"]],
  // Speed and position
  ["Grandma speeds up", ["Grandma speeds up"]],
  ["here comes Grandma, she takes the lead", ["Grandma goes for the lead"]],
  ["And Grandma wins!", ["Grandma goes for the lead"]],
  ["My money's on Kevin", ["Kevin goes for the lead"]],
  ["all my money is on the pigeon", ["Pigeon goes for the lead"]],
  ["I bet Kevin takes it", ["Kevin goes for the lead"]],
  ["I'm backing Crab", ["Crab goes for the lead"]],
  ["My pick is Grandma", ["Grandma goes for the lead"]],
  ["Kevin finds some money", ["Kevin grabs a coin"]],
  ["Toast is chased by dogs and cats around the track", ["Toast is chased by a dog", "A cat drops in"]],
  ["Crab falls behind", ["Crab drops back"]],
  ["Pigeon flies away", ["Pigeon takes off"]],
  ["Kevin gets a second wind", ["Kevin speeds up"]],
  ["Toast jumps", ["Toast jumps"]],
  ["Moose teleports", ["Moose teleports"]],
  ["The leader trips", ["The leader falls over"]],
  ["whoever is in last place gets a jetpack", ["Last place rides a jetpack"]],
  ["Everybody falls asleep", ["Everyone falls asleep"]],
  ["everyone slips on a banana", ["Everyone trips over a banana"]],
  // Size and looks
  ["Crab becomes giant", ["Crab goes giant"]],
  ["Kevin shrinks", ["Kevin shrinks"]],
  ["Grandma turns invisible", ["Grandma turns invisible"]],
  ["Pigeon turns into a toaster", ["Pigeon turns into a toaster"]],
  ["Kevin becomes a wheel of cheese", ["Kevin turns into a wheel of cheese"]],
  ["Moose is wearing a top hat", ["Moose puts on a top hat"]],
  // Aliens
  ["Oh no, the pigeon has been abducted by aliens", ["Pigeon is taken by aliens"]],
  ["aliens abduct Grandma", ["Grandma is taken by aliens"]],
  // Two racers
  ["Grandma kicks Kevin", ["Grandma wallops Kevin"]],
  ["Kevin is kicked by Grandma", ["Grandma wallops Kevin"]],
  ["Kevin gets punched by the crab", ["Crab wallops Kevin"]],
  ["Grandma swaps places with Moose", ["Grandma swaps places with Moose"]],
  ["Crab chases Pigeon", ["Crab chases Pigeon"]],
  ["Pigeon is being chased by Crab", ["Crab chases Pigeon"]],
  ["Kevin jumps on Moose", ["Kevin jumps on Moose"]],
  ["Kevin rides the moose", ["Kevin jumps on Moose"]],
  ["Toast hugs Crab", ["Toast hugs Crab"]],
  ["Moose overtakes Toast", ["Moose overtakes Toast"]],
  ["Grandma fights the pigeon", ["Grandma fights Pigeon"]],
  ["Kevin falls in love with Grandma", ["Kevin falls in love with Grandma"]],
  // Things
  ["Kevin gets chased by a shark", ["Kevin is chased by a shark"]],
  ["A shark chases Kevin", ["Kevin is chased by a shark"]],
  ["A giant wheel of cheese lands on Moose", ["A giant wheel of cheese lands on Moose"]],
  ["a piano falls on Grandma", ["A piano lands on Grandma"]],
  ["Grandma is hit by a bus", ["A bus lands on Grandma"]],
  ["Kevin is crushed by a fridge", ["A fridge lands on Kevin"]],
  ["And Grandma finds a jetpack!", ["Grandma rides a jetpack"]],
  ["Grandma steals a tractor", ["Grandma rides a tractor"]],
  ["Moose hops on a skateboard", ["Moose rides a skateboard"]],
  ["Crab eats a burrito", ["Crab gobbles a burrito"]],
  ["Toast drinks some coffee", ["Toast gobbles coffee"]],
  ["Pigeon stops for a croissant", ["Pigeon gobbles a croissant"]],
  ["Grandma throws a toaster at Kevin", ["Grandma throws a toaster at Kevin"]],
  ["Kevin trips over a garden gnome", ["Kevin trips over a garden gnome"]],
  ["Kevin crashes into a wedding cake", ["Kevin trips over a wedding cake"]],
  ["Crab is eaten by a whale", ["Crab is swallowed by a whale"]],
  ["Crab picks up a trombone", ["Crab grabs a trombone"]],
  ["Kevin is playing the trombone", ["Kevin grabs a trombone"]],
  ["Shark!", ["A shark drops in"]],
  ["a trampoline appears", ["A trampoline drops in"]],
  ["there's a cow on the track", ["A cow drops in"]],
  ["look out, a shark", ["A shark drops in"]],
  // Weather and the world
  ["It starts snowing", ["It snows"]],
  ["and it's raining", ["It pours with rain"]],
  ["earthquake!", ["Earthquake!"]],
  ["the floor is lava", ["The floor is lava"]],
  ["the lights go out", ["Night falls"]],
  ["disco time, it's a disco", ["It's a disco"]],
  ["gravity is off", ["Gravity is off"]],
  ["slow motion", ["Slow motion"]],
  // Real commentary: several things at once, pronouns, carry-over
  ["Grandma steals a tractor and runs over Kevin", ["Grandma rides a tractor", "Grandma wallops Kevin"]],
  ["Moose is struggling, he trips and falls asleep", ["Moose runs out of puff", "Moose falls over", "Moose falls asleep"]],
  ["Kevin eats a taco and explodes", ["Kevin gobbles a taco", "Kevin explodes"]],
  ["It's snowing, and Crab slips on the ice", ["It snows", "Crab falls over"]],
  ["Toast grabs a jetpack while Moose takes a nap", ["Toast rides a jetpack", "Moose falls asleep"]],
  ["Pigeon kicks Moose, then Moose swaps places with Kevin", ["Pigeon wallops Moose", "Moose swaps places with Kevin"]],
  // Telling the race what to do
  ["Go Kevin go!", ["Kevin speeds up"]],
  ["Run, Kevin, run!", ["Kevin speeds up"]],
  ["Speed up, Crab!", ["Crab speeds up"]],
  ["Slow down, Pigeon.", ["Pigeon runs out of puff"]],
  ["Make the crab huge.", ["Crab goes giant"]],
  ["Make them all dance.", ["Everyone dances"]],
  ["Turn Kevin into a potato.", ["Kevin turns into a potato"]],
  ["Turn everyone into frogs.", ["Everyone turns into a frog"]],
  ["Give Kevin a hat.", ["Kevin puts on a hat"]],
  ["Drop a piano on Kevin.", ["A piano lands on Kevin"]],
  ["Throw a pie at Kevin's face.", ["A pie lands on Kevin"]],
  ["Put a trampoline in front of Moose.", ["A trampoline drops in"]],
  ["Push Kevin off a cliff.", ["Kevin falls down a hole"]],
  ["Kill Kevin.", ["Kevin falls over"]],
  ["Release the hounds.", ["A dog drops in"]],
  ["Turn off gravity.", ["Gravity is off"]],
  ["Turn off the lights.", ["Night falls"]],
  ["And they're off!", ["Everyone speeds up"]],
  // Names the way speech recognition and hurried typing spell them
  ["Mouse slips on a banana.", ["Moose trips over a banana"]],
  ["Grand Ma steals a tractor", ["Grandma rides a tractor"]],
  ["Grammar falls over.", ["Grandma falls over"]],
  ["Grab is eaten by a whale.", ["Crab is swallowed by a whale"]],
  ["Post is on fire.", ["Toast is on fire"]],
  ["Devin explodes.", ["Kevin explodes"]],
  ["Grnadma wins", ["Grandma goes for the lead"]],
  ["Keviiiin falls over", ["Kevin falls over"]],
  // Sports commentary
  ["It's Pigeon by a nose!", ["Pigeon goes for the lead"]],
  ["Crab crosses the line first!", ["Crab goes for the lead"]],
  ["Grandma leaves everyone in the dust.", ["Grandma goes for the lead"]],
  ["Grandma pulls ahead of Kevin.", ["Grandma overtakes Kevin"]],
  ["Moose is neck and neck with Crab.", ["Moose chases Crab"]],
  ["Kevin is dead last.", ["Kevin drops back"]],
  ["He's done it! Kevin has done it!", ["Kevin goes for the lead"]],
  ["Moose and Crab are fighting for first place.", ["Moose fights Crab"]],
  ["Moose is in the lead, then Grandma, then Crab, and Kevin is last.", ["Moose goes for the lead", "Kevin drops back"]],
  ["Oh no, Moose has fallen.", ["Moose falls over"]],
  ["A piano has fallen on Kevin!", ["A piano lands on Kevin"]],
  // Who does what to whom
  ["Kevin and Grandma swap places.", ["Kevin swaps places with Grandma"]],
  ["Make Kevin and Grandma kiss.", ["Kevin hugs Grandma"]],
  ["Grandma freezes everyone.", ["Everyone freezes solid"]],
  ["Crab drops a bomb on Kevin.", ["Kevin explodes"]],
  ["Crab pinches Kevin.", ["Crab wallops Kevin"]],
  ["Grandma gives Kevin a cake.", ["Kevin gobbles a cake"]],
  ["Grandma hits the crab with a frying pan.", ["Grandma throws a frying pan at Crab"]],
  ["A clown on a unicycle chases Grandma.", ["Grandma is chased by a clown"]],
  ["10 bees attack Kevin.", ["Kevin is chased by a bee"]],
  ["Toast gets eaten.", ["Toast is swallowed by a shark"]],
  ["Kevin gets stuck in a washing machine.", ["Kevin gets stuck"]],
  ["Grandma storms off.", ["Grandma is furious"]],
  ["Crab meets Kevin and they get married.", ["Crab hugs Kevin"]],
  // Pronouns, and things that carry over
  ["Grandma is angry at Kevin so she hits him with her handbag", ["Grandma is furious", "Grandma throws a handbag at Kevin"]],
  ["Kevin picks up a chair and hits Moose with it.", ["Kevin throws a chair at Moose"]],
  ["A shark appears and eats Kevin.", ["Kevin is swallowed by a shark"]],
  ["There's a banana on the floor and Kevin slips on it.", ["Kevin trips over a banana"]],
  ["moose explodes crab falls asleep pigeon flies away", ["Moose explodes", "Crab falls asleep", "Pigeon takes off"]],
  // Looks, words that are also things, and figures of speech
  ["Kevin is a burrito.", ["Kevin turns into a burrito"]],
  ["Grandma does a wheelie", ["Grandma spins out"]],
  ["Bears chase Kevin.", ["Kevin is chased by a bear"]],
  ["Toast lands butter side down.", ["Toast falls over"]],
  ["Kevin gets a flat tire.", ["Kevin runs out of puff"]],
  ["Pigeon steals a french fry.", ["Pigeon gobbles french fries"]],
  ["a monkey steals the icecream", ["A chimpanzee drops in"]],
  ["Kevin gets struck by a meteor", ["A meteor lands on Kevin"]],
  ["Kevin gets sucked into a black hole.", ["Kevin falls down a hole"]],
  ["Grandma grabs a rubber chicken and swings it round her head", ["Grandma grabs a rubber chicken"]],
  ["Kevin trips and slides around", ["Kevin falls over", "Kevin spins out"]],
  // The world
  ["It stops raining.", ["The sky clears"]],
  ["Time stops.", ["Slow motion"]],
  ["The track splits in half.", ["Earthquake!"]],
  ["Confetti everywhere!", ["Confetti!"]],
  ["The sun explodes.", ["Everyone explodes"]],
  // Lines that used to do the opposite, or hit the wrong runner
  ["Kevin won't finish", ["Kevin drops back"]],
  ["kevin cannot win", ["Kevin drops back"]],
  ["No more snow.", ["The sky clears"]],
  ["there is no rain", ["The sky clears"]],
  ["everyone falls asleep except kevin", ["Everyone but Kevin falls asleep"]],
  ["all of them except the crab trip", ["Everyone but Crab falls over"]],
  ["everyone except kevin and grandma explodes", ["Everyone but Kevin and Grandma explodes"]],
  ["Grandma kicks everyone but the pigeon", ["Grandma wallops everyone but Pigeon"]],
  ["Moose trips over Kevin", ["Moose falls over"]],
  ["Toast slips on the crab", ["Toast falls over"]],
  ["Grandma is giving Kevin one tight slap", ["Grandma wallops Kevin"]],
  ["Grandma gives Kevin a clip round the ear", ["Grandma wallops Kevin"]],
  ["Kevin got one tight slap from Grandma", ["Grandma wallops Kevin"]],
  ["Kevin is beaten by Grandma", ["Grandma overtakes Kevin"]],
  ["Kevin gets beaten up by Grandma", ["Grandma wallops Kevin"]],
  ["Grandma took a lift from Moose", ["Grandma jumps on Moose"]],
  ["Kevin trips and moves backwards", ["Kevin falls over", "Kevin runs the wrong way"]],
  ["Grandma pinches Kevin's cheeks", ["Grandma wallops Kevin"]],
  ["Moose eats Kevin's chips", ["Moose gobbles chips"]],
  ["Kevin rides Grandma's tractor", ["Kevin rides a tractor"]],
  ["moose eats kevins chips", ["Moose gobbles chips"]],
  ["Grandma throws Kevin's hat at Moose", ["Grandma throws a hat at Moose"]],
  ["grandma gives kevin flowers", ["Kevin grabs a flower"]],
  ["give grandma boots", ["Grandma puts on boots"]],
  ["give everyone hats", ["Everyone puts on a hat"]],
  ["Oh no, Grandma!", ["Grandma panics"]],
  ["uh oh kevin", ["Kevin panics"]],
  ["C'mon, Kevin!", ["Kevin speeds up"]],
  ["a tornado picks up the crab", ["Crab takes off"]],
  ["a hurricane blows kevin away", ["Kevin takes off"]],
  ["toast gets blown away", ["Toast takes off"]],
  ["a spaceship beams up the moose", ["Moose is taken by aliens"]],
  ["moose and toast are neck and neck", ["Moose chases Toast"]],
  ["grandma is pulling away", ["Grandma goes for the lead"]],
  ["kevin is closing the gap", ["Kevin speeds up"]],
  ["moose is fading fast", ["Moose drops back"]],
  ["the pigeon swoops past kevin", ["Pigeon overtakes Kevin"]],
  ["Kevin is 10 feet tall", ["Kevin goes giant"]],
  ["the track is slippery", ["It snows"]],
  ["oil on the track", ["It snows"]],
  ["nobody move", ["Everyone stops dead"]],
  ["nobody moves a muscle!", ["Everyone stops dead"]],
  ["nobody moves faster than kevin", ["Kevin speeds up"]],
  // Phone calls stay phone calls next to all the "calling it"
  ["Kevin takes a call", ["Kevin takes a call"]],
  ["call Kevin's mum", ["Kevin takes a call"]],
  ["Kevin calls his mum", ["Kevin takes a call"]],
  ["Kevin is calling it a day", ["Kevin drops back"]],
  // A thing nobody drew yet keeps the verb that was understood
  ["Kevin eats a nugget", ["Kevin gobbles a chicken nugget"]],
  ["Pigeon eats breadcrumbs", ["Pigeon gobbles bread"]],
  ["Kevin grows a mustache", ["Kevin puts on a moustache"]],
  ["Kevin grabs a flag", ["Kevin grabs a checkered flag"]],
  ["Kevin waves the chequered flag", ["Kevin grabs a checkered flag"]],
  ["Kevin falls off the map", ["Kevin falls over"]],
  ["Oh crumbs, Pigeon!", ["Pigeon panics"]],
  ["Kevin eats his homework", ["Kevin gobbles a sandwich"]],
  ["Kevin drinks his kombucha", ["Kevin gobbles a soda"]],
  ["Kevin turns to gold", ["Kevin freezes solid"]],
  // Places and speeds typed with digits
  ["Kevin is in 1st place", ["Kevin goes for the lead"]],
  ["Kevin is #1", ["Kevin goes for the lead"]],
  ["Kevin is number 1", ["Kevin goes for the lead"]],
  ["Kevin comes 1st", ["Kevin goes for the lead"]],
  ["Kevin will finish 1st", ["Kevin goes for the lead"]],
  ["Grandma is in 2nd", ["Grandma speeds up"]],
  ["Kevin is 3rd", ["Kevin speeds up"]],
  ["Kevin is in 6th place", ["Kevin drops back"]],
  ["Kevin is in fifth place", ["Kevin drops back"]],
  ["Kevin drops to 4th", ["Kevin drops back"]],
  ["Grandma comes sixth", ["Grandma drops back"]],
  // An ordinal that isn't somebody's place
  ["Kevin overtakes the fourth runner", ["Kevin goes for the lead"]],
  ["Kevin is going 100 miles per hour", ["Kevin speeds up"]],
  ["Kevin is going a hundred miles an hour", ["Kevin speeds up"]],
  ["Kevin goes at 50 km/h", ["Kevin speeds up"]],
  ["Toast hits 100mph", ["Toast speeds up"]],
  // Typos, and runners described instead of named
  ["Kevn trips", ["Kevin falls over"]],
  ["Kvin trips", ["Kevin falls over"]],
  ["Kevi trips", ["Kevin falls over"]],
  ["Crba trips", ["Crab falls over"]],
  ["Crabb trips", ["Crab falls over"]],
  ["Moosr trips", ["Moose falls over"]],
  ["Toat trips", ["Toast falls over"]],
  ["Tosat trips", ["Toast falls over"]],
  ["Toastt trips", ["Toast falls over"]],
  ["the guy falls over", ["Kevin falls over"]],
  ["the man in the suit falls over", ["Kevin falls over"]],
  ["the dude trips", ["Kevin falls over"]],
  ["the lady falls asleep", ["Grandma falls asleep"]],
  ["the woman falls asleep", ["Grandma falls asleep"]],
  ["the guy in front trips", ["The leader falls over"]],
  ["the guy at the back falls asleep", ["Last place falls asleep"]],
  // Weather in other words
  ["snowstorm", ["It snows"]],
  ["a snowstorm hits", ["It snows"]],
  ["hailstorm", ["It snows"]],
  ["rainstorm", ["A storm rolls in"]],
  ["sandstorm!", ["A storm rolls in"]],
  ["slo mo", ["Slow motion"]],
  ["slo-mo", ["Slow motion"]],
  ["zero g", ["Gravity is off"]],
  ["moon gravity", ["Gravity is off"]],
  ["cloudy", ["Fog rolls in"]],
  ["it's overcast", ["Fog rolls in"]],
  ["it's scorching", ["The sky clears"]],
  ["it's roasting", ["The sky clears"]],
  ["it is hot", ["The sky clears"]],
  ["it's a beautiful day", ["The sky clears"]],
];

describe("commentary becomes events", () => {
  test.each(LINES)("%s", (said, happens) => {
    expect(parseCall(said).events.map(label)).toEqual(happens);
  });
});

// The CALLED IT! stamp needs the backed runner to go for the lead, the same as "Kevin wins".
const BACKING: [said: string, runner: string][] = [
  ["Calling it, Kevin", "Kevin"], ["Calling it now: Kevin", "Kevin"], ["Called it, Grandma", "Grandma"], ["Grandma. Calling it.", "Grandma"],
  ["Kevin, I'm calling it!", "Kevin"], ["I'm calling it for the pigeon", "Pigeon"], ["Calling it: Kevin wins", "Kevin"], ["I'm calling it, Crab takes it", "Crab"],
  ["I'm calling Grandma for the win", "Grandma"], ["I call Kevin", "Kevin"], ["I'm calling Moose to win this", "Moose"],
  ["my bet's on Kevin", "Kevin"], ["I bet on Kevin", "Kevin"], ["I'll bet on Grandma", "Grandma"], ["my pick: Kevin", "Kevin"], ["I pick Kevin", "Kevin"],
  ["Kevin is my pick", "Kevin"], ["Toast's my bet", "Toast"], ["I predict Kevin wins", "Kevin"], ["I predict Kevin", "Kevin"], ["my prediction is the crab", "Crab"],
  ["Kevin takes it!", "Kevin"], ["Kevin FTW", "Kevin"], ["I'm betting on Kevin", "Kevin"],
  ["I'm going with Kevin", "Kevin"], ["I choose the crab", "Crab"], ["I vote for Grandma", "Grandma"],
];

describe("backing a runner", () => {
  test.each(BACKING)("%s", (said, runner) => {
    expect(parseCall(said)).toEqual(parseCall(`${runner} wins`));
  });

  test("on its own, 'called it!' backs nobody and calls nobody", () => {
    expect(parseCall("Called it!").events).toEqual([]);
    expect(parseCall("I'm calling it now", { lastRacer: 5 }).events).toEqual([]);
  });

  test("knows a bet from making it happen", () => {
    for (const said of ["Kevin wins", "Kevin is going to win this", "Calling it: Kevin", "I'm going with Kevin", "my money's on the moose"]) expect(backsToWin(said), said).toBe(true);
    for (const said of ["Kevin takes the lead", "Kevin, pick up the pace and take the lead!", "Kevin takes the lead, you bet", "Kevin overtakes everyone, call it a comeback", "Kevin won't win"]) {
      expect(backsToWin(said), said).toBe(false);
    }
  });

  test("a word that isn't a runner is not backed", () => {
    expect(parseCall("I'm calling it quits").events.map((e) => e.effect)).not.toContain("lead");
    expect(parseCall("I bet on rain").events.map((e) => e.effect)).not.toContain("lead");
  });
});

// Old races are replayed by parsing the house lines again, so they must never change.
const HOUSE_EVENTS: Record<string, GameEvent[]> = {
  "moose-banana": [{ effect: "tripOver", who: 0, thing: "banana" }],
  "moose-nap": [{ effect: "sleep", who: 0 }],
  "moose-jetpack": [{ effect: "ride", who: 0, thing: "jetpack" }],
  "moose-giant": [{ effect: "giant", who: 0 }],
  "moose-love": [{ effect: "love", who: 0, thing: "traffic cone" }],
  "grandma-tractor": [{ effect: "ride", who: 1, thing: "tractor" }],
  "grandma-tea": [{ effect: "eat", who: 1, thing: "cup of tea" }],
  "grandma-kevin": [{ effect: "kick", who: 1, other: 5 }],
  "grandma-trombone": [{ effect: "hold", who: 1, thing: "trombone" }],
  "grandma-asleep": [{ effect: "sleep", who: 1 }],
  "toast-fire": [{ effect: "fire", who: 2 }],
  "toast-toaster": [{ effect: "become", who: 2, thing: "toaster" }],
  "toast-wind": [{ effect: "boost", who: 2 }],
  "toast-confused": [{ effect: "dizzy", who: 2 }],
  "toast-explodes": [{ effect: "explode", who: 2 }],
  "pigeon-aliens": [{ effect: "ufo", who: 3 }],
  "pigeon-croissant": [{ effect: "eat", who: 3, thing: "croissant" }],
  "pigeon-flies": [{ effect: "fly", who: 3 }],
  "pigeon-selfie": [{ effect: "phone", who: 3 }],
  "pigeon-crab": [{ effect: "swap", who: 3, other: 4 }],
  "crab-wrong": [{ effect: "backwards", who: 4 }],
  "crab-shark": [{ effect: "chasedBy", who: 4, thing: "shark" }],
  "crab-dances": [{ effect: "dance", who: 4 }],
  "crab-tiny": [{ effect: "tiny", who: 4 }],
  "crab-skateboard": [{ effect: "ride", who: 4, thing: "skateboard" }],
  "kevin-fridge": [{ effect: "drop", who: 5, thing: "fridge" }],
  "kevin-call": [{ effect: "phone", who: 5 }],
  "kevin-parking": [{ effect: "angry", who: 5 }],
  "kevin-lead": [{ effect: "lead", who: 5 }],
  "kevin-coffee": [{ effect: "eat", who: 5, thing: "espresso" }],
  "kevin-hole": [{ effect: "hole", who: 5 }],
};

test("every house line still does exactly what it did in old races", () => {
  expect(HOUSE_LINES.map((l) => l.key).sort()).toEqual(Object.keys(HOUSE_EVENTS).sort());
  for (const line of HOUSE_LINES) expect(parseCall(line.text), line.text).toEqual({ events: HOUSE_EVENTS[line.key], improvised: false });
});

test("a pronoun at the start of a call means the racer from the last call", () => {
  expect(parseCall("he falls asleep", { lastRacer: 5 }).events).toEqual([{ effect: "sleep", who: 5 }]);
});

test("'it works!' is about the page, not about the racer from the last call", () => {
  expect(parseCall("Oh, it works!", { lastRacer: 5 }).events).toEqual([]);
  expect(parseCall("she is asleep", { lastRacer: 5 }).events).toEqual([{ effect: "sleep", who: 1 }]);
});

test("an unknown verb still does something, and always the same thing", () => {
  const first = parseCall("Kevin files his paperwork");
  expect(first.improvised).toBe(true);
  expect(first.events).toHaveLength(1);
  expect(parseCall("Kevin files his paperwork")).toEqual(first);
});

test("chatter with nobody and nothing in it does nothing", () => {
  for (const said of ["hello is this thing on", "um, okay", "ladies and gentlemen welcome", "", "???", "Who is winning?", "I'm so confused.", "that's so sad", "this is fire", "Wait, what is happening?"]) {
    expect(parseCall(said).events).toEqual([]);
  }
});

test("one breath can't flood the race", () => {
  const said = "Moose trips, Grandma trips, Toast trips, Pigeon trips, Crab trips, Kevin trips";
  expect(parseCall(said).events).toHaveLength(4);
});

test("'does not', 'won't' and 'cannot' stop the thing from happening", () => {
  const lines = [
    ["Kevin does not fall asleep", "sleep"], ["Pigeon cannot fly", "fly"], ["grandma cannot jump", "jump"], ["The moose won't budge", "lead"],
    ["Grandma won't wake up", "lead"], ["Kevin won't fall over", "lead"], ["Kevin won't fall over", "trip"],
  ];
  for (const [said, effect] of lines) expect(parseCall(said).events.map((e) => e.effect), said).not.toContain(effect);
});

test("'nobody moves' halfway through a sentence doesn't stop the race", () => {
  for (const said of ["nobody moves like grandma", "nobody moves faster than kevin"]) expect(parseCall(said).events.map((e) => e.effect), said).not.toContain("stop");
});

test("a word doing a verb's job is not a thing, so nothing gets drawn for it", () => {
  const said = "Grandma pulls a rubber chicken out of her handbag and swings it round her head";
  expect(parseCall(said).events.map((e) => e.thing)).not.toContain("swing");
});

test("only allow-listed words are ever treated as things", () => {
  for (const said of ["Kevin meets Taylor Swift", "a gun lands on Kevin", "Grandma smokes marijuana"]) {
    expect(parseCall(said).events.every((e) => e.thing === undefined)).toBe(true);
  }
});

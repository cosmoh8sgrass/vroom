import { describe, expect, test } from "vitest";
import { describe as label } from "./effects";
import { parseCall } from "./parser";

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
  // The world
  ["It stops raining.", ["The sky clears"]],
  ["Time stops.", ["Slow motion"]],
  ["The track splits in half.", ["Earthquake!"]],
  ["Confetti everywhere!", ["Confetti!"]],
  ["The sun explodes.", ["Everyone explodes"]],
];

describe("commentary becomes events", () => {
  test.each(LINES)("%s", (said, happens) => {
    expect(parseCall(said).events.map(label)).toEqual(happens);
  });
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

test("'does not' stops the thing from happening", () => {
  expect(parseCall("Kevin does not fall asleep").events.some((e) => e.effect === "sleep")).toBe(false);
});

test("only allow-listed words are ever treated as things", () => {
  for (const said of ["Kevin meets Taylor Swift", "a gun lands on Kevin", "Grandma smokes marijuana"]) {
    expect(parseCall(said).events.every((e) => e.thing === undefined)).toBe(true);
  }
});

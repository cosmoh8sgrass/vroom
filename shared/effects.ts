import { EVERYONE, targetName } from "./cast";

/** One thing that happens in the race because somebody said it. */
export interface GameEvent {
  effect: EffectId;
  /** Racer id, or LEADER / LAST / EVERYONE. Missing for weather and spawns. */
  who?: number;
  /** Second racer, for kicks, swaps and piggybacks. */
  other?: number;
  /** Racer ids that EVERYONE leaves out: "everyone except Kevin". */
  except?: number[];
  /** A word from the allow-list in things.ts. */
  thing?: string;
  size?: "giant" | "tiny";
}

export const SELF_EFFECTS = [
  "boost", "fly", "jump", "trip", "sleep", "stuck", "freeze", "phone", "dance", "cry", "dizzy", "tired", "stop",
  "backwards", "fire", "explode", "ufo", "teleport", "giant", "tiny", "ghost", "clone", "love", "angry", "scared",
  "celebrate", "lead", "dropback", "spin", "sing", "fart", "hole", "zap",
] as const;
export const PAIR_EFFECTS = ["kick", "swap", "chase", "piggyback", "hug", "overtake", "fight"] as const;
export const THING_EFFECTS = [
  "eat", "ride", "tripOver", "drop", "chasedBy", "eatenBy", "become", "throw", "wear", "hold", "spawn",
] as const;
export const WORLD_EFFECTS = [
  "rain", "snow", "storm", "night", "clear", "disco", "earthquake", "lowgravity", "slowmo", "wind", "fog", "lava", "confetti",
] as const;

export type EffectId =
  | (typeof SELF_EFFECTS)[number]
  | (typeof PAIR_EFFECTS)[number]
  | (typeof THING_EFFECTS)[number]
  | (typeof WORLD_EFFECTS)[number];

export const ALL_EFFECTS: readonly EffectId[] = [...SELF_EFFECTS, ...PAIR_EFFECTS, ...THING_EFFECTS, ...WORLD_EFFECTS];
const WORLD = new Set<string>(WORLD_EFFECTS);
export const isWorld = (effect: EffectId): boolean => WORLD.has(effect);

const SELF_TEXT: Record<(typeof SELF_EFFECTS)[number], string> = {
  boost: "speeds up",
  fly: "takes off",
  jump: "jumps",
  trip: "falls over",
  sleep: "falls asleep",
  stuck: "gets stuck",
  freeze: "freezes solid",
  phone: "takes a call",
  dance: "dances",
  cry: "bursts into tears",
  dizzy: "gets confused",
  tired: "runs out of puff",
  stop: "stops dead",
  backwards: "runs the wrong way",
  fire: "is on fire",
  explode: "explodes",
  ufo: "is taken by aliens",
  teleport: "teleports",
  giant: "goes giant",
  tiny: "shrinks",
  ghost: "turns invisible",
  clone: "multiplies",
  love: "falls in love",
  angry: "is furious",
  scared: "panics",
  celebrate: "celebrates early",
  lead: "goes for the lead",
  dropback: "drops back",
  spin: "spins out",
  sing: "bursts into song",
  fart: "is gas powered",
  hole: "falls down a hole",
  zap: "is struck by lightning",
};
const PAIR_TEXT: Record<(typeof PAIR_EFFECTS)[number], string> = {
  kick: "wallops", swap: "swaps places with", chase: "chases", piggyback: "jumps on", hug: "hugs", overtake: "overtakes", fight: "fights",
};
const WORLD_TEXT: Record<(typeof WORLD_EFFECTS)[number], string> = {
  rain: "It pours with rain", snow: "It snows", storm: "A storm rolls in", night: "Night falls", clear: "The sky clears",
  disco: "It's a disco", earthquake: "Earthquake!", lowgravity: "Gravity is off", slowmo: "Slow motion", wind: "Huge tailwind",
  fog: "Fog rolls in", lava: "The floor is lava", confetti: "Confetti!",
};

const UNCOUNTED = new Set(
  "milk,spaghetti,honey,glue,superglue,paint,cheese,coffee,tea,chai,ramen,sushi,butter,gravy,ketchup,mustard,mayonnaise,mayo,jelly,jello,jam,bacon,popcorn,confetti,toilet paper,duct tape,bubble wrap,bubble tea,bread,rice,corn,salt,sugar,soup,curry,champagne,wine,beer,juice,lemonade,chocolate,peanut butter,hot sauce,maple syrup,wasabi,garlic,spinach,cabbage,lettuce,broccoli,soap,barley,broth,butter chicken,buttermilk,candy,caviar,charcoal,cheddar,chess,cider,cinnamon,cocoa,coleslaw,cornbread,cotton candy,custard,decaf,flour,fudge,furniture,glitter,guacamole,gum,ham,hot chocolate,jerky,baggage,luggage,macaroni,marmalade,meat,nectar,oatmeal,paneer,pasta,pastrami,pork,pottery,pumpernickel,rhubarb,salsa,sauerkraut,scuba,seafood,shampoo,silverware,slime,stuffing,sunscreen,syrup,toffee,tofu,toothpaste,tuna,vanilla,vinegar,wheat,yogurt".split(","),
);
const SINGULAR_S = /(?:bus|cactus|octopus|compass|hourglass|walrus|rhinoceros|platypus|hippopotamus|asparagus|venus|thermos|cyclops|christmas|ss)$/;

const isPlural = (thing: string) => thing.endsWith("s") && !SINGULAR_S.test(thing) && !thing.includes(" of ");

export function withArticle(thing: string): string {
  const bare = thing.replace(/^(?:giant|tiny) /, "");
  if (thing === bare && UNCOUNTED.has(bare)) return thing;
  if (isPlural(bare) || /^santa/.test(bare)) return thing;
  return `${/^(?:[aeio]|u(?!ni))/.test(thing) ? "an" : "a"} ${thing}`;
}

/** Plain-words label for a call chip, the replay list and the spoken recap. */
export function describe(event: GameEvent): string {
  const { effect } = event;
  if (effect in WORLD_TEXT) return WORLD_TEXT[effect as keyof typeof WORLD_TEXT];
  const thing = event.thing ? withArticle(event.size ? `${event.size} ${event.thing}` : event.thing) : "a mystery crate";
  const who = event.who === undefined ? "" : groupName(event.who, event.except);
  const other = event.other === undefined ? "" : groupName(event.other, event.except);
  const otherInline = event.other !== undefined && event.other < 0 ? other.charAt(0).toLowerCase() + other.slice(1) : other;
  if (effect === "love" && (other || event.thing)) return `${who} falls in love with ${other ? otherInline : thing}`;
  if (effect in SELF_TEXT) return `${who} ${SELF_TEXT[effect as keyof typeof SELF_TEXT]}`;
  if (effect in PAIR_TEXT) return `${who} ${PAIR_TEXT[effect as keyof typeof PAIR_TEXT]} ${otherInline}`;
  switch (effect) {
    case "eat": return `${who} gobbles ${thing}`;
    case "ride": return `${who} rides ${thing}`;
    case "tripOver": return `${who} trips over ${thing}`;
    case "drop": return `${capital(thing)} ${event.thing && isPlural(event.thing) ? "land" : "lands"} on ${whoInline(event.who, event.except)}`;
    case "chasedBy": return `${who} is chased by ${thing}`;
    case "eatenBy": return `${who} is swallowed by ${thing}`;
    case "become": return `${who} turns into ${thing}`;
    case "throw": return `${who} throws ${thing} at ${otherInline}`;
    case "wear": return `${who} puts on ${thing}`;
    case "hold": return `${who} grabs ${thing}`;
    default: return `${capital(thing)} ${event.thing && isPlural(event.thing) ? "drop" : "drops"} in`;
  }
}

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
function whoInline(who?: number, except?: number[]): string {
  if (who === undefined) return "the track";
  const name = groupName(who, except);
  return who < 0 ? name.charAt(0).toLowerCase() + name.slice(1) : name;
}

/** "Everyone but Kevin and Grandma" */
function groupName(target: number, except?: number[]): string {
  if (target !== EVERYONE || !except?.length) return targetName(target);
  const names = except.map(targetName);
  return `${targetName(target)} but ${names.length < 2 ? names[0] : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`}`;
}

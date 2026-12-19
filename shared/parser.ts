import { EVERYONE, LAST, LEADER, RACERS } from "./cast";
import type { EffectId, GameEvent } from "./effects";
import { THINGS } from "./things";

// Turns a line of commentary into race events. Plain code, no language model:
// it runs in well under a millisecond in the browser and again on the server,
// and the same sentence always does the same thing.
//
//   "Grandma steals a tractor and Kevin falls asleep"
//     -> Grandma rides a tractor, Kevin falls asleep

export const MAX_EVENTS_PER_CALL = 4;

export interface ParseResult {
  events: GameEvent[];
  /** True when nothing matched and the race had to improvise. */
  improvised: boolean;
}

/** `owns` is Kevin in "Kevin's chips": he only owns the thing that comes next. */
type Entity = { type: "racer"; who: number; owns?: boolean } | { type: "thing"; thing: string; size?: "giant" | "tiny" };
interface Token { start: number; end: number; entity: Entity }

const ALIAS = new Map(RACERS.flatMap((r) => r.aliases.map((a): [string, number] => [a, r.id])));
const LONGEST_THING = 4;
const GRANDMA = 1;
const KEVIN = 5;

/** Words speech recognition writes for a name, safe to swap wherever they appear. */
const MISHEARD: [RegExp, string][] = [
  [/\b(?:moss|muse|mose|moses|moosse|mosse|moosee|mooze|moussa)\b/g, "moose"],
  [/\b(?:gran[dt]? ?(?:ma|mar|maw|mama|mother|pa|dad|father)|grammar|grampa|gramps|grannie|nanna|nonna|the (?:(?:little )?old )?(?:lady|woman))\b/g, "grandma"],
  // Kevin is the only man in the race, and he dresses for the office. "The guy in front" is still whoever leads.
  [/\bthe (?:guy|man|dude|bloke|fella|businessman|office guy)(?: (?:in|with) (?:a|the|his) (?:suit|tie|briefcase))?\b(?! (?:who(?:'s| is)? |that(?:'s| is)? |is )?(?:winning|leading|wins|losing|first|second|third|last|behind|(?:in|at) (?:the )?(?:lead|front|first|second|third|last|back)))/g, "kevin"],
  [/\b(?:tost|taost|toats)\b/g, "toast"],
  [/\b(?:pigin|pijin|piggin|the bird|that bird|birdie)\b/g, "pigeon"],
  [/\b(?:krabs?|crabbie|mr crabs)\b/g, "crab"],
  [/\b(?:gavin|evan|calvin|ke vin|kev in)\b/g, "kevin"],
  // "A mouse" is a mouse. "Mouse trips" in a race with a moose is a moose.
  [/(?<!\b(?:an?|another|giant|huge|tiny|little|small|big|computer|his|her|my|some|field|toy|\d+) )\bmouse\b/g, "moose"],
];

/** Ordinary words that are only a misheard name when they are the one doing something. */
const MISHEARD_SUBJECT: Record<string, string> = {
  grab: "crab", grabs: "crab", crap: "crab", crop: "crab", post: "toast", toes: "toast", toss: "toast", boast: "toast", coast: "toast", roast: "toast",
  seven: "kevin", heaven: "kevin", cabin: "kevin", given: "kevin", moves: "moose", news: "moose", region: "pigeon", vision: "pigeon", legion: "pigeon", religion: "pigeon",
};
const SUBJECT = new RegExp(`(^|[,.;:!?] ?|\\b(?:the|and|then|no|now|when|while|but|so|that) )(${Object.keys(MISHEARD_SUBJECT).join("|")})(?= ([a-z]+))`, "g");
const DOES = /^(?:is|has|was|gets?|got|will|(?!(?:his|its|this|us|as|times|seconds|minutes|hours|days|laps|racers|people|things|guys|backwards|forwards|towards|upwards|downwards|sideways|onwards|always)$)[a-z]{2,}(?:s|ed))$/;

/** What people say for something the picture list knows by another name. */
const SPOKEN_THINGS = new Map<string, string>(
  ([
    ["chimpanzee", "monkey,king kong"], ["police officer", "police,policeman,policemen,cop"], ["firefighter", "fireman,firemen"], ["dinosaur", "dino,godzilla"],
    ["t-rex", "t rex,tyrannosaurus,tyrannosaurus rex"], ["crocodile", "croc"], ["helicopter", "chopper"], ["private jet", "jet"], ["football", "soccer ball"], ["boulder", "rock"],
    ["dog", "hound,doggo"], ["puppy", "pup"], ["kitten", "kitty"], ["sandwich", "food,lunch,dinner,breakfast,supper"], ["cookie", "snack"], ["mouse", "mice"],
    ["goose", "geese"], ["energy drink", "red bull"], ["macaroni", "mac n cheese"], ["horse and cart", "horse n cart"], ["sports car", "ferrari,lamborghini,porsche,tesla"],
    ["hamburger", "mcdonald,mcdonalds,big mac"], ["soda", "coke,cola,pepsi"], ["shopping cart", "shopping trolley"], ["go kart", "go cart"], ["wolf", "wolves"], ["meteor", "meteorite,comet"],
    ["chili pepper", "chilli,hot pepper"], ["yo-yo", "yo yo"], ["flower", "flowers"], ["treasure chest", "treasure"], ["lego brick", "lego"], ["coin", "money"], ["toilet", "loo"],
    ["moustache", "mustache"], ["fake moustache", "fake mustache"], ["chicken nugget", "nugget"], ["checkered flag", "flag,chequered flag"], ["bread", "crumb,breadcrumb"],
  ] as const).flatMap(([thing, said]) => said.split(",").map((word): [string, string] => [word, thing])),
);
/** "icecream", "jet pack" and "skate board" all find their picture. */
const SQUASHED = new Map([...THINGS.keys()].map((name): [string, string] => [name.replace(/[ -]/g, ""), name]));

// Figures of speech, put plainly before anything looks for racers or things in
// them: nobody wants to see a tire when Kevin gets a flat one.
const PLAINLY: [RegExp, string][] = [
  // Backing a runner, which is what earns CALLED IT! on the podium. Money here is a bet, not a coin.
  [/\b(?:all )?(?:my|the smart|the) money(?:'s| is)? (?:on|goes on) (?:the )?(\w+)/g, "$1 wins"],
  [/\bi bet (?:you )?(?:the )?(\w+) (?:takes?|wins?|gets?) (?:it|this|the race|this one)\b/g, "$1 wins"],
  [/\b(?:i'm|im|i am) (?:backing|betting on|rooting for) (?:the )?(\w+)/g, "$1 wins"],
  [/\bmy (?:pick|bet|money) is (?:on )?(?:the )?(\w+)/g, "$1 wins"],
  [/\bcall(?:s|ed|ing)? it (?:a day|quits)\b/g, "gives up"],
  // Only as somebody's place: "overtakes the fourth runner" is still overtaking.
  [/\b(is|in|comes?(?: in)?|came(?: in)?|finish(?:es|ed)?|drops? to|dropped to|falls? to|fell to|down to) (?:the )?(?:fourth|fifth|sixth)(?: place)?\b|\b(?:fourth|fifth|sixth) place\b/g, "$1 at the back"],
  [/\b(?:(?:\d+|an?|one|two|three|four|five|six|seven|eight|nine|ten|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|million|and) )*(?:\d+ ?)?(?:mph|kph|kmph|kmh|km h|(?:miles?|kilomet(?:er|re)s?|kms?) (?:an|a|per) hour)\b/g, "fast"],
  [/\bu+h+ o+h+\b|\boh crumbs\b/g, "no"],
  [/\b(?:u+m+|u+h+|e+r+m*|h+m+|a+h+|oo*h+|wow|haha\w*|lol|you know|i mean|ladies and gentlemen|boys and girls|out of (?:nowhere|the blue)|i (?:can't|cannot|cant) believe(?: it)?)\b/g, " "],
  [/\b(?:really|very|absolutely|totally|completely|suddenly|just|literally|actually|basically|kind of|sort of|kinda|sorta|quite|extremely|incredibly|immediately|finally|definitely|somehow|unexpectedly|randomly|accidentally|secretly|now|again|instantly|please)\b/g, " "],
  [/(\b(?:is|are|was|gets?|getting|goes|'s)) (?:so|too|all)(?= )/g, "$1"],
  [/\bgo{2,}\b/g, "go"],
  [/\bneck and neck\b/g, "level"],
  [/\b(mac|horse) and (cheese|cart)\b/g, "$1 n $2"],
  [/\b(swap|switch)(?:s|es)? ((?:the )?\w+) and (?=\w)/g, "$1 $2 with "],
  [/\bbetween ((?:the )?\w+) and (?=\w)/g, "$1 with "],
  [/\braining cats and dogs\b/g, "raining"],
  [/\b(?:never|won't|wont|can't|cant|cannot|can not|couldn't|doesn't|don't|refuses to) (?:stops?|quits?) (?=\w+ing\b)/g, "keeps "],
  [/\b(?:never|won't|wont|can't|cant|cannot|doesn't|don't|isn't|is not|refuses to) (?:be stopped|stop(?:s|ping)?|quits?|giv(?:es?|ing) up|slow(?:s|ing)?(?: down)?)\b/g, "keeps going"],
  [/\b(?:won't|wont|will not|cannot|can't|cant|is not going to|isn't going to|will never) (?:finish|make it|win)\b/g, "gives up"],
  [/\b(?:won't|wont|will not) (?:budge|move)\b/g, "refuses to move"],
  [/\bwhy (?:doesn't|don't|won't|can't|isn't)\b/g, "why"],
  [/\b(?:leav(?:es?|ing)|left) (?:everyone|everybody|them all|them|the (?:rest|others|pack|field))(?: \w+)? (?:behind|in the dust|for dead|standing)\b/g, "takes the lead"],
  [/\b(?:overtak(?:es?|ing|en)|overtook|pass(?:es|ed|ing)?|beats?|(?:ahead|in front) of) (?:everyone|everybody|them all|all of them|the (?:rest|others|pack|field|lot))(?: else)?\b/g, "takes the lead"],
  [/\b(?:steals the show|takes the cake|by a (?:nose|mile|whisker|hair|head))\b/g, "wins"],
  [/\b(?:hits?|slams?(?: on)?|hit) the brakes?\b/g, "stops"],
  [/\b(?:hits?|steps? on|floors?) (?:the |it on the )?(?:gas|accelerator|pedal)\b|\bpedal to the metal\b/g, "speeds up"],
  [/\b(?:goes|go|going|went|runs|has|needs) to (?:go to )?(?:the )?(?:toilet|bathroom|loo)\b/g, "takes a bathroom break"],
  [/\b(?:goes|go|going|went) to bed\b/g, "falls asleep"],
  [/\b(beats?|knocks?|knocked|runs?|ran) ((?:the )?\w+) (up|over|out|down)\b/g, "$1 $3 $2"],
  [/\blook behind you\b/g, "look out"],
  [/^(?:(?:oh|no|and|but) )*wait\b(?! for)/g, " "],
  [/\bgets? on (\w+)(?:'s)? nerves\b/g, "annoys $1"],
  [/\b(?:isn't|is not|not|stops?) moving\b/g, "stops"],
  [/\b(?:nobody|no one) (?:moves?|runs?|goes|is) (?:faster|quicker) than ((?:the )?\w+)/g, "$1 speeds up"],
  // Only as the end of a phrase, so a "nobody moves like..." in the middle of a sentence leaves everyone running.
  [/\bnobody moves?(?: a muscle)?(?=\s*(?:[.,;:!?]|$))/g, "everyone stops"],
  [/\b(?:is|are) tied(?: with)?(?! (?:up|to)\b)/g, "level with"],
  [/\bnothing but\b/g, " "],
  [/\brock (?:and|n) roll\b|\brock music\b/g, "music"],
  [/\btraffic jam\b/g, "traffic"],
  [/\bbuttered\b/g, "covered in butter"],
  [/\bflat (?:tire|tyre|battery)\b/g, "flat"],
  [/\b(?:goes?|going|went) (?:bananas|ape)\b|\blos(?:es|t|ing) (?:(?:his|her|its|their) (?:marbles|mind|temper|cool|head)|the plot|it)\b|\bhas a cow\b/g, "goes crazy"],
  [/\b(?:chickens?|chickened) out\b/g, "panics"],
  [/\b(?:kicks?|kicked) the bucket\b/g, "dies"],
  [/\b(?:bites?|eats?|hits?) (?:the )?(?:dust|dirt|deck|ground|floor|pavement)\b|\bbutter side (?:down|up)\b/g, "falls over"],
  [/\b(?:cuts? the cheese|breaks? wind)\b/g, "farts"],
  [/\bleft the building\b/g, "disappeared"],
  [/\b(a|his|her|their|some) drinks?\b/g, "$1 soda"],
  [/(?<=[a-z](?:'s)? )(is|are|was) toast\b/g, "$1 done for"],
  [/\bt rex\b/g, "t-rex"],
];

// Predictions in the game's own words. They run once names are tidied up, and
// only for a runner, so "calling it quits" or "I bet on rain" back nobody.
const BACKED = "(?:the )?([a-z]+)";
const ENDS = "(?=\\s*(?:[.,;:!?]|$))";
const WIN_TAIL = "(?:for the win|to win(?: it| this(?: one)?| the race)?|ftw)";
const TO_WIN = `(?: ${WIN_TAIL})?`;
const SAYS_I = "(?:i'm|im|i am|i'll|ill|i will|i'd|i)";
const CALLING_IT = "call(?:ing|ed)? it";
const BACKING: [RegExp, "backs" | "drop"][] = [
  [new RegExp(`\\b(?:${SAYS_I} )?${CALLING_IT}(?: right| here)?\\s*[,.:;!?-]*\\s*(?:for |it's |its |it is )?${BACKED}${TO_WIN}${ENDS}`, "g"), "backs"],
  [new RegExp(`\\b([a-z]+)\\s*[,.:;!?-]*\\s*(?:${SAYS_I} )?${CALLING_IT}${ENDS}`, "g"), "backs"],
  [new RegExp(`\\b${SAYS_I} call(?:ing)? ${BACKED}${TO_WIN}${ENDS}`, "g"), "backs"],
  [new RegExp(`\\bcall(?:ing)? ${BACKED} ${WIN_TAIL}`, "g"), "backs"],
  [new RegExp(`\\b${SAYS_I} (?:bet(?:ting)?(?: on)?|pick(?:ing)?|predict(?:ing)?) ${BACKED}${TO_WIN}${ENDS}`, "g"), "backs"],
  [new RegExp(`\\bmy (?:bet|pick|prediction)(?:'s| is)?\\s*:?\\s*(?:on |for )?${BACKED}${TO_WIN}${ENDS}`, "g"), "backs"],
  [new RegExp(`\\b([a-z]+)(?:'s| is) my (?:bet|pick|prediction)${TO_WIN}${ENDS}`, "g"), "backs"],
  [new RegExp(`\\b${SAYS_I} (?:going with|go with|choose|choosing|vote for|voting for) ${BACKED}${TO_WIN}${ENDS}`, "g"), "backs"],
  // "Calling it!" with nobody named is excitement, not somebody taking a phone call.
  [new RegExp(`(?:^|(?<=[.,;:!?] ?))(?:${SAYS_I} )?${CALLING_IT}\\b[\\s,.:;!?-]*`, "g"), "drop"],
  // Last, so "I'm calling it, Crab takes it" has lost its lead-in by now.
  [new RegExp(`(?:^|(?<=[.,;:!?] ?))${BACKED} (?:takes it|ftw)${ENDS}`, "g"), "backs"],
];

function backing(text: string): string {
  for (const [re, does] of BACKING) {
    text = text.replace(re, (all: string, word?: string) => (does === "drop" ? "" : word !== undefined && racerCalled(word) !== undefined ? `${word} wins` : all));
  }
  return text.replace(/\s+/g, " ").trim();
}

// Entities become single private-use characters, so the verb patterns below
// can say "entity here" without caring what it was.
const ENTITY = "\uE000";

type Voice =
  | "hit" | "chase" | "eat" | "ride" | "tripOver" | "become" | "throw" | "wear" | "take" | "meet" | "carry" | "has" | "swap" | "hug" | "overtake"
  | "jumpOver" | "fight" | "love" | "undergo" | "dropIn";
const be = "(?:is|are|was|were|gets?|got|been|being|getting|has been|have been)";

/** Verbs that join two entities. Order matters: the first match claims the words. */
const RELATIONS: [Voice, RegExp][] = [
  ["become", /\b(?:turn(?:s|ed|ing)? (?:in)?to|becom(?:es?|ing)|became|transform(?:s|ed|ing)? (?:in)?to|morph(?:s|ed|ing)? (?:in)?to|evolv(?:es?|ed|ing) into|(?:has|have) always been|(?:is |are )?(?:disguised|dressed(?: up)?) (?:as|like)|dress(?:es)? (?:up )?(?:as|like)|(?:looks?|acts?|looking|acting) like|(?:pretends?|wants?) to be|thinks? (?:he|she|it)(?:'s| is)|identif(?:y|ies) as)\b/g],
  ["love", /\b(?:(?:fall(?:s|ing|en)?|fell|is|are) (?:madly |deeply |hopelessly )?in love(?: with)?|lov(?:es?|ed|ing)|propos(?:es?|ed|ing) to|fancies|has a crush on|flirt(?:s|ed|ing)? with)\b/g],
  ["overtake", /\b(?:overtak(?:es?|ing|en)|overtook|pass(?:es|ed|ing)?(?: by)?|fl(?:ies|ew|ying) past|(?:zoom|storm|cruis|race|speed|blast|run|whizz?|sail|go|walk|swoop|barg)(?:s|es|ed|ing)? (?:straight |right )?past|went past|sped past|ran past|(?:(?:is|gets?|got|goes|pulls?|pulled|pulling|moves?) )?(?:way |just )?(?:ahead|in front) of|beat(?:s|ing|en)?(?! up)|(?:tak(?:es?|ing)|steals?|snatches) the lead from|outruns?|wins? against|defeats?)\b/g],
  ["jumpOver", /\b(?:(?:jump|leap|hop|vault|fly|flie|climb)(?:s|ed|ing)? (?:right |straight |clean )?over|leapfrogs?|hurdl(?:es?|ed|ing))\b/g],
  ["tripOver", /\b(?:trip(?:s|ped|ping)? (?:over|on)|slip(?:s|ped|ping)? (?:\w+ )?(?:on|over)|slid(?:es?|ing) on|stumbl(?:es?|ed|ing) (?:over|on)|fall(?:s|ing|en)? (?:over|off)|fell (?:over|off)|(?:crash|run|smash|slam|bump|walk|bang|drive|ride|swerve|dive|plough|bash|fly|flie)(?:s|es|ed|d|ning|ing|med|ming)? (?:\w+ )?(?:into|through)|ran (?:\w+ )?into|drove into|step(?:s|ped|ping)? (?:on|in)|charg(?:es?|ed|ing) (?:at|into)|collid(?:es?|ed|ing) with|fall(?:s|ing|en)? (?:in|into|onto)|fell (?:in|into|onto))\b/g],
  ["swap", /\b(?:swap(?:s|ped|ping)?(?: places| positions| spots| bodies| heads)?(?: with)?|switch(?:es|ed|ing)?(?: places| positions| bodies)?(?: with)?|trad(?:es?|ed|ing) (?:places|bodies)(?: with)?)\b/g],
  ["chase", /\b(?:chas(?:es?|ed|ing)(?: after)?|hunt(?:s|ed|ing)?(?: down)?|pursu(?:es?|ed|ing)|stalk(?:s|ed|ing)?|follow(?:s|ed|ing)?|goes after|(?:run|runs|running|ran|hide|hides|hiding) (?:away )?from|flees?(?: from)?|escap(?:es?|ed|ing)(?: from)?|on (?:his|her|its|their) tail|(?:is |are )?(?:catch(?:es|ing)?|caught) up (?:to|with)|gain(?:s|ing)? on|clos(?:es|ing) in on|behind|(?:is |are )?level(?: with)?|rac(?:es?|ing) (?:against|with)|(?:is|are) after)\b/g],
  // Before "eat", so a bee that bites is after Kevin rather than having him for lunch.
  ["hit", /\b(?:peck(?:s|ed|ing)?(?: at)?|stings?|stung|attack(?:s|ed|ing)?|maul(?:s|ed|ing)?|bites?|biting|bitten|bit|scratch(?:es|ed|ing)?)\b/g],
  ["eat", /\b(?:eat(?:s|en|ing)?|ate|drink(?:s|ing)?|drank|munch(?:es|ed|ing)?(?: on)?|devour(?:s|ed|ing)?|swallow(?:s|ed|ing)?|gobbl(?:es?|ed|ing)(?: up| down)?|snack(?:s|ed|ing)? on|sip(?:s|ped|ping)?|chug(?:s|ged|ging)?|down(?:s|ed) a|stop(?:s|ped|ping)? for|nibbl(?:es?|ed|ing)(?: on)?|chew(?:s|ed|ing)?(?: on)?|scoff(?:s|ed|ing)?|inhal(?:es?|ed|ing)|lick(?:s|ed|ing)?|tast(?:es?|ed|ing)|consum(?:es?|ed|ing)|slurp(?:s|ed|ing)?)\b/g],
  ["throw", /\b(?:throw(?:s|n|ing)?|threw|hurl(?:s|ed|ing)?|lob(?:s|bed|bing)?|chuck(?:s|ed|ing)?|toss(?:es|ed|ing)?|fling(?:s|ing)?|flung|launch(?:es|ed|ing)?|fir(?:es?|ed|ing)(?= )|shoot(?:s|ing)?|shot|pelt(?:s|ed|ing)?|sling(?:s|ing)?|slung|spit(?:s|ting)?|pour(?:s|ed|ing)?|dump(?:s|ed|ing)?|yeet(?:s|ed|ing)?)\b/g],
  ["carry", /\b(?:hold(?:s|ing)?(?! hands)|held(?! hands)|carr(?:ies|y|ied|ying)|wav(?:es?|ed|ing)|swing(?:s|ing)?|juggl(?:es?|ed|ing)|pet(?:s|ting)?|pull(?:s|ed|ing)? out|whips? out|play(?:s|ed|ing)?(?: with| on)?|us(?:es?|ed|ing)|balanc(?:es?|ed|ing)|(?<!a )lift(?:s|ed|ing)?|drag(?:s|ged|ging)?|lays?|laid|mak(?:es?|ing)|made|builds?|built|bak(?:es?|ed|ing))\b/g],
  ["ride", /\b(?:rid(?:es?|ing|den)(?: on| in)?|rode(?: on| in)?|driv(?:es?|ing|en)|drove|(?:hop|jump|leap|climb)(?:s|t|ed|ing|ped|ping)? (?:on|in|aboard)(?:to)?|(?:get|gets|getting|got|sits?|sat|sitting|stands?|standing|is|are|was) (?:on top of|inside|on|in|onto|into)(?= (?:(?:an?|the|his|her|its|their|my|some) )?(?:\w+ )?\uE000)|board(?:s|ed|ing)?|hijack(?:s|ed|ing)?|mount(?:s|ed|ing)?|pilot(?:s|ed|ing)?|steer(?:s|ed|ing)?|fl(?:ies|y|ew|ying) (?:an?|the|his|her|in an?|on an?|in the|on the)(?= (?:\w+ )?\uE000)|piggybacks?(?: on)?|(?:gets?|got|takes?|took|hitch(?:es|ed)?) a (?:lift|ride) (?:from|on|with|in)|surf(?:s|ed|ing)?(?: on)?|(?:takes?|took) (?:an?|the)(?= (?:\w+ )?\uE000))\b/g],
  ["wear", /\b(?:wear(?:s|ing)?|wore|put(?:s|ting)? on|tr(?:ies|y|ied) on|dress(?:es|ed) in)\b/g],
  ["hug", /\b(?:hug(?:s|ged|ging)?|cuddl(?:es?|ed|ing)(?: with)?|kiss(?:es|ed|ing)?|high.?fiv(?:es?|ed|ing)|holds? hands(?: with)?|embrac(?:es?|ed|ing)|(?:gets? |getting |got )?marr(?:ies|y|ied|ying)(?: to)?|danc(?:es?|ing) with(?= (?:the )?\uE000)|befriends?|shakes? hands(?: with)?|tickl(?:es?|ed|ing)|comforts?|rescues?|sav(?:es?|ed|ing)|help(?:s|ed|ing)?|thanks?)\b/g],
  ["fight", /\b(?:fight(?:s|ing)?(?: with| against)?|fought(?: with)?|wrestl(?:es?|ed|ing)(?: with)?|battl(?:es?|ed|ing)(?: with)?|brawl(?:s|ed|ing)?(?: with)?|argu(?:es?|ed|ing)(?: with)?|duel(?:s|led|ling)?(?: with)?|box(?:es|ed|ing)? with|(?:has|have|having|starts?|in|into) an? (?:\w+ )?(?:fight|argument|brawl|duel|battle)(?: with)?|(?:yell|shout|scream|laugh)(?:s|ed|ing)? at|insult(?:s|ed|ing)?|mock(?:s|ed|ing)?|scold(?:s|ed|ing)?|bull(?:ies|ied|ying)|hat(?:es?|ed|ing)|annoy(?:s|ed|ing)?|teas(?:es?|ed|ing)|challeng(?:es?|ed|ing)|versus|vs)\b/g],
  ["hit", /\b(?:(?:land|fall|drop|crash|sit|rain|stomp|step|collaps|tumbl|plummet|poop|poo|pee|sneeze|stamp|splat)(?:s|es|ed|e|ing|ping|ped|ting)? (?:(?:right|straight|directly|down|out|from|of|the|sky|sit|heavily|hard|all) )*(?:on|onto|upon|over)(?: top of)?|(?:fell|fallen|sat) (?:(?:right|straight|directly|down|out|from|of|the|sky) )*(?:on|onto|upon)(?: top of)?|hit(?:s|ting)?|struck|demolish(?:es|ed|ing)?|wreck(?:s|ed|ing)?|crush(?:es|ed|ing)?|squash(?:es|ed|ing)?|flatten(?:s|ed|ing)?|squish(?:es|ed|ing)?|run(?:s|ning)? over|ran over|knock(?:s|ed|ing)?(?: (?:over|down|out))?|kick(?:s|ed|ing)?|punch(?:es|ed|ing)?|slap(?:s|ped|ping)?|smack(?:s|ed|ing)?|push(?:es|ed|ing)?|shov(?:es?|ed|ing)|tackl(?:es?|ed|ing)|whack(?:s|ed|ing)?|wallop(?:s|ed|ing)?|bonk(?:s|ed|ing)?|smash(?:es|ed|ing)?|elbow(?:s|ed|ing)?|bump(?:s|ed|ing)?|tripp?(?:s|ed|ing)?|bowl(?:s|ed) over|body.?slam(?:s|med)?|bull?doz(?:es?|ed|ing)|karate.?chop(?:s|ped)?|clobber(?:s|ed|ing)?|beat(?:s|ing|en)? up|pinch(?:es|ed|ing)?|pok(?:es?|ed|ing)|headbutt(?:s|ed|ing)?|head butts?|kill(?:s|ed|ing)?|murder(?:s|ed)?|destroy(?:s|ed|ing)?|robs?|robbed|mugs|tas(?:es?|ed|ing)|spank(?:s|ed|ing)?|sabotag(?:es?|ed|ing))\b/g],
  ["take", /\b(?:grab(?:s|bed|bing)?|pick(?:s|ed|ing)? up|receiv(?:es?|ed|ing)|buy(?:s|ing)?|bought|steal(?:s|ing)?|stole|stolen|collect(?:s|ed|ing)?|win(?:s|ning)?|won(?!')|borrow(?:s|ed|ing)?|rent(?:s|ed|ing)?|order(?:s|ed|ing)?|unleash(?:es|ed)?|summon(?:s|ed|ing)?|brings?|brought|equips?|inherits?|catch(?:es)?|caught(?! (?:in|on|up)\b)|smell(?:s|ing)?|adopt(?:s|ed)?|snatch(?:es|ed)?|given|grows?|grew|(?:takes?|took|taking)(?= (?:(?:an?|the|some|his|her|its|their|all the) )?(?:\w+ )?\uE000))\b/g],
  ["meet", /\b(?:find(?:s|ing)?|found|discover(?:s|ed|ing)?|meets?|met|sees?|spot(?:s|ted)?|encounters?)\b/g],
  ["undergo", /\b\w+ed(?= (?:\w+ )?by\b)/g],
  ["has", /\b(?:has|have|had|gets?|got|with|need(?:s|ed)?|wants?)\b/g],
  ["dropIn", /\b(?:appear(?:s|ed|ing)?|show(?:s|ed|ing)? up|arriv(?:es?|ed|ing)|drop(?:s|ped|ping)?(?: in| down)?|fall(?:s|ing)? from the sky|lands?|landed|spawn(?:s|ed|ing)?|is on the track|on the (?:track|road|course)|(?:in|blocks?|blocking) the way|here comes?|there(?:'s| is| are)|look out|watch out(?: for)?|enters?|joins?|rolls? (?:in|onto|across))\b/g],
];
/** "Gets", "with" and "somethinged by" say very little: a plainer verb in the same breath wins over these. */
const VAGUE = new Set<Voice>(["undergo", "has", "dropIn"]);
/** Things two racers do to each other, so "Moose and Crab hug" is one event. */
const MUTUAL = new Set<Voice>(["swap", "hug", "fight", "love", "chase"]);

/** One-racer effects. Order matters here too. */
const SELF: [EffectId, RegExp][] = [
  ["ufo", /\b(?:abduct\w*|beamed up|aliens? (?:take|takes|took|steal|steals|kidnap|grab)\w*|(?:taken|kidnapped|stolen|grabbed|snatched|captured) by (?:the |some |an? )?(?:aliens?|ufos?|martians?)|ufos?|aliens|martians?)\b/g],
  ["love", /\b(?:(?:falls?|fell|falling) (?:madly |deeply |head over heels )?in love|in love|lovestruck|smitten)\b/g],
  ["sleep", /\b(?:(?:falls?|fell|falling|fast|goes to|go to|went to|gone to|puts?|put) (?:\uE000 )?(?:to )?(?:asleep|sleep|bed)|asleep|sleep(?:s|ing|y)?|slept|nap(?:s|ping)?|tak(?:es?|ing) a (?:quick |little |power |long )?(?:nap|snooze|rest|break)|snooz\w*|snor(?:e|es|ed|ing)|doz(?:es?|ed|ing)(?: off)?|nods? off|pass(?:es|ed) out|faints?|fainted|lies down|lie down|in a coma|(?:day)?dream(?:s|ing))\b/g],
  ["hole", /\b(?:(?:falls?|fell|falling|drops?|disappears?|vanish\w*|tumbles?|jumps?|goes|sucked) (?:down|into|through|in) (?:an? |the )?(?:big |huge |massive |giant |deep |open )?(?:black )?(?:hole|manhole|trapdoor|trap door|sewer|pit|ditch|well|portal|drain|abyss|void|canyon|river|lake|ocean|sea|water|swimming pool|pool|lava)|off (?:an? |the )(?:cliff|bridge|edge|building|roof|mountain)|(?:in|into) (?:the |an? )(?:ocean|sea|river|lake|swimming pool|abyss|void)|digs? an? (?:\w+ )?hole|hole (?:in|opens|appears)|trap ?door|manhole|sinkhole|swallowed by the (?:ground|earth)|drown(?:s|ed|ing)?)\b/g],
  ["spin", /\b(?:barrel roll|backflip\w*|back flips?|front ?flip\w*|kick ?flips?|somersault\w*|cartwheel\w*)\b/g],
  ["backwards", /\b(?:(?:the )?wrong (?:way|direction|turn)|backwards?|in reverse|revers(?:es?|ed|ing)|u.?turn|turn(?:s|ing)? (?:around|back)|turned (?:around|back)|moonwalk\w*|retreat\w*|go(?:es|ing) back|runs? back|go(?:es|ing)? home)\b/g],
  ["phone", /\b(?:(?:takes?|taking|gets?|answers?|on|checks?|makes?|checking|looks? at|looking at) (?:an? |the |his |her |its |their )?(?:phone(?: call)?|call|selfie|text|email|e.?mails?|texts|instagram|tiktok|twitter|voicemail|zoom call|meeting)|selfies?|phone call|texting|scroll(?:s|ing)|emails?|stuck in a meeting|meeting|call(?:s|ed|ing)(?: up)?|phones?|phoning|call \uE000)(?!\w)/g],
  ["tired", /\b(?:flat|runs? out of|ran out of)\b/g],
  ["celebrate", /\b(?:(?:wins?|won) (?:the )?(?:lottery|jackpot|an award|a prize)|gets? rich|celebrat\w*)\b/g],
  ["dropback", /\b(?:(?:falls?|fell|falling|drops?|dropped|dropping|slips?|lag\w*) (?:way |right |far |further )?(?:behind|back)|(?:in|into|to) (?:dead )?last(?: place)?|dead last|last(?: place)?|los(?:es|ing|e)(?: the race| badly| again)?(?! (?:his|her|its|their|an?|the|weight)\b)|lag(?:s|ging|gy)|fad(?:es?|ing)(?! away)|trailing|trails(?! (?:of|fire|a|the)\b)|brings? up the rear|losers?|gives? up|quits?|gave up|disqualified|out of the race|eliminated|goes nowhere|in the back|at the back)\b/g],
  ["lead", /\b(?:(?:takes?|took|taking|into|in|grabs?|steals?|regains?|retakes|snatch\w*|have|has|goes? (?:in)?to) the lead|(?:takes?|taking|took) over|in front|(?:in|into|to|takes?|took|gets?|comes?) (?:the )?(?:front|first(?: place)?|pole position)|first place|number one|the (?:winner|leader|front ?runner)|crosses (?:the )?(?:finish(?: line)?|line)|crossed the (?:finish )?line|finish(?:es|ed) (?:first|the race)|wins?(?: the race| it(?: all)?)?|winning|won(?!')|victory|victorious|comes? (?:from behind|back)|come ?back|pull(?:s|ing)? (?:ahead|away|clear|in front)|(?:edg|inch|nos)(?:es|ing) (?:ahead|in front|clear)|creep(?:s|ing) (?:ahead|in front)|goes ahead|leads?|leading|(?:has |have )?done it|did it|champion)\b/g],
  ["fire", /\b(?:(?:on|catch(?:es)?|caught|set on|sets?) fire|fire|flam(?:es?|ing)|burn(?:s|ing|t)?|ablaze|combusts?|combusting|ignit\w*|roast\w*|cooked|melt(?:s|ed|ing)?|boil(?:s|ed|ing)?)\b/g],
  ["explode", /\b(?:explo(?:des?|ded|ding|sion|sions)|bl(?:ows?|ew|own) (?:\uE000 )?up|detonat\w*|kaboom|boom|erupts?|(?:goes|go|went) off|bombs?|nukes?|nuked|dynamite|tnt|grenades?|missiles?|pops?(?! (?:out|up|in|over)\b))\b/g],
  ["zap", /\b(?:(?:struck|hit|zapped|fried) by (?:a (?:bolt of )?)?lightning|lightning (?:strikes?|hits?|bolt)|electrocut\w*|zap(?:s|ped)?|taser(?:s|ed))\b/g],
  ["freeze", /\b(?:fr(?:eezes?|oze|ozen|eezing)(?: solid)?|block of ice|(?:turns? (?:in)?to|into) (?:ice|stone|gold|a statue)|iced|petrified|frostbite)\b/g],
  ["teleport", /\b(?:teleport\w*|warps?|warped|time.?travel\w*|vanish(?:es|ed|ing)?|disappear(?:s|ed|ing)?|quantum leaps?|through a (?:portal|wormhole)|portal|respawn\w*)\b/g],
  ["ghost", /\b(?:invisible|invisibility|transparent|see.?through|fades? away|ghostly)\b/g],
  ["giant", /(?:\uE000|\b(?:turns?|becomes?|grows?|goes|gets?|got|getting|is|are|was|suddenly|grew)) (?:(?:into )?an? (?=\w+$)|as )?(?:giant|huge|massive|enormous|gigantic|big|bigger|colossal|humongous|ginormous|tall|fat|long)\b|\b(?:(?:grow(?:s|ing)?|grew)(?! (?:an?|his|her|some|wings)\b)|bigger|(?:twice|times) as (?:big|tall|large)|(?:\d{2,}|[3-9]|ten|twenty|fifty|hundred|thousand|million) (?:feet|foot|metres?|meters?|stor(?:e?y|ies)|miles?) (?:tall|long|wide|high)|gigantic|supersi[sz]ed?|inflat\w*|swells?|(?:giant|huge|massive) \uE000)(?!\w)/g],
  ["tiny", /(?:\uE000|\b(?:turns?|becomes?|goes|gets?|got|getting|is|are|was|suddenly)) (?:(?:into )?an? (?=\w+$)|as )?(?:tiny|small|smaller|miniature|microscopic|little|teeny|short)\b|\b(?:shr(?:inks?|ank|unk|inking)|smaller|(?:half|times) as (?:big|tall|large)|minuscule|itty.?bitty|tiny \uE000)(?!\w)/g],
  ["clone", /\b(?:clon(?:es?|ed|ing)|multipl(?:y|ies|ied)|duplicat\w*|splits? (?:in|into) (?:two|three|half)|copies (?:him|her|it)self|(?:two|three|four|five|six|ten|hundred|thousand|million|\d+|another|army of|lots of|more) \uE000)(?!\w)/g],
  ["fart", /\b(?:fart(?:s|ed|ing)?|passes gas|toots?|burp(?:s|ed|ing)?|belch\w*|gassy|parps?|poop(?:s|ed|ing|y)?|poos?|pooing|stink\w*|smell(?:s|ed|ing|y)?(?! (?:the|an?|some|his|her)\b)|diarrh\w*)\b/g],
  ["cry", /\b(?:cr(?:ies|y|ied|ying)|sob(?:s|bed|bing)?|weep(?:s|ing)?|wept|tears?|heartbroken|sad|depressed|emotional|upset|has a breakdown|existential crisis|midlife crisis|sulk\w*|los(?:es|t) (?:his|her|its|their)|divorced?|bankrupt\w*|dumped|lonely)\b/g],
  ["stop", /\b(?:stop(?:s|ped|ping)?(?: dead| moving)?|halts?|pauses?|paused|stands? still|red light|waits?|waiting|refuses? to (?:move|run|race)|ties? (?:his|her|its|their) shoe\w*|toilet break|bathroom break|pee|wee|sits? down|sat down)\b/g],
  ["stuck", /\b(?:(?:gets? |got |is )?stuck(?: in \w+(?: \w+)?)?|mud(?:dy)?|quicksand|trapped|sink(?:s|ing)|sank|swamp|bogged down|gets? lost in|tangled(?: up)?|traffic|arrest(?:s|ed)?|jail(?:ed)?|prison|handcuff\w*|glued?|tied up|caught (?:in|on) (?:an? |the |some )?(?!\w*(?:storm|rain|snow|blizzard|tornado|hurricane)))\b/g],
  ["dizzy", /\b(?:dizzy|confus(?:es?|ed|ing|ion)|lost|drunk|tipsy|wobbl\w*|bewildered|disoriented|hallucinat\w*|goes cross.?eyed|forg(?:ets?|ot)(?: where| how| what| why)?(?: \w+){0,4}|gets? distracted|distracted|hypnoti[sz]e[sd]?|vomit\w*|pukes?|throws up|(?:feels?|is|gets?) sick|cast(?:s|ing)? a spell on)\b/g],
  ["tired", /\b(?:tired|exhausted|out of (?:breath|energy|steam|puff|gas|fuel)|slow(?:s|ed|ing|er|ly|est)?(?: down)?|knackered|puffed|struggl\w*|limp(?:s|ed|ing)?|crawl(?:s|ed|ing)?|cramp(?:s|ing)?|(?:hurts?|pulls?|pulled|twists?|twisted|sprains?) (?:his|her|its|their|an?)(?: \w+)?|too old for this|sweat\w*|br(?:eaks?|oke) down)\b/g],
  ["dance", /\b(?:danc(?:es?|ed|ing)|boogies?|breakdanc\w*|twerk\w*|floss(?:es|ing)?|dab(?:s|bed|bing)?|conga|do(?:es)? (?:the |an? )(?:macarena|worm|robot|floss|splits|little dance|dance)|shows? off|showing off|groov\w*|busts? a move|does (?:a |some )?(?:ballet|yoga))\b/g],
  ["sing", /\b(?:sing(?:s|ing)?|sang|karaoke|raps|rapping|hums?|humming|bursts? into song|yodel\w*|serenad\w*|whistl(?:es|ing))\b/g],
  ["spin", /\b(?:spin(?:s|ning)?(?: out)?|spun(?: out)?|twirl\w*|flips?|flipped|pirouett\w*|drift(?:s|ed|ing)?|skid(?:s|ded|ding)?|slid(?:es?|ing)|roll(?:s|ed|ing)?|wheelie)\b/g],
  ["celebrate", /\b(?:cheers?|cheering|waves?(?: at| to)?(?: the crowd)?|happy|thrilled|delighted|bows?|takes? a bow|blows? kisses|laugh\w*|giggl\w*|poses?|high five\w*|clap\w*)\b/g],
  ["angry", /\b(?:angry|furious|mad|rag(?:es?|ing)|fuming|livid|tantrum|goes? (?:berserk|crazy|mental|nuts|wild|ballistic|feral|super saiyan)|snaps?|storms? off|revenge|hulks? out|annoyed|grumpy)\b/g],
  ["scared", /\b(?:scar(?:ed|es|y|ing)|panic(?:s|ked|king)?|terrified|frightened|scream(?:s|ed|ing)?|shriek\w*|freaks? out|freaking out|runs? for (?:his|her|its|their) lives?|runs? for (?:his|her|its|their) life|sees? a ghost|haunted|paranoid|spooked|startled|hides?|hiding|embarrass\w*)\b/g],
  ["fly", /\b(?:fl(?:ys?|ies|ew|ying)(?! (?:straight |right )?into (?:an? |the )(?!sky|air|sun|clouds))(?: away| off| high| through the air)?|(?:takes?|took|taking) off(?! (?:his|her|its|their|the|an?)\b)|blown (?:away|off)|wings|parachut(?:es|ing)|soar(?:s|ed|ing)?|levitat\w*|airborne|lifts? off|blasts? off|glid(?:es?|ing)|float(?:s|ed|ing)?|(?:in|into) (?:space|orbit|the (?:sky|air|clouds|stratosphere|sun))|to (?:space|mars|the (?:moon|sun)))\b/g],
  ["jump", /\b(?:jump(?:s|ed|ing)?|leap(?:s|t|ed|ing)?|hop(?:s|ped|ping)?|bounc(?:es?|ed|ing)|vault(?:s|ed|ing)?|hurdl(?:es|ed|ing)|skips?|skipping|pops? (?:out|up))\b/g],
  ["boost", /\b(?:speed(?:s|ing)?(?: up)?|sped(?: up)?|sprint(?:s|ed|ing)?|accelerat\w*|fast(?:er|est)?|quick(?:er|ly)?|zoom(?:s|ed|ing)?|bolt(?:s|ed|ing)?|dash(?:es|ed|ing)?|rac(?:es?|ing) (?:ahead|forward|off)|charg(?:es?|ed|ing)?(?: ahead| forward)?|clos(?:es|ing) the gap|mak(?:es|ing) up ground|turbo\w*|nitro\w*|boost\w*|rockets? (?:ahead|forward|off|away)|catch(?:es|ing)? up|caught up|second wind|super ?(?:speed|powers?|strength)|lightning speed|runs? (?:like|so)(?: \w+)*|steroids|pumped up|surges?|surging|adrenaline|goes? for it|gallop\w*|kicks? it up|hulk|on the loose|is loose|breaks? free|drinks? (?:an? |some |the |his |her )?(?:\w+ )?(?:water|potion))\b/g],
  ["trip", /\b(?:trip(?:s|ped|ping)?(?: up)?|stumbl\w*|slip(?:s|ped|ping)?|fall(?:s|ing|en)?(?: over| flat| down| off)?|fell(?: over| flat| down| off)?|faceplant\w*|face.?plant\w*|tumbl\w*|wip(?:es?|ed) out|collaps\w*|crash(?:es|ed|ing)?|topples?|toppled|goes down|going down|went down|goes flying|knocked (?:out|over|down)|(?:breaks?|broke) (?:his|her|its|the|an?) \w+|injur\w*|accident|dies?|died|dead|kill(?:s|ed)?|is down|down goes|done for|stubs? (?:his|her|its) toe|splat\w*|heart attack|hospital|(?:runs?|ran|walks?|smash\w*|slam\w*|bumps?|fl(?:ys?|ies|ew|ying)) into|hits? (?:an? |the )(?:brick )?(?:wall|barrier|pole|pothole|window))\b/g],
];
/** Verbs that act on whoever is named right after them: "Grandma freezes Kevin" freezes Kevin. */
const DONE_TO = new Set<EffectId>(["ufo", "explode", "freeze", "zap", "clone", "teleport", "tiny", "fire", "scared", "trip", "dizzy", "boost", "stuck", "stop", "sleep", "tired"]);

/** Last resorts, only for a racer named in the same clause: what the words roughly add up to. */
const ROUGHLY: [EffectId, RegExp][] = [
  ["lead", /\b(?:cheat(?:s|ed|ing)?|hack(?:s|ed|ing)?|first)\b/g],
  ["teleport", /\b(?:nowhere|gone|missing)\b/g],
  ["boost", /^(?:go|run|move|hurry|quick|come on|let's go|get up|wake up|faster|give it)\b|\b(?:runs?|running|ran|rac(?:es?|ing)|go(?: go)*$|going strong|keeps? going|here comes?|there goes|you (?:can|got)|on the (?:outside|inside|move)|coming (?:through|in|up)|cuts through|is coming|gets? up|got up|(?<!\ba )(?:second|third)(?: place)?|hurries|rush(?:es|ing)?|awake|wakes? up|short ?cut)\b/g],
  ["cry", /\b(?:worst|terrible|awful|bad|rubbish|sucks?|fired|poor|unlucky|broke|soggy|disappointed|jealous|boring|bored|ugly|baby|no friends)\b/g],
  ["celebrate", /\b(?:hi|hello|hey|promoted|best|awesome|amazing|cool|great|brilliant|cute|beautiful|handsome|favou?rite|legend|hero|good|nice|like|love|fantastic|incredible|perfect|excellent|well done|congrat\w*|birthday|smil\w*|excited|proud|hooray|yay|rooting for|choose|vote for|team|rich|famous)\b/g],
  ["dizzy", /\b(?:stupid|dumb|silly|idiot|weird|strange|crazy|sideways|all over the place|zig.?zag\w*|where)\b/g],
  ["tired", /\b(?:walk(?:s|ing|ed)?|strolls?|old|lazy|hungry|thirsty|weak|heavy)\b/g],
  ["stop", /\b(?:sit(?:s|ting)?|sat|stand(?:s|ing)?|parks?|rest(?:s|ing)?|toilet|bathroom|shower|afk)\b/g],
  ["angry", /\b(?:evil|mean|gym|work(?:s|ing)? out|roars?|growls?|strong)\b/g],
  ["jump", /\b(?:sneez\w*|hiccup\w*)\b/g],
  ["scared", /\b(?:late|help|nervous|worried|shiver\w*|cold|shy|look out|watch out)\b/g],
  ["spin", /\b(?:turns?|turning)\b/g],
  // "Oh no, Grandma!" Last, so anything plainer said in the same breath wins.
  ["scared", /\b(?:no+(?! (?:one|idea|hurry|problem|doubt|wonder|matter)\b)|dear|ouch|oops|whoops|yikes|trouble|disaster|heartbreak|nightmare|game over|rip)\b/g],
];
const CHEER = /^(?:and )?(?:(?:\uE000(?: are)?|we're|we are) off|off (?:they|\uE000) go|go(?: go)*|let's go|come on|hurry up|faster|run|ready go|start|move it)$/;

/** Hobbies, and the thing that makes them readable from across a room. */
const DOING: [RegExp, "ride" | "hold" | "wear", string][] = [
  [/\b(?:cooks?|cooking)\b/, "hold", "frying pan"], [/\bknit\w*/, "wear", "scarf"], [/\bfishing\b/, "hold", "fishing rod"], [/\bread(?:s|ing)\b/, "hold", "book"],
  [/\b(?:hoovering|vacuum(?:s|ing)|cleaning)\b/, "hold", "broom"], [/\bpaint(?:s|ing)\b/, "hold", "paintbrush"], [/\bgolf(?:s|ing)?\b/, "hold", "golf ball"], [/\bcamping\b/, "hold", "tent"],
  [/\b(?:roller )?skat(?:es|ing)\b/, "ride", "roller skates"], [/\bskateboarding\b/, "ride", "skateboard"], [/\b(?:cycl(?:es|ing)|biking)\b/, "ride", "bicycle"], [/\b(?:skis|skiing)\b/, "ride", "skis"],
  [/\bsurf(?:s|ing)\b/, "ride", "surfboard"], [/\b(?:drives|driving)\b/, "ride", "car"], [/\b(?:sails|sailing)\b/, "ride", "sailboat"], [/\bshopping\b/, "ride", "shopping cart"],
];

/** Scenery with its own subject, so it can't be mistaken for something a racer does. */
const SCENES: [EffectId, RegExp][] = [
  ["clear", /\b(?:(?:stops?|stopped) (?:raining|snowing|the (?:rain|snow|storm))|no (?:more )?(?:rain|snow|storms?|fog|wind|lightning|thunder)\b|(?:rain|snow|storm|fog)(?:ing)? (?:stops|ends|clears|passes)|sky clears|back to normal|(?:turn|switch)(?:s|es|ed)? on the lights|lights (?:are |come |go )?(?:back )?on|sun (?:comes? (?:out|up)|is (?:out|shining)|shines|rises))\b/g],
  ["lowgravity", /\b(?:(?:low|no|zero|anti|less|without|moon) ?-?gravity|zero g|gravity (?:turns? off|is off|off|stops?|fails?|disappears?|is gone|switches off|(?:is |was |gets )?(?:turned|switched) off)|(?:turn|switch)(?:s|es|ed)? (?:off )?(?:the )?gravity(?: off)?|on the moon|weightless)\b/g],
  ["slowmo", /\b(?:slow?.?mo(?:tion)?|in slow motion|time (?:slows?(?: down)?|stops?|freezes?|stands still)|(?:stops?|slow|freeze) (?:down )?time|bullet time)\b/g],
  ["lava", /\b(?:(?:the )?(?:floor|ground|track|road) (?:is|turns? (?:in)?to|becomes?) (?:hot |made of )?(?:lava|fire)|(?:floor|ground|track|road) is on fire|lava|molten)\b/g],
  ["snow", /\b(?:(?:track|floor|ground|road|everything) (?:is |turns? |becomes? |freezes? |gets )?(?:\w+ ){0,2}(?:ice|icy|frozen|freezes|over|slippery|slippy)|it(?:'s|s| is| gets) (?:freezing|cold|chilly|christmas|slippery|slippy)|oil (?:spill|slick)|oil on the (?:track|road|floor|ground))\b/g],
  ["earthquake", /\b(?:earth ?quakes?|quake|(?:the )?(?:ground|track|road|earth|floor) (?:shakes?|is shaking|starts? shaking|trembles?|opens? up|opens?|splits?|cracks?|breaks?|collapses?|falls apart|explodes?|crumbles?|disappears?)|stampede|avalanche|tremors?)\b/g],
  ["confetti", /\b(?:(?:the )?(?:crowd|audience|fans|spectators) (?:(?:is|are|goes|go|going|starts?) )*(?:wild|crazy|nuts|mad|mental|roars?|cheer\w*|erupts?|clap\w*|screams?|screaming|loves? it|on (?:its|their) feet)|standing ovation|mexican wave|applause)\b/g],
  ["night", /\b(?:(?:turn|switch)(?:s|es|ed)? (?:off )?(?:the |all the )?lights(?: off| out)?|lights? (?:go |goes |went |are |is )?(?:out|off)|sun (?:goes down|sets|goes out|disappears))\b/g],
];
const WEATHER: [EffectId, RegExp][] = [
  ["storm", /\b(?:thunder\w*|lightning|(?<!(?:snow|hail) )(?:rain|sand|dust|wind)?storms?(?! (?:off|ahead|past|into|out|away|through)\b)|hurricanes?|tornado(?:e?s)?|twister|cyclones?|typhoons?|tempest)\b/g],
  ["snow", /\b(?:(?:snow|hail) ?storms?|snow(?:s|ing|ed|y)?|blizzard|hail(?:s|ing)?|winter|ice(?: age)?|icy|christmas)\b/g],
  ["rain", /\b(?:rain(?:s|ing|ed|y)?|pour(?:s|ing) (?:down|with rain)|downpour|monsoon|wet|flood(?:s|ed|ing)?|drizzl\w*|bucketing down|umbrellas|tsunami|tidal wave)\b/g],
  ["night", /\b(?:night(?:time|fall)?|midnight|(?:gets?|goes|turns?|it's|is|getting|make it|all) dark|darkness|sunset|eclipse|blackout|power cut)\b/g],
  ["disco", /\b(?:disco|party time|it's a party|rave|nightclub|drops? the (?:beat|bass)|dj|dance ?floor|party|(?:play|turn up|start) (?:some |the )?music|music (?:starts|plays))\b/g],
  ["wind", /(?<!second )\b(?:tail ?wind|wind(?:s|y)?(?: picks up)?|gusts?|gale|breeze)\b/g],
  ["fog", /\b(?:fog(?:gy)?|mist(?:y)?|smog|cloudy|overcast|clouds? (?:roll|descend)\w*|can't see (?:a thing|anything))\b/g],
  ["confetti", /\b(?:confetti|fireworks|streamers)\b/g],
  ["earthquake", /\brumbl\w*\b/g],
  ["clear", /\b(?:sun(?:ny|shine)?|(?:clear|blue) sk(?:y|ies)|daytime|daylight|sunrise|morning|heat ?wave|it(?:'s|s| is| gets) (?:hot|boiling|scorching|roasting|baking|sweltering)|(?:it's|it is|what) an? (?:lovely|beautiful|nice|sunny|gorgeous|glorious) day)\b/g],
];

const EVERYONE_WORDS = /\b(?:everyone(?: else)?|everybody(?: else)?|every single one|all of them|they all|them all|all the (?:racers|animals|runners|players)|all racers|all six|the (?:whole |entire )?(?:pack|field|lot|racers|runners|group|gang|others)|the whole race|(?:all|each) of (?:them|you)|nobody is safe|(?<=^|make )all(?= (?:fall|trip|jump|danc|stop|explod|fly|run|sleep|get))|everything(?= (?:explod|blows|catches|burns|is on fire|freezes))|the (?:whole )?(?:world|sun|planet|universe|stadium|moon)(?= (?:explod|blows|catches|burns|is on fire)))(?!\w)/g;
const LEADER_WORDS = /\b(?:the leader|the front ?runner|(?:whoever|whoever's|the one|the guy|the racer|the runner) (?:is )?(?:winning|leading|wins|first|in (?:the lead|front|first(?: place)?))|the first one|first place|the winner|number one|some(?:one|body)(?= (?!is\b|was\b|has\b)\w+s\b))\b/g;
const LAST_WORDS = /\b(?:the last (?:one|racer|guy)|the slowest(?: one| racer)?|the (?:one|racer|runner|guy) (?:at the back|in last(?: place)?)|whoever(?:'s| is) (?:last|losing|at the back|in last(?: place)?)|last place|the loser|the back ?marker|dead last)\b/g;
/** "Kevin is the winner" says where Kevin is. It doesn't bring in a second racer. */
const PLACING = /\b(?:is|are|was|be|becomes?|as|in|into|for|to|takes?|took|wins?|grabs?|gets?|gains?|finish(?:es|ed)?)(?: in)? $/;
const PRONOUN = /\b(?:(?:he|she|they)(?:'(?:s|re|ll|d|ve))?|him|her|it(?!')|them|himself|herself|itself)\b/g;
/** "Her" in "her handbag" belongs to the handbag. */
const OBJECT_HER = /^her(?= ?$| (?:in|on|with|by|at|to|up|down|off|over|out|from|into|back|away|an?|the)\b)/;
const IT_IDIOM = /\b(?:goes? for|going for|mak(?:e|es|ing)|made|done|does|did|do|wins?|won|that's|is|was|for|think|believe|legs) $/;
const IT_WEATHER = /^ (?:is|was|starts?|begins?|gets?|looks?|seems?|appears|turns|comes|all|rains?|snows?|pours?|hails?)\b/;

const GIANT = /^(?:giant|huge|massive|enormous|gigantic|colossal|humongous|big|ginormous|oversized)$/;
const TINY = /^(?:tiny|small|little|miniature|mini|baby|microscopic|teeny)$/;

/** The same word as the picture list would spell it: one of them, or a pair. */
function spellings(word: string): string[] {
  const out = [word];
  if (word.endsWith("ies")) out.push(`${word.slice(0, -3)}y`);
  if (word.endsWith("ves")) out.push(`${word.slice(0, -3)}f`, `${word.slice(0, -3)}fe`);
  if (word.endsWith("es")) out.push(word.slice(0, -2));
  if (word.endsWith("s") && !word.endsWith("ss")) out.push(word.slice(0, -1));
  else out.push(`${word}s`, word.replace(/y$/, "ies"));
  return out;
}

function lookupThing(words: string[]): string | null {
  const head = words.slice(0, -1);
  // Short words run together into nonsense: "to ad", "be an".
  const joinable = words.every((w) => w.length >= 3);
  for (const last of spellings(words[words.length - 1])) {
    const name = [...head, last].join(" ");
    if (THINGS.has(name)) return name;
    const known = SPOKEN_THINGS.get(name) ?? (joinable ? SQUASHED.get(head.join("") + last) : undefined);
    if (known) return known;
  }
  return null;
}

/** One letter wrong, missing, extra, or two swapped. Names people type in a hurry. */
function nearly(word: string, name: string): boolean {
  if (Math.abs(word.length - name.length) > 1) return false;
  let i = 0;
  while (i < word.length && word[i] === name[i]) i++;
  const a = word.slice(i);
  const b = name.slice(i);
  return a.slice(1) === b.slice(1) || a.slice(1) === b || a === b.slice(1) || (a[0] === b[1] && a[1] === b[0] && a.slice(2) === b.slice(2));
}

/** Moose, toast and crab sit one letter away from real words, so only these three are guessed. */
const GUESSABLE = RACERS.filter((r) => r.key === "kevin" || r.key === "pigeon" || r.key === "grandma");

function racerCalled(word: string): number | undefined {
  const known = ALIAS.get(word);
  // Four letters only reaches Kevin with one letter missing: "kevn", "kvin".
  if (known !== undefined || word.length < 4) return known;
  return GUESSABLE.find((r) => nearly(word, r.key) || nearly(word, `${r.key}s`))?.id;
}

const ORDINALS = ["", "first", "second", "third", "fourth", "fifth", "sixth"];

function normalise(text: string): string {
  return text
    .toLowerCase()
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/&/g, " and ")
    .replace(/\bc'?mon\b/g, "come on")
    // Before the # goes with the other symbols.
    .replace(/# ?1\b/g, " number 1 ")
    .replace(/[^a-z0-9'.,;:!?\s-]/g, " ")
    .replace(/-+/g, " ")
    .replace(/([a-z])\1{2,}/g, "$1$1")
    .replace(/\bnumber 1\b/g, "number one")
    .replace(/\b([1-6])(?:st|nd|rd|th)\b/g, (_, n: string) => ORDINALS[Number(n)])
    .replace(/\s+/g, " ")
    .trim();
}

function understand(input: string): string {
  let text = normalise(input);
  for (const [re, plain] of PLAINLY) text = text.replace(re, plain);
  text = text.replace(/\s+/g, " ").trim();
  for (const [re, name] of MISHEARD) text = text.replace(re, name);
  return backing(text.replace(SUBJECT, (all, lead: string, word: string, next: string) => (DOES.test(next) && !lookupThing([next]) ? lead + MISHEARD_SUBJECT[word] : all)));
}

const GROUP = "everyone|everybody|all of (?:them|you)|(?<=^|[,.;:!?] |make )all";
const BUT = "(?:except(?: for)?|but(?: not)?|other than|apart from|besides)";
const NAMES = "(?:the )?[a-z]+(?:(?:,? and|,| or| nor) (?:the )?[a-z]+)*";
const SPARED_FIRST = new RegExp(`\\b(${GROUP})(?: else)? ${BUT} (${NAMES})`, "g");
const SPARED_LAST = new RegExp(`\\b((?:${GROUP})\\b[^.!?;]*?),? ${BUT} (${NAMES})(?=\\s*(?:[.!?;]|$))`, "g");

/** The racers at the start of "kevin and the crab explode", and where they end. */
function leadingRacers(list: string): { who: number[]; end: number } {
  const who: number[] = [];
  let end = 0;
  for (const m of list.matchAll(/(?:^|(?:,? and|,| or| nor) )(?:the )?([a-z]+)/g)) {
    const racer = racerCalled(m[1]);
    if (m.index !== end || racer === undefined) break;
    who.push(racer);
    end = m.index + m[0].length;
  }
  return { who, end };
}

/** "Everyone except Kevin falls asleep" is everyone falling asleep, with Kevin left out of it. */
function spare(input: string): { text: string; spared: number[] } {
  const spared = new Set<number>();
  const text = input
    .replace(SPARED_FIRST, (_, group: string, list: string) => {
      const { who, end } = leadingRacers(list);
      for (const w of who) spared.add(w);
      // "Everyone but me" is still everyone.
      return group + (end > 0 ? list.slice(end) : list.replace(/^(?:the )?[a-z]+/, ""));
    })
    .replace(SPARED_LAST, (all, before: string, list: string) => {
      const { who, end } = leadingRacers(list);
      if (who.length === 0 || end < list.length) return all;
      for (const w of who) spared.add(w);
      return before;
    });
  return { text, spared: [...spared] };
}

type RacerEntity = Extract<Entity, { type: "racer" }>;
type Thing = Extract<Entity, { type: "thing" }>;
const racerEntity = (who: number): Entity => ({ type: "racer", who });
const whoIs = (e: Entity | undefined): number | undefined => (e?.type === "racer" ? e.who : undefined);

interface Clause {
  text: string;
  entities: Entity[];
  /** What came before this clause: a comma, "and", a full stop. */
  joiner: string;
  /** Who "they" are, when the clause starts with it: the two racers named last. */
  they: number[];
}

/** Who and what has been mentioned so far, newest first. */
interface Memory {
  racers: number[];
  thing: Thing | null;
  newestIsThing: boolean;
  /** The first racer named anywhere in the call. */
  first: number | undefined;
}

/** Words that are both a thing and something a caster says as a verb. */
const VERB_LOOKALIKE = new Set("swing,slide,drill,hammer,paint,honey,jam,ram,duck,bat,bug,dog,fish,worm,skate,ski,rocket,spider,present,bear,crane,fan,egg,whistle,swan,kite,crow,saw,nail,badger,parrot,pen,glue,whisk,hoover,mop,boot,sink,train,tire,box,tank,mime,pump,hook,net,pan,book,ring,coat,bus,ship,plow,pedal,paddle,drum,comb,orange,fax,hog,hawk,mole,flour,butter,salt,bean,sauce,wolf,pig,fence,rock,hand".split(","));
/** On the picture list, but better as something that happens to the whole race. */
const SCENERY = new Set(["confetti", "fireworks"]);

/** A word like "ducks" or "saw" straight after a racer, or giving an order, is what somebody does. */
function isVerbHere(words: { raw: string; w: string }[], i: number, listing = false): boolean {
  const { raw } = words[i];
  if (raw === "does") return true;
  if (!VERB_LOOKALIKE.has(raw) && (!raw.endsWith("s") || raw.endsWith("ss"))) return false;
  const before = words[i - 1];
  // "Give Kevin cookies" and "Grandma hands the crab flowers" are presents.
  const giving = words[i - 2]?.w === "the" ? words[i - 3] : words[i - 2];
  if (giving && /^(?:giv(?:e|es|ing)|gave|hands?|brings?|brought|buys?|bought|feeds?|fed|serves?|offers?|sends?|sent|pass(?:es)?)$/.test(giving.w)) return false;
  // "...and swings it round her head": where a verb would go, a word followed by "it" or "round" is something somebody does.
  // But right after a thing, "and cats around the track" is the next thing on a list.
  const next = words[i + 1]?.raw ?? "";
  if ((/^(?:it|them|him|her)$/.test(next) || (!listing && /^(?:round|around|about)$/.test(next))) && (!before || /^(?:and|or|but|so|just|also|now)$/.test(before.raw))) return true;
  if (before) {
    // "Kevin ducks", but "Kevin's ducks" and "kevins ducks" are his.
    if (racerCalled(before.w) !== undefined) return !/s$/.test(before.raw);
    return /^(?:i|we|you|he|she|it|they|who|to|will|can|then|everyone|everybody)$/.test(before.raw);
  }
  const object = words[i + 1]?.w === "the" ? words[i + 2] : words[i + 1];
  return !raw.endsWith("s") && object !== undefined && racerCalled(object.w) !== undefined;
}

/** Find racers and things, and swap each for one marker character. */
function mark(text: string, joiner: string, memory: Memory): Clause {
  const they = /^(?:they|both)\b/.test(text) ? memory.racers.filter((r) => r >= 0).slice(0, 2).reverse() : [];
  const claim: Token[] = [];
  const taken = (s: number, e: number) => claim.some((t) => s < t.end && e > t.start);
  const words = [...text.matchAll(/[a-z0-9-]+(?:'[a-z]+)?/g)].map((m) => ({ raw: m[0], w: m[0].replace(/'s?$|'[a-z]+$/, ""), start: m.index, end: m.index + m[0].length }));
  const firstName = words.find((word) => racerCalled(word.w) !== undefined)?.start ?? Infinity;
  const add = (re: RegExp, who: number) => {
    for (const m of text.matchAll(re)) {
      const end = m.index + m[0].length;
      const placing = who !== EVERYONE && firstName < m.index && !/^(?:whoever|the (?:one|guy|racer|runner))/.test(m[0]) && PLACING.test(text.slice(0, m.index));
      if (!placing && !taken(m.index, end)) claim.push({ start: m.index, end, entity: racerEntity(who) });
    }
  };
  add(EVERYONE_WORDS, EVERYONE);
  add(LEADER_WORDS, LEADER);
  add(LAST_WORDS, LAST);

  const abduction = /\b(?:abduct|beam|kidnap|tak|took|steal|stole|grab|snatch|captur)\w*/.test(text) && /\b(?:aliens?|ufos?|martians?)\b/.test(text);
  for (let i = 0; i < words.length; i++) {
    const word = words[i];
    if (taken(word.start, word.end)) continue;
    if (abduction && /^(?:aliens?|ufos?|martians?)$/.test(word.w)) continue;
    const racer = racerCalled(word.w);
    // "a wheel of cheese" and "toast" the racer versus "toaster" the thing.
    for (let n = Math.min(LONGEST_THING, words.length - i); n >= 1; n--) {
      const run = words.slice(i, i + n);
      if (run.some((r) => taken(r.start, r.end))) continue;
      if (n === 1 && (racer !== undefined || isVerbHere(words, i, memory.newestIsThing) || SCENERY.has(word.w))) continue;
      const thing = lookupThing(run.map((r) => r.w));
      // You land on a thing, but you fall down a hole.
      if (!thing || (thing === "black hole" && /\b(?:into|in|down|through) (?:\w+ )?$/.test(text.slice(0, word.start)))) continue;
      const sized = sizeBefore(words, i);
      const start = sized && !taken(words[sized.at].start, word.start) ? words[sized.at].start : word.start;
      claim.push({ start, end: run[n - 1].end, entity: sized ? { type: "thing", thing, size: sized.size } : { type: "thing", thing } });
      i += n - 1;
      break;
    }
    if (racer !== undefined && !taken(word.start, word.end)) claim.push({ start: word.start, end: word.end, entity: racerEntity(racer) });
  }

  const pronouns = [...text.matchAll(PRONOUN)].filter((m) => !taken(m.index, m.index + m[0].length)).map((m) => ({ start: m.index, end: m.index + m[0].length, word: m[0].replace(/'.*/, "") }));
  const found: Token[] = [];
  for (const item of [...claim, ...pronouns].sort((a, b) => a.start - b.start)) {
    const token = "entity" in item ? item : pronoun(item, text, found, memory);
    if (!token) continue;
    found.push(token);
    const { entity } = token;
    memory.newestIsThing = entity.type === "thing";
    if (entity.type === "thing") memory.thing = entity;
    else memory.racers = [entity.who, ...memory.racers.filter((r) => r !== entity.who)];
  }
  for (const [i, t] of found.entries()) {
    const raw = text.slice(t.start, t.end);
    const next = found[i + 1];
    const owner = /'s$/.test(raw) || (/s$/.test(raw) && next?.entity.type === "thing" && next.start === t.end + 1);
    if (t.entity.type === "racer" && owner && racerCalled(raw.replace(/'s$/, "")) !== undefined) t.entity = { ...t.entity, owns: true };
  }

  let out = "";
  let at = 0;
  for (const t of found) {
    out += text.slice(at, t.start) + ENTITY;
    at = t.end;
  }
  return { text: out + text.slice(at), entities: found.map((t) => t.entity), joiner, they };
}

/** "giant angry duck" is as giant as "giant duck". */
function sizeBefore(words: { w: string }[], i: number): { at: number; size: "giant" | "tiny" } | null {
  const near = words[i - 1]?.w ?? "";
  const far = /^(?:an?|the|of|with|on|in|is|and|at|by)$/.test(near) || racerCalled(near) !== undefined ? "" : (words[i - 2]?.w ?? "");
  for (const [word, at] of [[near, i - 1], [far, i - 2]] as const) {
    if (GIANT.test(word)) return { at, size: "giant" };
    if (TINY.test(word)) return { at, size: "tiny" };
  }
  return null;
}

/** Who "he", "she", "it" or "them" means, or null when it is only a figure of speech. */
function pronoun({ word, start, end }: { word: string; start: number; end: number }, text: string, found: Token[], memory: Memory): Token | null {
  const before = text.slice(0, start);
  const after = text.slice(end);
  const token = (entity: Entity): Token => ({ start, end, entity });
  const racer = (who: number | undefined) => (who === undefined ? null : token(racerEntity(who)));
  if (word === "it" || word === "itself") {
    const leads = before.trim() === "";
    if (leads ? IT_WEATHER.test(after) : IT_IDIOM.test(before)) return null;
    if (memory.thing && (memory.newestIsThing || !leads)) return token(memory.thing);
    // Only for a racer named in this call: "it works!" is somebody pleased with the page.
    return leads && after !== "" && memory.first !== undefined ? racer(memory.racers[0]) : null;
  }
  if (word === "they" || word === "them") return memory.racers.some((r) => r >= 0) ? null : racer(EVERYONE);
  if (word === "her" && !OBJECT_HER.test(text.slice(start)) && !/\b(?:make|makes|let|lets|watch|see|help|have)\s$/.test(before)) return null;
  const named = memory.racers.filter((r) => r !== EVERYONE);
  // "He's done it! Kevin has done it!"
  if (named.length === 0 && memory.first !== undefined) named.push(memory.first);
  // In "he kicks him" the two are different racers.
  const subject = whoIs(found.find((t) => t.entity.type === "racer")?.entity);
  const others = /^(?:him|her)$/.test(word) ? named.filter((r) => r !== subject) : named;
  const pool = others.length > 0 ? others : named;
  if (!/^(?:she|her)/.test(word)) return racer(pool.find((r) => r !== GRANDMA) ?? pool[0]);
  return racer(pool.includes(GRANDMA) || pool[0] === undefined || pool[0] === KEVIN ? GRANDMA : pool[0]);
}

/** Finds every pattern, most specific first (the order the lists are written in). */
interface Found<T> { id: T; start: number; end: number }

function scan<T>(text: string, patterns: [T, RegExp][]): { found: Found<T>[]; rest: string } {
  const found: Found<T>[] = [];
  let rest = text;
  for (const [id, re] of patterns) {
    rest = rest.replace(re, (m: string, ...args: unknown[]) => {
      const offset = args.find((a): a is number => typeof a === "number")!;
      found.push({ id, start: offset, end: offset + m.length });
      // Keep entity markers so positions still line up.
      return m.replace(/[^\uE000]/g, "\u0001");
    });
  }
  return { found, rest };
}

const NEGATED = /(?:\bnot|\bcannot|n't|\bnever|\balmost|\bnearly|\brefuses to|\bwithout|\bnobody|\bno one|\b(?:dont|doesnt|cant|wont|isnt|didnt))\s*(?:[\w\uE000]+\s){0,3}$/;

// Everything that can end one thing happening and start the next. "So" and "as"
// only do that in front of somebody: "so slow" and "dressed as" hang together.
const SOMEBODY = "he|she|it|they|everyone|everybody|the|moose|grandma|toast|pigeon|crab|kevin";
const JOINERS = new RegExp(
  `([.,;:!?]+|\\b(?:and then|then|but|while|whilst|meanwhile|because|when|until|before|after that|and|plus|which|(?<=\\S )who(?= (?:is|then|falls|gets|has)\\b)|making|causing|(?:(?<!\\bdressed )(?<!\\bdisguised )as|so)(?= (?:${SOMEBODY})\\b))\\b(?! (?:place|if|well)\\b))`,
);

/** People who talk without stopping: "moose trips grandma falls asleep" is two calls. */
const STARTS_AGAIN = /^ (?:is|has|was|gets|got|goes|went|fell|flew|ate|won|took|lost|ran|stole|(?!(?:its|his|this|as|always|perhaps|sometimes|sideways|backwards|towards)\b|\w+ss\b)\w{2,}s|\w{2,}ed)\b/;
const NOT_A_START = /(?:^|\b(?:make|makes|made|let|lets|watch|see|sees|saw|help|helps|have|has|gives?|with|by|at|on|onto|to|from|of|for|over|into|in|under|like|than|or|behind|after|past|against|if|that|is|are|was|thinks?|says?|and|hits?|chases?|kicks?|chasing|front) )(?:the |an? |poor |old )*$/;

function splitRunOn(clause: Clause): Clause[] {
  const out: Clause[] = [];
  let from = 0;
  let first = 0;
  let index = -1;
  for (let i = 0; i < clause.text.length; i++) {
    if (clause.text[i] !== ENTITY) continue;
    index++;
    const said = clause.text.slice(from, i);
    const entity = clause.entities[index];
    // "Grandma pinches Kevin's cheeks" goes on about Grandma.
    if (index === first || entity.type !== "racer" || entity.owns || !STARTS_AGAIN.test(clause.text.slice(i + 1)) || NOT_A_START.test(said) || !/\uE000(?: \w+)+/.test(said)) continue;
    out.push({ text: said, entities: clause.entities.slice(first, index), joiner: clause.joiner, they: clause.they });
    from = i;
    first = index;
  }
  if (out.length === 0) return [clause];
  out.push({ text: clause.text.slice(from), entities: clause.entities.slice(first), joiner: ".", they: [] });
  return out;
}

const racersIn = (c: Clause): number[] => c.entities.flatMap((e) => (e.type === "racer" ? [e.who] : []));
const isNameOnly = (c: Clause) =>
  c.entities.length > 0 && c.entities.every((e) => e.type === "racer") && c.text.replace(/\b(?:the|and|oh|no|here|comes?|hey|look|well|yes|yeah|ok|okay|mr|mrs|ms|it's|its|make|let|both|poor|old|that|at)\b|[^a-z]/g, "").length === 0;

/** What a clause can lean on when it doesn't say who it is about. */
interface Subject {
  /** Racers from just before, for "... and falls asleep". */
  carry: number[];
  /** Racers named with no verb yet, for "Moose and Crab fall asleep". */
  pending: number[];
  /** A thing that was doing something: "a shark appears and eats Kevin". */
  thing: Thing | null;
}

/**
 * True when the words back somebody to win, which is what earns CALLED IT! on the podium.
 * Every way of betting is put as "X wins" before this looks, so the stamp agrees with the race,
 * and "Kevin takes the lead" (making it happen, not calling it) never counts.
 */
export function backsToWin(input: string): boolean {
  return /\b(?:wins?|winning|winner|won)\b/.test(understand(input));
}

export function parseCall(input: string, context: { lastRacer?: number | null } = {}): ParseResult {
  const { text, spared } = spare(understand(input));
  const result = parseText(text, context.lastRacer ?? null);
  if (spared.length === 0) return result;
  return { ...result, events: result.events.map((e) => (e.who === EVERYONE || e.other === EVERYONE ? { ...e, except: spared } : e)) };
}

function parseText(text: string, last: number | null): ParseResult {
  const first = text.split(/[^a-z]+/).map(racerCalled).find((who) => who !== undefined);
  const memory: Memory = { racers: last === null ? [] : [last], thing: null, newestIsThing: false, first };
  const clauses: Clause[] = [];
  let joiner = "";
  for (const [i, piece] of text.split(JOINERS).entries()) {
    // ", and" joins two racers, but ". And" starts a new sentence.
    if (i % 2 === 1) joiner = /[.!?;:]/.test(joiner) ? joiner : piece;
    else if (piece.trim()) {
      clauses.push(...splitRunOn(mark(piece.trim(), joiner, memory)));
      joiner = "";
    }
  }

  let events: GameEvent[] = [];
  const rough = new Set<GameEvent>();
  const unmatched: { racers: number[]; text: string }[] = [];
  const subject: Subject = { carry: [], pending: [], thing: null };
  for (let i = 0; i < clauses.length && events.length < MAX_EVENTS_PER_CALL; i++) {
    const clause = clauses[i];
    const next = clauses[i + 1];
    const racers = racersIn(clause);
    if (!/^(?:and|plus|,|)$/.test(clause.joiner)) subject.pending = [];
    if (clause.they.length > 0) subject.pending = clause.they;
    if (clause.joiner === "who") subject.carry = racersIn(clauses[i - 1]).slice(-1);

    // "Speed up, Crab!" names the racer afterwards.
    const calledAfter = racers.length === 0 && next !== undefined && isNameOnly(next) && /^[,!.]/.test(next.joiner) && clause.joiner !== "and";
    if (calledAfter) subject.pending = racersIn(next);

    let got = parseClause(clause, subject);
    if (got.length === 0) {
      got = parseRoughly(clause, subject.pending);
      for (const event of got) rough.add(event);
    }
    if (got.length > 0) {
      for (const event of got) events = addEvent(events, event);
      if (calledAfter) i++;
      const group = racers.length > 0 ? [...subject.pending, racers[0]] : subject.pending;
      if (group.length > 0) subject.carry = [...new Set(group)];
      subject.pending = [];
    } else if (racers.length > 0) {
      // "Then Grandma, then Crab" is the running order, not a group doing something.
      subject.pending = isNameOnly(clause) && !clause.joiner.endsWith("then") ? [...subject.pending, ...racers] : [];
      subject.carry = [racers[0]];
      unmatched.push({ racers, text: clause.text });
    }
    const lead = clause.entities[0];
    if (lead) subject.thing = lead.type === "thing" ? lead : null;
  }

  // "Here comes Grandma, she takes the lead" is one thing happening to Grandma.
  events = events.filter((e) => !rough.has(e) || !events.some((other) => !rough.has(other) && other.who === e.who));
  if (events.length > 0) return { events: events.slice(0, MAX_EVENTS_PER_CALL), improvised: false };
  const miss = unmatched.find((u) => u.text.length > 1) ?? unmatched[0];
  if (!miss) return { events: [], improvised: false };
  // A racer was named but the verb is new to us. Do something, always the same something.
  const [who, other] = [...new Set(miss.racers)];
  if (other !== undefined) return { events: [{ effect: "chase", who: who, other }], improvised: true };
  const spare: EffectId[] = ["dance", "spin", "jump", "dizzy", "celebrate", "boost"];
  let h = 7;
  for (const c of miss.text) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return { events: [{ effect: spare[h % spare.length], who: who }], improvised: true };
}

const ARRIVES = new Set<EffectId>(["spawn", "hold", "eat", "ride", "chasedBy"]);

/** "Grandma grabs a pie and throws it at Kevin" is one pie, so only what finally happens to it counts. */
function addEvent(events: GameEvent[], event: GameEvent): GameEvent[] {
  if (events.some((e) => e.effect === event.effect && e.who === event.who && e.other === event.other && e.thing === event.thing)) return events;
  const last = events[events.length - 1];
  if (last && event.thing !== undefined && last.thing === event.thing) {
    if (event.effect === "spawn") return events;
    if (ARRIVES.has(last.effect) && (last.effect === "spawn" || last.who === event.who)) return [...events.slice(0, -1), event];
  }
  return [...events, event];
}

const THROWS = "lay|laid|spread|smear|sprinkle|squeeze|splash|spill|throw|threw|hurl|lob|chuck|toss|fling|flung|launch|fire|shoot|shot|drop|dropp|dump|pour|spit|rain|unleash|release|land|smash|slam|spray|squirt|yeet|push|shove|knock|kick|send|sent";
const PLACES = "put|putt|place|stick|stuck|set|strap|strapp|tie|tied|attach|glue|tape|nail|load|stuff|lock|trap|trapp|sit|hide";
const GIVES = "give|gave|giving|hand|bring|brought|buy|get|feed|fed|serve|offer|lend|send|grant|award";
const HITS = "hit|hitt|punch|slap|slapp|smack|whack|wallop|bonk|bash|beat|attack|smash|knock|poke|crush|squash|kill|clobber|tickle|spank|pelt|shoot|spray|cover|splat";
const END = "(?:s|es|d|ed|ing|n)?";
const FILL = "(?:(?!at\\b|to\\b|with\\b|on\\b|in\\b)\\w+ ){0,3}?";
const DET = "(?:(?:an?|the|some|his|her|its|their|my|that|this|poor) )?(?:(?!at\\b|to\\b|with\\b|on\\b)\\w+ ){0,2}?";
const frame = (source: string) => new RegExp(source.replaceAll("@", ENTITY));

/** The two entities inside a frame, plus whoever was already doing something before it. */
interface Slots { a: Entity; b: Entity; by: Entity | undefined; match: RegExpExecArray }

// Sentences where both the racer and the thing come after the verb: orders
// ("drop a piano on Kevin") and gifts ("Grandma gives Kevin a pizza").
const FRAMES: [RegExp, (s: Slots) => GameEvent | null][] = [
  [frame(`\\b(?:feed|fed|throw|threw|toss|chuck)${END} ${DET}@ (?:\\w+ ){0,2}?to ${DET}@`), ({ a, b }) => {
    if (a.type === "racer" && b.type === "thing") return { effect: "eatenBy", who: a.who, ...thingOf(b) };
    return a.type === "thing" && b.type === "racer" ? gain(b.who, a) : null;
  }],
  [frame(`\\b(?:turn|transform|change|morph|convert|make)${END} ${DET}@ (?:in)?to ${DET}@`), ({ a, b }) => {
    const who = whoIs(a);
    if (who === undefined) return null;
    if (b.type === "thing") return { effect: "become", who, ...thingOf(b) };
    return b.who === who ? null : { effect: "swap", who, other: b.who };
  }],
  [frame(`(?:@ (?:is|are|was|were|be) (?:an?|the|made of|made out of|half|part)|^@ an?(?= (?:\\w+ )?@$)) (?:(?!fan|bit|lot|match)\\w+ )?@`), ({ a, b }) =>
    a.type === "racer" && b.type === "thing" ? { effect: "become", who: a.who, ...thingOf(b) } : null],
  [frame(`@ (?:is|are|was|gets?|got|being) (?:\\w+ )?(?:launched|fired|shot|blasted|thrown) (?:out of|from) ${DET}@`), ({ a }) => (a.type === "racer" ? { effect: "fly", who: a.who } : null)],
  [frame(`@ (?:is|are|was|gets?|got|being) (?:\\w+ )?(?:thrown|pushed|kicked|knocked|launched|dropped|tossed|chucked|shoved|fired) (?:in|into|at|on|onto|through) ${DET}@`), ({ a, b }) =>
    a.type === "racer" && b.type === "thing" ? { effect: "tripOver", who: a.who, ...thingOf(b) } : onto(a, b)],
  [frame(`@ (?:\\w+ ){0,3}?(?:covered|drenched|smothered|buried|soaked|coated|splattered) (?:\\w+ )?(?:in|with|under|by) ${DET}@`), ({ a, b }) => onto(b, a)],
  [frame(`@ (?:gets?|got|has|spills?|spilled|spilt) ${DET}@(?= (?:all )?(?:over|on) (?:him|her|it|his|himself|herself|itself|@))`), ({ a, b }) => onto(b, a)],
  // Taking something off leaves it in your hand.
  [frame(`@ (?:takes?|took|taking|pulls?|rips?|removes?) (?:off )?(?:his|her|its|their|the) (?:\\w+ )?@(?: off)?`), ({ a, b, match }) =>
    a.type === "racer" && b.type === "thing" && /\boff\b|remove/.test(match[0]) ? { effect: "hold", who: a.who, ...thingOf(b) } : null],
  [frame(`\\b(?:${HITS})${END} ${DET}@ (?:\\w+ ){0,3}?with ${DET}@`), ({ a, b, by }) => (a.type === "racer" && b.type === "thing" ? aimed(by, b, a) : null)],
  [frame(`\\b(${THROWS}|${PLACES})${END} ${DET}@ ${FILL}(on top of|in front of|in the way of|next to|at|onto|on|over|towards|to|into|inside|in|under|near|behind) ${DET}@`), ({ a, b, by, match }) => {
    const verb = match[1];
    const where = match[2];
    const placing = PLACES.split("|").includes(verb);
    if (a.type === "thing" && b.type === "racer") {
      if (/front|near|next|way/.test(where)) return { effect: "spawn", who: b.who, ...thingOf(a) };
      if (where === "behind" && THINGS.get(a.thing) === "creature") return { effect: "chasedBy", who: b.who, ...thingOf(a) };
      if (placing && (WEARABLE.has(a.thing) || /^(?:strap|tie|attach|tape)/.test(verb))) return gain(b.who, a);
      return aimed(by, a, b);
    }
    if (a.type === "racer" && b.type === "thing") {
      if (!placing) return { effect: "tripOver", who: a.who, ...thingOf(b) };
      return THINGS.get(b.thing) === "food" ? { effect: "become", who: a.who, ...thingOf(b) } : getInto(a.who, b);
    }
    if (a.type === "racer" && b.type === "racer" && a.who !== b.who) return { effect: placing ? "piggyback" : "kick", who: a.who, other: b.who };
    return null;
  }],
  [frame("\\b(?:makes?|made|bakes?|baked|cooks?|cooked) (?:the )?@ (?:an?|some|the|his|her) (?:\\w+ )?@"), ({ a, b }) => (a.type === "racer" && b.type === "thing" ? gain(a.who, b) : null)],
  [frame(`\\b(?:${GIVES})${END} (?:the )?@ ${DET}@`), ({ a, b }) => (a.type === "racer" && b.type === "thing" ? gain(a.who, b) : null)],
  [frame(`\\b(?:${GIVES}|pass|deliver)${END} ${DET}@ (?:\\w+ )?(?:to|for) (?:the )?@`), ({ a, b }) => (a.type === "thing" && b.type === "racer" ? gain(b.who, a) : null)],
];

/** Frames about one racer, done by anybody or nobody. */
const ACTS: [RegExp, (who: number, by: Entity | undefined, match: RegExpExecArray, text: string) => GameEvent | null][] = [
  [frame("\\b(?:gives?|gave|giving) (?:the )?@ (?:an?|one) (?:\\w+ ){0,2}?(hug|kiss|cuddle|high five|kick|slap|punch|shove|push|smack|clip|thump|whack|lift|ride|piggyback)"), (who, by, m) => {
    const other = whoIs(by);
    const alone = other === undefined || other === who;
    if (/lift|ride|piggy/.test(m[1])) return alone ? { effect: "boost", who } : { effect: "piggyback", who, other };
    const friendly = /hug|kiss|cuddle|five/.test(m[1]);
    if (alone) return { effect: friendly ? "love" : "trip", who };
    return { effect: friendly ? "hug" : "kick", who: other, other: who };
  }],
  // "Blow up Kevin" is an explosion, and "picks up Kevin's hat" is about the hat.
  [frame("\\b(?:(?:takes?|took|taking|carr(?:y|ies|ied)|beams?|sucks?|drags?|whisks?|lifts?|snatch(?:es)?|picks?) (?:up )?(?:the )?@ (?:away|up|into the (?:sky|air))|(?:blows?|blew|sweeps?|swept) (?:the )?@ (?:away|off|into the (?:sky|air))|(?:beams?|sucks?|whisks?|sweeps?|swept|picks?) up (?:the )?@(?! ?@)|(?:blows?|blew|sweeps?|swept|whisks?|carr(?:y|ies|ied)) away (?:the )?@(?! ?@))"), (who, by, _, text) => {
    const craft = by?.type === "thing" ? /ship|saucer|alien|shuttle/.test(by.thing) : by === undefined && !/tornado|wind|storm|hurricane|twister/.test(text);
    return { effect: craft ? "ufo" : "fly", who };
  }],
  [frame("\\b(?:bombs?|nukes?|dynamite|tnt|grenades?|missiles?)\\b (?:\\w+ ){0,4}?(?:(?:at|on|onto|under|near|to|with|hits?|in) )?(?:the )?@"), (who) => ({ effect: "explode", who })],
  [frame("\\b(?:throw|push|kick|knock|drop|shove|toss|chuck|launch|send|shoot|yeet)(?:s|es|ed|ing)? (?:the )?@ (?:\\w+ ){0,2}?(off|out|into (?:the )?(?:sun|space|orbit|sky|air)|to (?:the )?(?:moon|sun|space|mars)|into|in|down)\\b"), (who, by, m) => {
    if (/sun|space|orbit|sky|air|moon|mars/.test(m[1])) return { effect: "fly", who };
    return whoIs(by) === undefined ? { effect: "hole", who } : null;
  }],
];

const WEARABLE = new Set(
  "hat,top hat,cowboy hat,party hat,sombrero,crown,tiara,helmet,sunglasses,monocle,glasses,goggles,scarf,mittens,glove,sock,socks,left sock,sweater,christmas sweater,underpants,pants,trousers,tutu,wedding dress,dress,skirt,tuxedo,cape,cloak,boots,boot,cowboy boots,high heels,sneakers,flip flops,slippers,clown shoes,shoe,single shoe,wig,moustache,fake moustache,coat,jacket,shirt,backpack,bracelet,lanyard,bow tie,boxing gloves,boxing glove,lipstick,locket".split(","),
);

const thingOf = (t: Thing) => (t.size ? { thing: t.thing, size: t.size } : { thing: t.thing });

/** What picking something up does depends on what it is. */
function gain(who: number, t: Thing, creature: EffectId = "hold"): GameEvent {
  const category = THINGS.get(t.thing);
  const effect: EffectId = category === "food" ? "eat" : category === "vehicle" ? "ride" : category === "creature" ? creature : WEARABLE.has(t.thing) ? "wear" : "hold";
  return { effect, who, ...thingOf(t) };
}

const getInto = (who: number, t: Thing): GameEvent => ({ effect: WEARABLE.has(t.thing) ? "wear" : THINGS.get(t.thing) === "food" ? "eat" : "ride", who, ...thingOf(t) });

/** Thrown if a racer did it, dropped from above if nobody did. */
function aimed(by: Entity | undefined, t: Thing, at: RacerEntity): GameEvent {
  const thrower = whoIs(by);
  return thrower !== undefined && thrower !== at.who ? { effect: "throw", who: thrower, other: at.who, ...thingOf(t) } : { effect: "drop", who: at.who, ...thingOf(t) };
}
const onto = (t: Entity, r: Entity): GameEvent | null => (t.type === "thing" && r.type === "racer" ? { effect: "drop", who: r.who, ...thingOf(t) } : null);

/** Talk about the caster, the crowd or the day, not about a racer. */
const SOMEBODY_ELSE = /\b(?:(?<!make )it|i|i'm|im|i've|we|we're|you|you're|this|that|that's|these|those|who|who's|what|what's|nothing|nobody|no one|my|your)\b(?! (?:want|wanna|would|think|say|see|hope|bet|guess|need|if|happens|about|make|can)\b)/;
const ORDER = /^(?:(?:then|can you|could you|let's|go|someone|somebody|i want you to|i want to) )*$/;
const PASSIVE = new RegExp(`\\b${be}\\s(?:\\w+\\s){0,2}$`);

function parseClause(clause: Clause, subject: Subject): GameEvent[] {
  const { text, entities } = clause;
  const { carry, pending } = subject;
  const waiting = pending.length > 0 ? pending : carry;
  const at: number[] = [];
  for (let i = 0; i < text.length; i++) if (text[i] === ENTITY) at.push(i);
  const list = entities.map((entity, i) => ({ entity, at: at[i] }));
  const racers = list.filter((e) => e.entity.type === "racer");
  const things = list.filter((e) => e.entity.type === "thing");
  const negated = (start: number) => NEGATED.test(text.slice(0, start));

  if (CHEER.test(text)) return (waiting.length > 0 ? waiting : [EVERYONE]).map((who) => ({ effect: "boost", who }));

  /** Moose and Crab both eat the pizza in "Moose and Crab eat a pizza". */
  const forAll = (event: GameEvent): GameEvent[] =>
    event.who === whoIs(racers[0]?.entity) ? [...pending.filter((p) => p !== event.who && p !== event.other).map((who) => ({ ...event, who })), event] : [event];

  /** Whoever is doing the verb that starts here. An order has nobody. */
  const doer = (start: number): Entity | undefined => {
    const before = list.filter((e) => e.at < start).pop()?.entity;
    if (before) return before;
    if (clause.joiner !== "and" && ORDER.test(text.slice(0, start)) && !/^(?:\w+(?:s|ed|ing)|threw|flung|gave|put|shot|took|ate|stole|fell)\b/.test(text.slice(start))) return undefined;
    return subject.thing ?? (waiting[0] === undefined ? undefined : racerEntity(waiting[0]));
  };

  if (list.length > 1) {
    for (const [re, make] of FRAMES) {
      const match = re.exec(text);
      if (!match || negated(match.index)) continue;
      const inside = list.filter((e) => e.at >= match.index && e.at < match.index + match[0].length);
      const [a, b] = [inside[0], inside[inside.length - 1]];
      if (!a || !b || a === b) continue;
      const event = make({ a: a.entity, b: b.entity, by: doer(match.index), match });
      if (event) return forAll(event);
    }
  }
  for (const [re, make] of racers.length > 0 ? ACTS : []) {
    const match = re.exec(text);
    if (!match || negated(match.index)) continue;
    const target = whoIs(list.filter((e) => e.at >= match.index && e.at < match.index + match[0].length).pop()?.entity);
    const event = target === undefined ? null : make(target, doer(match.index), match, text);
    if (event) return [event];
  }

  // Two entities (or one plus a racer from the last clause) joined by a verb.
  const found = list.length + pending.length > 0 ? scan(text, RELATIONS).found : [];
  const isPassive = (verb: Found<Voice>) => {
    const after = text.slice(verb.end);
    return /^\s*(?:\w+ )?by\b/.test(after) || (PASSIVE.test(text.slice(0, verb.start)) && /^\s*(?:\w+\s){0,4}?(?:by|from|with)\b/.test(after));
  };
  const joined = (verbs: Found<Voice>[]): GameEvent[] => {
    if (things.length === 0 && racers.length + pending.length < 2 && (racers.length === 0 || (waiting.length === 0 && !subject.thing))) return [];
    for (const verb of verbs) {
      if (negated(verb.start)) continue;
      let first = list.filter((e) => e.at < verb.start).length - 1;
      // "A clown on a unicycle chases Kevin" is about the clown.
      while (first > 0 && /^ (?:on|in|with|full of|riding|driving|wearing|holding|carrying) (?:(?:an?|the|some|his|her|its) )?(?:\w+ )?$/.test(text.slice(list[first - 1].at + 1, list[first].at))) first--;
      let before: Entity | undefined = list[first]?.entity;
      const next = list.findIndex((e) => e.at >= verb.end);
      let after: Entity | undefined = list[next]?.entity;
      // "Moose eats Kevin's chips" eats the chips.
      const owned = after?.type === "racer" && after.owns && list[next + 1]?.entity.type === "thing" && list[next + 1].at === list[next].at + 2;
      if (owned) after = list[next + 1].entity;
      if (isPassive(verb)) [before, after] = [after, before ?? (waiting[0] === undefined ? undefined : racerEntity(waiting[0]))];
      else before ??= doer(verb.start);
      if (MUTUAL.has(verb.id) && racers.length + pending.length > 1 && (!before || !after)) [before, after] = [...pending.map(racerEntity), ...racers.map((r) => r.entity)];
      const target = verb.id === "throw" ? list.find((e, i) => e.at >= verb.end && e.entity.type === "racer" && !(owned && i === next))?.entity : undefined;
      const event = relate(verb.id, before, after, target, text.slice(verb.start, verb.end));
      if (event) return MUTUAL.has(verb.id) ? [event] : forAll(event);
    }
    return [];
  };
  // "Gets a pizza" is plain enough; "gets stuck with a pizza" is about being stuck.
  const isStrong = (f: Found<Voice>) =>
    !VAGUE.has(f.id) || (f.id === "has" && !text.startsWith("with", f.start) && /^ (?:an?|the|some|his|her|its|their|another|two|three|\d+) (?:\w+ )?\uE000/.test(text.slice(f.end)));
  const strongly = joined(found.filter(isStrong));
  if (strongly.length > 0) return strongly;

  const events: GameEvent[] = [];
  // "Moose is struck by lightning" is about Moose; "lightning!" is the weather.
  const struck = /(?:struck|hit) by/.test(text) ? scan(text, SELF.filter(([id]) => id === "zap")) : { found: [], rest: text };
  const scene = scan(struck.rest, SCENES);
  if (scene.found[0] && !negated(scene.found[0].start)) {
    events.push({ effect: scene.found[0].id });
    if (racers.length === 0) return events;
  }
  // With a racer in the sentence "storms off" is a mood. On its own "storm" is the weather.
  const weather = scan(scene.rest, WEATHER);
  const self = [...struck.found, ...scan(racers.length === 0 ? weather.rest : scene.rest, SELF).found];
  const sky = weather.found.find((w) => !negated(w.start));
  if (sky && list.length === 0 && struck.found.length === 0) return [{ effect: sky.id }];

  const speaksOfRacer = things.length === 0 || racers.length > 0 || (waiting.length > 0 && self[0] !== undefined && self[0].start < things[0].at);
  for (const verb of speaksOfRacer ? self : []) {
    if (negated(verb.start)) continue;
    const inVerb = racers.find((e) => e.at >= verb.start && e.at < verb.end);
    const next = racers.find((e) => e.at >= verb.end && /^ ?(?:the |poor |old )*$/.test(text.slice(verb.end, e.at)));
    const earlier = racers.filter((e) => e.at < verb.start).pop();
    // "Freeze Kevin" and "aliens abduct Grandma" name the racer after the verb.
    const pick = inVerb ?? (next && DONE_TO.has(verb.id) ? next : undefined) ?? earlier ?? racers[0];
    const named = whoIs(pick?.entity);
    if (named === undefined && SOMEBODY_ELSE.test(text.slice(0, verb.start))) continue;
    const whos = named !== undefined ? [...pending, named] : waiting.length > 0 ? waiting : [LEADER];
    for (const who of new Set(whos)) events.push({ effect: verb.id, who });
    break;
  }
  if (events.length > 0) return events;

  if (things.length > 0) {
    const vaguely = joined(found.filter((f) => !isStrong(f)));
    if (vaguely.length > 0) return vaguely;
    // "Shark!" or "a piano on the track": it drops in near whoever was mentioned.
    const thing = things[0].entity as Thing;
    const racer = whoIs(racers[0]?.entity);
    if (racer !== undefined) return forAll(gain(racer, thing, "chasedBy"));
    const near = waiting[0];
    if (near !== undefined && /^(?:with|has|and|plus|on|in|riding|holding)\b/.test(text)) return [gain(near, thing)];
    return [{ effect: "spawn", ...(near !== undefined ? { who: near } : {}), ...thingOf(thing) }];
  }
  if (sky) return [{ effect: sky.id }];

  const named = whoIs(racers[0]?.entity) ?? pending[0];
  if (named === undefined) return [];
  for (const [re, effect, thing] of DOING) if (re.test(text)) return [{ effect, who: named, thing }];
  for (const verb of found) {
    if (negated(verb.start)) continue;
    const said = text.slice(verb.start, verb.end);
    const earlier = racers.filter((e) => e.at < verb.start).pop();
    const toThem = !earlier || (PASSIVE.test(text.slice(0, verb.start)) && /(?:ed|en|hit|shot|stung|struck|flung|thrown|caught|over)\b/.test(said));
    const event = alone(verb.id, whoIs(earlier?.entity) ?? named, toThem, said, text.slice(verb.end));
    if (event) return forAll(event);
  }
  return [];
}

/** "Here comes Grandma" on its own is Grandma speeding up. */
function parseRoughly({ text, entities }: Clause, pending: number[]): GameEvent[] {
  const named = entities.map(whoIs).find((who) => who !== undefined) ?? pending[0];
  if (named === undefined) return [];
  const rough = scan(text, ROUGHLY).found.find((f) => !NEGATED.test(text.slice(0, f.start)));
  return rough ? [...new Set([...pending, named])].map((who) => ({ effect: rough.id, who })) : [];
}

/** A verb that wants two, with only one racer named: "Kevin gets eaten", "Punch Kevin", "Grandma attacks!" */
function alone(voice: Voice, who: number, toThem: boolean, said: string, rest: string): GameEvent | null {
  if (voice === "eat") {
    if (toThem && /swallow/.test(said)) return { effect: "hole", who };
    const eats = /eat|ate|munch|devour|gobbl|chew|snack/.test(said);
    // Being eaten needs something to do the eating, and the shark is always hungry.
    if (toThem) return eats ? { effect: "eatenBy", who, thing: "shark" } : null;
    // Food nobody has drawn yet is still eaten: a sandwich or a soda stands in for it. "Eats it" is left alone, as racers eat it when they crash.
    if (/^ it\b/.test(rest)) return null;
    if (/drink|drank|sip|chug|slurp/.test(said)) return { effect: "eat", who, thing: "soda" };
    return eats ? { effect: "eat", who, thing: "sandwich" } : null;
  }
  if (toThem && /sav|help|rescue/.test(said)) return { effect: "boost", who };
  const meaning: Partial<Record<Voice, EffectId>> = toThem
    ? { hit: "trip", chase: "scared", throw: "fly", hug: "love", love: "celebrate", overtake: "dropback", fight: "cry" }
    : { hit: "angry", chase: "boost", hug: "love", love: "love", overtake: "lead", fight: "angry", jumpOver: "jump", swap: "teleport" };
  const effect = meaning[voice];
  return effect ? { effect, who } : null;
}

function relate(voice: Voice, a: Entity | undefined, b: Entity | undefined, throwAt: Entity | undefined, said: string): GameEvent | null {
  if (voice === "dropIn") {
    const t = a?.type === "thing" ? a : b?.type === "thing" ? b : null;
    const r = a?.type === "racer" ? a : b?.type === "racer" ? b : null;
    return t ? { effect: "spawn", ...(r ? { who: r.who } : {}), ...thingOf(t) } : null;
  }
  if (voice === "throw") {
    if (a?.type === "thing" && b?.type === "racer") return { effect: "drop", who: b.who, ...thingOf(a) };
    if (a?.type !== "racer") return null;
    const t = b?.type === "thing" ? b : null;
    if (t && throwAt?.type === "racer" && throwAt.who !== a.who) return { effect: "throw", who: a.who, other: throwAt.who, ...thingOf(t) };
    if (t) return { effect: "hold", who: a.who, ...thingOf(t) };
    if (b?.type === "racer" && b.who !== a.who) return { effect: "kick", who: a.who, other: b.who };
    return null;
  }
  if (a?.type === "racer" && b?.type === "racer") {
    if (a.who === b.who) return null;
    // Tripping over somebody is a fall. Falling onto them, or running into them, still hurts them.
    if (voice === "tripOver" && /^(?:trip|slip|slid|stumbl)|^(?:fall\w*|fell) over/.test(said)) return { effect: "trip", who: a.who };
    if (voice === "carry") return /carr|lift|drag/.test(said) ? { effect: "piggyback", who: b.who, other: a.who } : null;
    const pair: Partial<Record<Voice, EffectId>> = {
      hit: "kick", undergo: "kick", tripOver: "kick", chase: "chase", eat: "kick", ride: "piggyback", become: "swap", swap: "swap", hug: "hug", love: "love", overtake: "overtake", jumpOver: "overtake", fight: "fight",
    };
    const effect = pair[voice];
    return effect ? { effect, who: a.who, other: b.who } : null;
  }
  if (a?.type === "racer" && b?.type === "thing") {
    const t = thingOf(b);
    const creature = THINGS.get(b.thing) === "creature";
    switch (voice) {
      // Picking a fight with an animal ends one way. Bumping into one is just a fall.
      case "fight": case "hit": return { effect: creature && !/over|land|fall|sit|hit/.test(said) ? "chasedBy" : "tripOver", who: a.who, ...t };
      case "tripOver": return { effect: "tripOver", who: a.who, ...t };
      case "eat": return { effect: "eat", who: a.who, ...t };
      case "ride": return getInto(a.who, b);
      case "become": case "swap": return { effect: "become", who: a.who, ...t };
      case "wear": return { effect: "wear", who: a.who, ...t };
      case "love": case "hug": return { effect: "love", who: a.who, ...t };
      case "chase": return creature || said !== "behind" ? { effect: "chasedBy", who: a.who, ...t } : null;
      case "overtake": return { effect: "boost", who: a.who };
      case "jumpOver": return { effect: "jump", who: a.who };
      case "carry": return THINGS.get(b.thing) === "vehicle" ? gain(a.who, b) : { effect: WEARABLE.has(b.thing) ? "wear" : "hold", who: a.who, ...t };
      case "take": case "has": return gain(a.who, b);
      case "meet": return gain(a.who, b, "chasedBy");
      default: return null;
    }
  }
  if (a?.type === "thing" && b?.type === "racer") {
    const t = thingOf(a);
    const creature = THINGS.get(a.thing) === "creature";
    switch (voice) {
      case "chase": return { effect: "chasedBy", who: b.who, ...t };
      case "eat": return { effect: "eatenBy", who: b.who, ...t };
      case "undergo": return { effect: creature ? "chasedBy" : "drop", who: b.who, ...t };
      case "hit": return { effect: creature && /attack|sting|stung|maul|peck|scratch|bit|beat/.test(said) ? "chasedBy" : "drop", who: b.who, ...t };
      case "fight": case "take": case "carry":
        if (voice === "take" && /alien|ship|saucer|shuttle/.test(a.thing)) return { effect: "ufo", who: b.who };
        return { effect: creature ? "chasedBy" : "drop", who: b.who, ...t };
      case "tripOver": case "ride": return { effect: "drop", who: b.who, ...t };
      case "love": case "hug": return { effect: "love", who: b.who, ...t };
      case "has": return null;
      default: return { effect: "spawn", who: b.who, ...t };
    }
  }
  if (a?.type === "thing" && !b) return voice === "hit" ? { effect: "spawn", ...thingOf(a) } : null;
  return null;
}

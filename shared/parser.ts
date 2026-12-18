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

type Entity = { type: "racer"; who: number } | { type: "thing"; thing: string; size?: "giant" | "tiny" };
interface Token { start: number; end: number; entity: Entity }

const ALIAS = new Map(RACERS.flatMap((r) => r.aliases.map((a): [string, number] => [a, r.id])));
const LONGEST_THING = 4;

// Entities become single private-use characters, so the verb patterns below
// can say "entity here" without caring what it was.
const ENTITY = "\uE000";

type Voice = "hit" | "chase" | "eat" | "ride" | "tripOver" | "become" | "throw" | "wear" | "get" | "swap" | "hug" | "overtake" | "fight" | "love" | "dropIn";
const be = "(?:is|are|was|were|gets?|got|been|being|getting|has been|have been)";

/** Verbs that join two entities. Order matters: the first match claims the words. */
const RELATIONS: [Voice, RegExp][] = [
  ["become", /\b(?:turn(?:s|ed|ing)? (?:in)?to|becom(?:es?|ing)|became|transform(?:s|ed|ing)? (?:in)?to|morph(?:s|ed|ing)? (?:in)?to|evolv(?:es?|ed|ing) into|(?:is|are) (?:now|actually|secretly|really)|(?:has|have) always been|disguised as|dress(?:es|ed) (?:up )?as)\b/g],
  ["love", /\b(?:(?:fall(?:s|ing)?|fell|is|are) (?:madly |deeply |hopelessly )?in love with|lov(?:es?|ed|ing)|propos(?:es?|ed|ing) to|fancies|has a crush on|flirt(?:s|ed|ing)? with)\b/g],
  ["tripOver", /\b(?:trip(?:s|ped|ping)? (?:over|on)|slip(?:s|ped|ping)? on|stumbl(?:es?|ed|ing) (?:over|on)|fall(?:s|ing)? over|fell over|crash(?:es|ed|ing)? (?:into|through)|run(?:s|ning)? (?:straight |right |headfirst )?into|ran (?:straight |right )?into|bump(?:s|ed|ing)? into|step(?:s|ped|ping)? (?:on|in)|smash(?:es|ed|ing)? into|slam(?:s|med|ming)? into|walk(?:s|ed|ing)? into|headbutts?|collid(?:es?|ed|ing) with|fall(?:s|ing)? (?:in|into|onto)|fell (?:in|into|onto)|swerv(?:es?|ed) into)\b/g],
  ["swap", /\b(?:swap(?:s|ped|ping)?(?: places| positions| spots)?(?: with)?|switch(?:es|ed|ing)? (?:places|positions)(?: with)?|trad(?:es?|ed|ing) places(?: with)?)\b/g],
  ["chase", /\b(?:chas(?:es?|ed|ing)(?: after)?|hunt(?:s|ed|ing)?(?: down)?|pursu(?:es?|ed|ing)|stalk(?:s|ed|ing)?|follow(?:s|ed|ing)?|(?:is|are) after|goes after|run(?:s|ning)? (?:away )?from|ran (?:away )?from|flees?(?: from)?|escap(?:es?|ed|ing)(?: from)?|on (?:his|her|its|their) tail)\b/g],
  ["eat", /\b(?:eat(?:s|en|ing)?|ate|drink(?:s|ing)?|drank|munch(?:es|ed|ing)?(?: on)?|devour(?:s|ed|ing)?|swallow(?:s|ed|ing)?|gobbl(?:es?|ed|ing)(?: up| down)?|snack(?:s|ed|ing)? on|sip(?:s|ped|ping)?|chug(?:s|ged|ging)?|down(?:s|ed) a|stops? for|bit(?:es?|ing|ten)(?: into)?|nibbl(?:es?|ed|ing)(?: on)?|chew(?:s|ed|ing)?(?: on)?|scoff(?:s|ed|ing)?|inhal(?:es?|ed|ing))\b/g],
  ["overtake", /\b(?:overtak(?:es?|ing|en)|overtook|pass(?:es|ed|ing)?(?: by)?|fl(?:ies|ew|ying) past|zoom(?:s|ed|ing)? past|goes past|went past|speed(?:s|ing)? past|sped past|runs? past|ran past|gets? (?:ahead|in front) of|beat(?:s|ing)?|storm(?:s|ed)? past)\b/g],
  ["throw", /\b(?:throw(?:s|n|ing)?|threw|hurl(?:s|ed|ing)?|lob(?:s|bed|bing)?|chuck(?:s|ed|ing)?|toss(?:es|ed|ing)?|fling(?:s|ing)?|flung|launch(?:es|ed|ing)?|fir(?:es?|ed|ing)|shoot(?:s|ing)?|shot|pelt(?:s|ed|ing)?|sling(?:s|ing)?|slung|spit(?:s|ting)?|pour(?:s|ed|ing)?|dump(?:s|ed|ing)?)\b/g],
  ["ride", /\b(?:rid(?:es?|ing|den)(?: on)?|rode(?: on)?|driv(?:es?|ing|en)|drove|hop(?:s|ped|ping)? (?:on|in)(?:to)?|jump(?:s|ed|ing)? (?:on|in)(?:to)?|leap(?:s|t|ing)? (?:on|in)(?:to)?|climb(?:s|ed|ing)? (?:on|in|aboard)(?:to)?|get(?:s|ting)? (?:on|in|onto|into)|got (?:on|in|onto|into)|board(?:s|ed|ing)?|hijack(?:s|ed|ing)?|mount(?:s|ed|ing)?|pilot(?:s|ed|ing)?|steer(?:s|ed|ing)?|fl(?:ies|y|ew|ying) (?:a|an|the|his|her|in a|on a)|piggybacks?(?: on)?|gets? a (?:lift|ride) (?:from|on|with)|surf(?:s|ed|ing)?(?: on)?|takes? (?:a|an|the))\b/g],
  ["wear", /\b(?:wear(?:s|ing)?|wore|put(?:s|ting)? on|tr(?:ies|y|ied) on|dress(?:es|ed) in)\b/g],
  ["hug", /\b(?:hug(?:s|ged|ging)?|cuddl(?:es?|ed|ing)(?: with)?|kiss(?:es|ed|ing)?|high.?fiv(?:es?|ed|ing)|holds? hands with|embrac(?:es?|ed|ing)|marr(?:ies|y|ied)|dances? with|befriends?|shakes? hands with)\b/g],
  ["fight", /\b(?:fight(?:s|ing)?(?: with)?|fought(?: with)?|wrestl(?:es?|ed|ing)(?: with)?|battl(?:es?|ed|ing)(?: with)?|brawl(?:s|ed|ing)?(?: with)?|argu(?:es?|ed|ing) with|duel(?:s|led|ling)?(?: with)?|box(?:es|ed|ing)? with)\b/g],
  ["hit", /\b(?:(?:land(?:s|ed|ing)?|fall(?:s|ing)?|fell|drop(?:s|ped|ping)?|crash(?:es|ed|ing)?(?: down)?|sit(?:s|ting)?|sat|rain(?:s|ed|ing)?(?: down)?|stomp(?:s|ed|ing)?|collaps(?:es?|ed|ing)|tumbl(?:es?|ed)|plumm?et(?:s|ed)?) (?:right |straight |directly )?(?:down )?(?:on|onto|upon)(?: top of)?|hit(?:s|ting)?|crush(?:es|ed|ing)?|squash(?:es|ed|ing)?|flatten(?:s|ed|ing)?|squish(?:es|ed|ing)?|run(?:s|ning)? over|ran over|knock(?:s|ed|ing)?(?: (?:over|down|out))?|kick(?:s|ed|ing)?|punch(?:es|ed|ing)?|slap(?:s|ped|ping)?|smack(?:s|ed|ing)?|push(?:es|ed|ing)?|shov(?:es?|ed|ing)|tackl(?:es?|ed|ing)|attack(?:s|ed|ing)?|whack(?:s|ed|ing)?|wallop(?:s|ed|ing)?|bonk(?:s|ed|ing)?|smash(?:es|ed|ing)?|elbow(?:s|ed|ing)?|bump(?:s|ed|ing)?|tripp?(?:s|ed|ing)?|bowl(?:s|ed) over|body.?slam(?:s|med)?|bull?doz(?:es?|ed|ing)|karate.?chop(?:s|ped)?|clobber(?:s|ed|ing)?|sting(?:s|ing)?|stung|peck(?:s|ed|ing)?)\b/g],
  ["get", /\b(?:find(?:s|ing)?|found|grab(?:s|bed|bing)?|pick(?:s|ed|ing)? up|receiv(?:es?|ed|ing)|buy(?:s|ing)?|bought|steal(?:s|ing)?|stole|stolen|pull(?:s|ed|ing)? out|discover(?:s|ed|ing)?|carr(?:ies|y|ied|ying)|hold(?:s|ing)?|held|us(?:es?|ed|ing)|collect(?:s|ed|ing)?|win(?:s|ning)?|won|borrow(?:s|ed|ing)?|rent(?:s|ed|ing)?|order(?:s|ed|ing)?|orders?|whips? out|unleash(?:es|ed)?|summon(?:s|ed|ing)?|play(?:s|ed|ing)?|meets?|met|has|have|had|gets?|got|given|with|brings?|brought|need(?:s|ed)?|wants?|equips?|inherits?)\b/g],
  ["dropIn", /\b(?:appear(?:s|ed|ing)?|show(?:s|ed|ing)? up|arriv(?:es?|ed|ing)|drop(?:s|ped|ping)?(?: in| down)?|fall(?:s|ing)? from the sky|lands?|landed|spawn(?:s|ed|ing)?|is on the track|on the (?:track|road|course)|(?:in|blocks?|blocking) the way|here comes?|there(?:'s| is| are)|look out|watch out(?: for)?|enters?|joins?|rolls? (?:in|onto|across))\b/g],
];

/** One-racer effects. Order matters here too. */
const SELF: [EffectId, RegExp][] = [
  ["ufo", /\b(?:abduct\w*|beamed up|aliens? (?:take|takes|took|steal|steals|kidnap|grab)\w*|(?:taken|kidnapped|stolen|grabbed|snatched|captured) by (?:the |some |an? )?(?:aliens?|ufos?|martians?)|ufos?|aliens|martians?)\b/g],
  ["love", /\b(?:(?:falls?|fell|falling) (?:madly |deeply |head over heels )?in love|in love|lovestruck|smitten)\b/g],
  ["sleep", /\b(?:(?:falls?|fell|falling|fast|goes to|went to|gone to|puts?|put) (?:\uE000 )?(?:to )?(?:asleep|sleep)|asleep|sleep(?:s|ing|y)?|slept|nap(?:s|ping)?|takes? a (?:quick |little |power )?(?:nap|snooze|rest|break)|snooz\w*|snor\w*|doz\w*(?: off)?|nods? off|passes out|passed out|faints?|fainted)\b/g],
  ["hole", /\b(?:(?:falls?|fell|falling|drops?|disappears?|vanish\w*|tumbles?) (?:down|into|through|in) (?:a |an |the )?(?:big |huge |massive |giant |deep |open )?(?:black )?(?:hole|manhole|trapdoor|trap door|sewer|pit|ditch|well|portal|drain)|trap ?door|manhole|sinkhole|swallowed by the (?:ground|earth))\b/g],
  ["backwards", /\b(?:(?:the )?wrong (?:way|direction)|backwards?|in reverse|revers(?:es?|ed|ing)|u.?turn|turns? (?:around|back)|turned (?:around|back)|moonwalk\w*|retreat\w*|goes back|going back|runs? back)\b/g],
  ["dropback", /\b(?:(?:falls?|fell|falling|drops?|dropped|dropping|slips?|lag\w*) (?:way |right |far )?(?:behind|back)|(?:in|into|to) (?:dead )?last(?: place)?|los(?:es|ing)(?: the race)?|gives? up|quits?|gave up)\b/g],
  ["lead", /\b(?:(?:takes?|took|taking|into|in|grabs?|steals?|regains?|snatch\w*|goes? (?:in)?to) the lead|(?:in|into|to) (?:the )?(?:front|first(?: place)?|pole position)|wins?(?: the race| it(?: all)?)?|winning|won|victory|comes? (?:from behind|back)|come ?back|pulls? (?:ahead|away|in front)|overtakes? (?:everyone|everybody|them all|the (?:pack|field|lot))|leads?|leading)\b/g],
  ["fire", /\b(?:(?:on|catch(?:es)?|caught|set on|sets?) fire|fire|flam(?:es?|ing)|burn(?:s|ing|t)?|ablaze|combusts?|combusting|ignit\w*|roast\w*|cooked)\b/g],
  ["explode", /\b(?:explo(?:des?|ded|ding|sion|sions)|blows? up|blew up|blown up|detonat\w*|kaboom|boom|erupts?)\b/g],
  ["zap", /\b(?:(?:struck|hit|zapped|fried) by (?:a (?:bolt of )?)?lightning|lightning (?:strikes?|hits?|bolt)|electrocuted|zap(?:s|ped)?|tasered)\b/g],
  ["freeze", /\b(?:fr(?:eezes?|oze|ozen|eezing)(?: solid)?|block of ice|turns? to ice|iced)\b/g],
  ["teleport", /\b(?:teleport\w*|warps?|warped|time.?travel\w*|vanish(?:es|ed)?|disappear(?:s|ed)?|quantum leaps?|through a (?:portal|wormhole)|portal)\b/g],
  ["ghost", /\b(?:invisible|invisibility|transparent|see.?through|fades? away|ghostly)\b/g],
  ["giant", /\b(?:(?:turns?|becomes?|grows?|goes|gets?|is|now|suddenly|grew) (?:really |very |absolutely |totally |so |into an? )?(?:giant|huge|massive|enormous|gigantic|big|bigger|colossal|humongous|ginormous|tall)|grow(?:s|ing)?|grew|gigantic|supersi[sz]ed?|inflat\w*|swells?)\b/g],
  ["tiny", /\b(?:(?:turns?|becomes?|goes|gets?|is|now|suddenly) (?:really |very |absolutely |totally |so )?(?:tiny|small|smaller|miniature|microscopic|little|teeny)|shr(?:inks?|ank|unk|inking)|minuscule|itty.?bitty)\b/g],
  ["clone", /\b(?:clon(?:es?|ed|ing)|multipl(?:y|ies|ied)|duplicat\w*|splits? (?:in|into) (?:two|three|half)|copies (?:him|her|it)self|there are (?:two|three|four|five) (?:of|moose|\uE000))\b/g],
  ["fart", /\b(?:fart(?:s|ed|ing)?|passes gas|toots?|burp(?:s|ed|ing)?|belch\w*|gassy|parps?)\b/g],
  ["cry", /\b(?:cr(?:ies|y|ied|ying)|sob(?:s|bed|bing)?|weep(?:s|ing)?|wept|tears?|heartbroken|sad|depressed|emotional|upset|has a breakdown|existential crisis|sulk\w*)\b/g],
  ["phone", /\b(?:(?:takes?|gets?|answers?|on|checks?|makes?|checking|looks? at) (?:a |an |the |his |her |its |their )?(?:phone(?: call)?|call|selfie|text|email|e.?mails?|texts|instagram|tiktok|twitter|voicemail|zoom call|meeting)|selfies?|phone call|texting|scroll(?:s|ing)|emails?|stuck in a meeting|meeting)\b/g],
  ["stop", /\b(?:stop(?:s|ped|ping)?(?: dead| moving)?|halts?|pauses?|paused|stands? still|red light|waits?|waiting|refuses? to (?:move|run|race)|ties? (?:his|her|its|their) shoe\w*|toilet break|bathroom break|pee|wee)\b/g],
  ["stuck", /\b(?:(?:gets? |got |is )?stuck(?: in \w+(?: \w+)?)?|mud(?:dy)?|quicksand|trapped|sink(?:s|ing)|sank|swamp|bogged down|gets? lost in|tangled(?: up)?|traffic(?: jam)?)\b/g],
  ["dizzy", /\b(?:dizzy|confused|confusion|lost|drunk|tipsy|wobbl\w*|bewildered|disoriented|hallucinat\w*|goes cross.?eyed|forgets?(?: where| how| what| why)?(?: \w+){0,4}|gets? distracted|distracted|hypnoti[sz]ed)\b/g],
  ["tired", /\b(?:tired|exhausted|out of (?:breath|energy|steam|puff|gas|fuel)|slow(?:s|ed|ing)?(?: down)?|slow|knackered|puffed|runs? out of|struggl\w*|limp(?:s|ed|ing)?|crawl(?:s|ed|ing)?|cramp(?:s|ing)?|hurts? (?:his|her|its|their)(?: \w+)?|too old for this)\b/g],
  ["dance", /\b(?:danc(?:es?|ed|ing)|boogies?|breakdanc\w*|twerk\w*|floss(?:es|ing)?|dab(?:s|bed|bing)?|conga|does the (?:macarena|worm|robot|floss|moonwalk|splits)|shows? off|showing off|groov\w*|busts? a move|does (?:a |some )?(?:ballet|yoga|cartwheels?))\b/g],
  ["sing", /\b(?:sing(?:s|ing)?|sang|karaoke|raps|rapping|hums?|humming|bursts? into song|yodel\w*|serenad\w*|whistl(?:es|ing))\b/g],
  ["spin", /\b(?:spin(?:s|ning)?(?: out)?|spun(?: out)?|twirl\w*|barrel roll|somersault\w*|backflip\w*|front ?flip\w*|flips?|flipped|cartwheel\w*|pirouett\w*|drift(?:s|ed|ing)?|does a flip)\b/g],
  ["celebrate", /\b(?:celebrat\w*|cheers?|cheering|waves?(?: at| to)?(?: the crowd)?|happy|thrilled|delighted|bows?|takes? a bow|blows? kisses|laugh\w*|giggl\w*|poses?)\b/g],
  ["angry", /\b(?:angry|furious|mad|rag(?:es?|ing)|fuming|livid|goes? (?:berserk|crazy|mental|nuts|wild|ballistic|feral|super saiyan)|loses? (?:it|his mind|her mind|his temper|her temper)|snaps?|storms? off|revenge|hulks? out)\b/g],
  ["scared", /\b(?:scared|panic(?:s|ked|king)?|terrified|frightened|screams?|screaming|freaks? out|freaking out|runs? for (?:his|her|its|their) lives?|runs? for (?:his|her|its|their) life|sees? a ghost|haunted|paranoid|spooked|startled)\b/g],
  ["fly", /\b(?:fl(?:y|ies|ew|ying)(?: away| off| high| through the air)?|takes? off|took off|taking off|grows? wings|soar(?:s|ed|ing)?|levitat\w*|airborne|lifts? off|blasts? off|glid(?:es?|ing)|float(?:s|ed|ing)?|into (?:space|orbit)|to the moon)\b/g],
  ["jump", /\b(?:jump(?:s|ed|ing)?|leap(?:s|t|ed|ing)?|hop(?:s|ped|ping)?|bounc(?:es?|ed|ing)|vault(?:s|ed|ing)?|hurdl\w*|skips?)\b/g],
  ["boost", /\b(?:speed(?:s|ing)?(?: up)?|sped(?: up)?|sprint(?:s|ed|ing)?|accelerat\w*|fast(?:er|est)?|quick(?:er|ly)?|zoom(?:s|ed|ing)?|bolt(?:s|ed|ing)?|dash(?:es|ed|ing)?|rac(?:es?|ing) (?:ahead|forward|off)|charg(?:es?|ed|ing)(?: ahead| forward)?|turbo\w*|nitro\w*|boost\w*|rockets? (?:ahead|forward|off|away)|catch(?:es|ing)? up|caught up|hits? the gas|second wind|super ?speed|lightning speed|runs? (?:like|really|so)(?: \w+)*|flying|steroids|pumped up|surges?|surging|adrenaline|goes? for it|gallop\w*|kicks? it up|hulk)\b/g],
  ["trip", /\b(?:trip(?:s|ped|ping)?(?: up)?|stumbl\w*|slip(?:s|ped|ping)?|fall(?:s|ing)?(?: over| flat| down| off)?|fell(?: over| flat| down| off)?|faceplant\w*|face.?plant\w*|tumbl\w*|wip(?:es?|ed) out|collaps\w*|crash(?:es|ed|ing)?|topples?|toppled|goes down|went down|goes flying|eats? dirt|eats? it|knocked (?:out|over|down)|breaks? (?:his|her|its|a) \w+|injur\w*|banana|dies|died|dead|is down|down goes)\b/g],
];

const WORLD: [EffectId, RegExp][] = [
  ["lowgravity", /\b(?:(?:low|no|zero|anti|less) ?-?gravity|gravity (?:turns? off|is off|stops?|fails?|disappears?|is gone|switches off)|on the moon|in space|weightless)\b/g],
  ["slowmo", /\b(?:slow.?mo(?:tion)?|in slow motion|time slows?(?: down)?|bullet time)\b/g],
  ["lava", /\b(?:(?:the )?(?:floor|ground|track|road) (?:is|turns? (?:in)?to|becomes?)(?: now)? (?:hot )?lava|lava|molten)\b/g],
  ["earthquake", /\b(?:earth ?quake|quake|(?:the )?ground (?:shakes?|is shaking|starts? shaking|trembles?|opens up)|tremors?|stampede|avalanche|rumbl\w*)\b/g],
  ["storm", /\b(?:thunder\w*|lightning|storms?|hurricanes?|tornado(?:es)?|cyclones?|typhoons?|tempest)\b/g],
  ["snow", /\b(?:snow(?:s|ing|ed|y)?|blizzard|hail(?:s|ing)?|winter|ice age|icy)\b/g],
  ["rain", /\b(?:rain(?:s|ing|ed|y)?|pour(?:s|ing) (?:down|with rain)|downpour|monsoon|wet|flood(?:s|ed|ing)?|drizzl\w*|bucketing down|umbrellas)\b/g],
  ["night", /\b(?:night(?:time|fall)?|midnight|(?:gets?|goes|goes all|turns?|it's|is|getting|all) dark|darkness|lights (?:go )?(?:out|off)|lights out|sun (?:goes down|sets)|sunset|eclipse|blackout|power cut)\b/g],
  ["disco", /\b(?:disco|party time|it's a party|rave|nightclub|drop the beat|dj|dance ?floor|party)\b/g],
  ["wind", /(?<!second )\b(?:tail ?wind|wind(?:s|y)?(?: picks up)?|gusts?|gale|breeze)\b/g],
  ["fog", /\b(?:fog(?:gy)?|mist(?:y)?|smog|clouds? (?:roll|descend)\w*|can't see (?:a thing|anything))\b/g],
  ["confetti", /\b(?:confetti|fireworks|streamers|crowd (?:goes|is going) (?:wild|crazy|nuts|mad|mental)|the crowd (?:roars?|cheers?|erupts?)|applause|standing ovation|mexican wave)\b/g],
  ["clear", /\b(?:sun(?:ny|shine)?(?: comes out)?|sky clears|(?:clear|blue) sk(?:y|ies)|stops? (?:raining|snowing)|back to normal|daytime|daylight|sunrise|morning)\b/g],
];

const EVERYONE_WORDS = /\b(?:everyone|everybody|every single one|all of them|they all|all the racers|all racers|all six|the (?:whole |entire )?(?:pack|field|lot|racers|runners|group|gang)|the whole race|(?:all|each) of (?:them|you)|nobody is safe)\b/g;
const LEADER_WORDS = /\b(?:the leader|the front ?runner|(?:whoever|whoever's|the one|the racer|the runner) (?:is )?(?:winning|leading|in (?:the lead|front|first(?: place)?))|first place|the winner|number one)\b/g;
const LAST_WORDS = /\b(?:the (?:one|racer|runner) (?:at the back|in last(?: place)?)|whoever(?:'s| is) (?:last|losing|at the back|in last(?: place)?)|last place|the loser|the back ?marker|dead last)\b/g;
const PRONOUN = /\b(?:he|she|him|her|it|himself|herself|itself)\b(?!'?s\b)/g;

const GIANT = /^(?:giant|huge|massive|enormous|gigantic|colossal|humongous|big|ginormous|oversized)$/;
const TINY = /^(?:tiny|small|little|miniature|mini|baby|microscopic|teeny)$/;

function singular(word: string): string[] {
  const out = [word];
  if (word.endsWith("ies")) out.push(`${word.slice(0, -3)}y`);
  if (word.endsWith("ves")) out.push(`${word.slice(0, -3)}f`, `${word.slice(0, -3)}fe`);
  if (word.endsWith("es")) out.push(word.slice(0, -2));
  if (word.endsWith("s") && !word.endsWith("ss")) out.push(word.slice(0, -1));
  return out;
}

function lookupThing(words: string[]): string | null {
  const head = words.slice(0, -1);
  for (const last of singular(words[words.length - 1]!)) {
    const name = [...head, last].join(" ");
    if (THINGS.has(name)) return name;
  }
  return null;
}

export function normalise(text: string): string {
  return text
    .toLowerCase()
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\uE000]/g, "")
    .replace(/[^a-z0-9'.,;:!?\s-]/g, " ")
    .replace(/(\w)-(?=\w)/g, (_, c: string) => `${c} `)
    .replace(/\b(t) rex\b/g, "t-rex")
    .replace(/\s+/g, " ")
    .trim();
}

interface Clause { text: string; entities: Entity[] }

/** Find racers and things, and swap each for one marker character. */
function mark(text: string, lastRacer: { who: number | null }): Clause {
  const claim: Token[] = [];
  const taken = (s: number, e: number) => claim.some((t) => s < t.end && e > t.start);
  const add = (re: RegExp, who: number) => {
    for (const m of text.matchAll(re)) if (!taken(m.index, m.index + m[0].length)) claim.push({ start: m.index, end: m.index + m[0].length, entity: { type: "racer", who } });
  };
  add(EVERYONE_WORDS, EVERYONE);
  add(LEADER_WORDS, LEADER);
  add(LAST_WORDS, LAST);

  const abduction = /\b(?:abduct|beam|kidnap|tak|took|steal|stole|grab|snatch|captur)\w*/.test(text) && /\b(?:aliens?|ufos?|martians?)\b/.test(text);
  const words = [...text.matchAll(/[a-z0-9-]+(?:'[a-z]+)?/g)].map((m) => ({ raw: m[0], w: m[0].replace(/'s?$|'[a-z]+$/, ""), start: m.index, end: m.index + m[0].length }));
  for (let i = 0; i < words.length; i++) {
    const word = words[i]!;
    if (taken(word.start, word.end)) continue;
    if (abduction && /^(?:aliens?|ufos?|martians?)$/.test(word.w)) continue;
    const racer = ALIAS.get(word.w);
    // "a wheel of cheese" and "toast" the racer versus "toaster" the thing.
    for (let n = Math.min(LONGEST_THING, words.length - i); n >= 1; n--) {
      const run = words.slice(i, i + n);
      if (run.some((r) => taken(r.start, r.end))) continue;
      const thing = lookupThing(run.map((r) => r.w));
      if (!thing || (n === 1 && (racer !== undefined || VERB_LOOKALIKE.has(word.raw)) && !hasArticle(words, i))) continue;
      const before = words[i - 1]?.w ?? "";
      const size = GIANT.test(before) ? "giant" : TINY.test(before) ? "tiny" : undefined;
      const start = size ? words[i - 1]!.start : word.start;
      claim.push({ start, end: run[n - 1]!.end, entity: size ? { type: "thing", thing, size } : { type: "thing", thing } });
      i += n - 1;
      break;
    }
    if (racer !== undefined && !taken(word.start, word.end)) claim.push({ start: word.start, end: word.end, entity: { type: "racer", who: racer } });
  }

  claim.sort((a, b) => a.start - b.start);
  let previous = lastRacer.who;
  for (const m of text.matchAll(PRONOUN)) {
    if (taken(m.index, m.index + m[0].length)) continue;
    const before = claim.filter((t) => t.end <= m.index && t.entity.type === "racer").pop();
    const who = before?.entity.type === "racer" ? before.entity.who : previous;
    // "it" is only a racer when one was just named: "it snows" is the weather.
    if (who === null || who === undefined || (m[0] === "it" && !before)) continue;
    claim.push({ start: m.index, end: m.index + m[0].length, entity: { type: "racer", who } });
    claim.sort((a, b) => a.start - b.start);
  }
  for (const t of claim) if (t.entity.type === "racer") previous = t.entity.who;
  lastRacer.who = previous;

  let out = "";
  let at = 0;
  for (const t of claim) {
    out += text.slice(at, t.start) + ENTITY;
    at = t.end;
  }
  return { text: out + text.slice(at), entities: claim.map((t) => t.entity) };
}

/** Words that are both a thing and something a caster says as a verb. */
const VERB_LOOKALIKE = new Set(["swing", "swings", "slide", "slides", "drill", "hammer", "hammers", "paint", "kiss", "honey", "jam", "ram", "rams", "ducks", "bat", "bugs", "dog", "fish", "worm", "skate", "skates", "ski", "skis", "rocket", "rockets", "storm", "spiders", "can", "present", "bear", "bears", "crane", "chips", "fan", "egg", "eggs", "bolt", "screw", "whistle", "whistles", "swan", "kite", "crow", "grapes", "saw", "nail", "badger", "badgers", "parrot", "hound", "pen", "glue", "whisk", "whisks", "hoover", "mop", "boot", "fires"]);
const hasArticle = (words: { w: string }[], i: number) => /^(?:a|an|the|some|two|three|four|five|another|his|her|its|their|of|giant|huge|tiny|massive|flying|angry|my|with|by)$/.test(words[i - 1]?.w ?? "");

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

const NEGATED = /(?:\bnot|n't|\bnever|\balmost|\bnearly|\brefuses to|\bwithout)\s*(?:\w+\s)?$/;

export function parseCall(input: string, context: { lastRacer?: number | null } = {}): ParseResult {
  const text = normalise(input);
  const memory = { who: context.lastRacer ?? null };
  const events: GameEvent[] = [];
  const unmatched: { who: number; text: string }[] = [];
  /** Who the last event was about, for "... and falls asleep". */
  let carry: number[] = [];
  /** Racers named with no verb yet, for "Moose and Crab fall asleep". */
  let pending: number[] = [];

  const parts = text.split(/[.,;:!?]+|\b(?:and then|then|but|while|whilst|meanwhile|because|so|when|until|before|after that|and|plus|as)\b(?! (?:place|if|well)\b)/).map((p) => p.trim()).filter(Boolean);
  for (const part of parts) {
    if (events.length >= MAX_EVENTS_PER_CALL) break;
    const clause = mark(part, memory);
    const got = parseClause(clause, pending.length > 0 ? pending : carry, pending);
    const racers = clause.entities.flatMap((e) => (e.type === "racer" ? [e.who] : []));
    if (got.length > 0) {
      events.push(...got);
      if (racers.length > 0) carry = [racers[0]!];
      pending = [];
      unmatched.length = 0;
    } else if (racers.length > 0) {
      const nameOnly = clause.text.replace(/\b(?:the|and|now|oh|no|here|comes?)\b|[^a-z]/g, "").length === 0;
      pending = nameOnly ? [...pending, ...racers] : [];
      carry = [racers[0]!];
      unmatched.push({ who: racers[0]!, text: part });
    }
  }

  const clean = dedupe(events).slice(0, MAX_EVENTS_PER_CALL);
  if (clean.length > 0) return { events: clean, improvised: false };
  const miss = unmatched[0];
  if (!miss) return { events: [], improvised: false };
  // A racer was named but the verb is new to us. Do something, always the same something.
  const spare: EffectId[] = ["dance", "spin", "jump", "dizzy", "celebrate", "boost"];
  let h = 7;
  for (const c of miss.text) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return { events: [{ effect: spare[h % spare.length]!, who: miss.who }], improvised: true };
}

function parseClause(clause: Clause, waiting: number[], pending: number[]): GameEvent[] {
  const { text, entities } = clause;
  const at: number[] = [];
  for (let i = 0; i < text.length; i++) if (text[i] === ENTITY) at.push(i);
  const list = entities.map((entity, i) => ({ entity, at: at[i]! }));
  const racers = list.filter((e) => e.entity.type === "racer");
  const things = list.filter((e) => e.entity.type === "thing");
  const events: GameEvent[] = [];

  // Two entities (or one plus a racer from the last clause) joined by a verb.
  if (things.length > 0 || racers.length > 1 || (racers.length === 1 && waiting.length > 0)) {
    const { found } = scan(text, RELATIONS);
    const verbs = found.filter((f) => list.some((e) => e.at > f.start) || list.some((e) => e.at < f.start));
    for (const verb of pickVerbs(verbs)) {
      let before = list.filter((e) => e.at < verb.start).pop()?.entity;
      let after = list.find((e) => e.at >= verb.end)?.entity;
      const passive = new RegExp(`\\b${be}\\s(?:\\w+\\s)?$`).test(text.slice(0, verb.start)) && /^\s*(?:\w+\s){0,2}?(?:by|from|with)\b/.test(text.slice(verb.end));
      if (!before && waiting.length > 0) before = { type: "racer", who: waiting[0]! };
      if (passive) [before, after] = [after, before];
      const target = verb.id === "throw" ? list.filter((e) => e.at >= verb.end && e.entity.type === "racer")[0]?.entity : undefined;
      const event = relate(verb.id, before, after, target);
      if (event && !NEGATED.test(text.slice(0, verb.start))) events.push(event);
      if (events.length > 0) break;
    }
    if (events.length > 0) return events;
  }

  // "Moose is struck by lightning" is about Moose; "lightning!" is the weather.
  const struck = racers.length > 0 ? scan(text, SELF.filter(([id]) => id === "zap")) : { found: [], rest: text };
  const world = scan(struck.rest, WORLD);
  const self = { found: [...struck.found, ...scan(world.rest, SELF).found] };

  if (things.length > 0) {
    // "Shark!" or "a piano on the track": it drops in near whoever was mentioned.
    const thing = things[0]!.entity as Extract<Entity, { type: "thing" }>;
    const racer = racers[0]?.entity as Extract<Entity, { type: "racer" }> | undefined;
    const speaksOfRacer = racer !== undefined && self.found.length > 0;
    if (!speaksOfRacer) {
      if (racer) return [gain(racer.who, thing)];
      const near = waiting[0];
      const pickup = /^(?:with|has|and|plus|on|in|riding|holding)\b/.test(text);
      if (near !== undefined && pickup) return [gain(near, thing)];
      return [{ effect: "spawn", ...(near !== undefined ? { who: near } : {}), ...thingOf(thing) }];
    }
  }

  for (const verb of self.found) {
    if (NEGATED.test(text.slice(0, verb.start))) continue;
    const beforeRacers = racers.filter((e) => e.at < verb.start);
    // "Freeze Kevin" and "aliens abduct Grandma" name the racer after the verb.
    const pick = beforeRacers.length > 0 ? [beforeRacers[beforeRacers.length - 1]!] : racers.slice(0, 1);
    const named = pick.map((e) => (e.entity as { who: number }).who);
    const whos = named.length > 0 ? [...pending, ...named] : waiting.length > 0 ? waiting : world.found.length > 0 ? [] : [LEADER];
    for (const who of new Set(whos)) events.push({ effect: verb.id, who });
    if (events.length > 0) break;
  }
  for (const w of world.found) {
    if (events.length === 0 || racers.length === 0) events.push({ effect: w.id });
    break;
  }
  return events;
}

/** Specific verbs beat vague ones: "gets hit by" is a hit, not a get. */
function pickVerbs(found: Found<Voice>[]): Found<Voice>[] {
  const vague = (v: Voice) => v === "get" || v === "dropIn";
  return [...found.filter((f) => !vague(f.id)), ...found.filter((f) => f.id === "get"), ...found.filter((f) => f.id === "dropIn")];
}

type Thing = Extract<Entity, { type: "thing" }>;
const thingOf = (t: Thing) => (t.size ? { thing: t.thing, size: t.size } : { thing: t.thing });

/** What picking something up does depends on what it is. */
function gain(who: number, t: Thing): GameEvent {
  const category = THINGS.get(t.thing);
  const effect: EffectId = category === "food" ? "eat" : category === "vehicle" ? "ride" : category === "creature" ? "chasedBy" : "hold";
  return { effect, who, ...thingOf(t) };
}

function relate(voice: Voice, a: Entity | undefined, b: Entity | undefined, throwAt: Entity | undefined): GameEvent | null {
  if (voice === "dropIn") {
    const t = a?.type === "thing" ? a : b?.type === "thing" ? b : null;
    const r = a?.type === "racer" ? a : b?.type === "racer" ? b : null;
    return t ? { effect: "spawn", ...(r ? { who: r.who } : {}), ...thingOf(t) } : null;
  }
  if (voice === "throw") {
    if (a?.type !== "racer") return null;
    const t = b?.type === "thing" ? b : null;
    if (t && throwAt?.type === "racer" && throwAt.who !== a.who) return { effect: "throw", who: a.who, other: throwAt.who, ...thingOf(t) };
    if (t) return gain(a.who, t);
    if (b?.type === "racer" && b.who !== a.who) return { effect: "kick", who: a.who, other: b.who };
    return null;
  }
  if (a?.type === "racer" && b?.type === "racer") {
    if (a.who === b.who) return null;
    const pair: Partial<Record<Voice, EffectId>> = {
      hit: "kick", tripOver: "kick", chase: "chase", eat: "kick", ride: "piggyback", become: "swap", swap: "swap", hug: "hug", love: "love", overtake: "overtake", fight: "fight",
    };
    const effect = pair[voice];
    return effect ? { effect, who: a.who, other: b.who } : null;
  }
  if (a?.type === "racer" && b?.type === "thing") {
    const t = thingOf(b);
    switch (voice) {
      case "hit": case "tripOver": case "fight": return { effect: "tripOver", who: a.who, ...t };
      case "eat": return { effect: "eat", who: a.who, ...t };
      case "ride": return { effect: THINGS.get(b.thing) === "food" ? "eat" : "ride", who: a.who, ...t };
      case "become": return { effect: "become", who: a.who, ...t };
      case "wear": return { effect: "wear", who: a.who, ...t };
      case "love": case "hug": return { effect: "love", who: a.who, ...t };
      case "chase": return { effect: "chasedBy", who: a.who, ...t };
      case "overtake": return { effect: "boost", who: a.who };
      case "swap": return { effect: "become", who: a.who, ...t };
      case "get": return gain(a.who, b);
      default: return null;
    }
  }
  if (a?.type === "thing" && b?.type === "racer") {
    const t = thingOf(a);
    switch (voice) {
      case "chase": return { effect: "chasedBy", who: b.who, ...t };
      case "eat": return { effect: "eatenBy", who: b.who, ...t };
      case "hit": case "tripOver": case "fight": return { effect: "drop", who: b.who, ...t };
      case "love": case "hug": return { effect: "love", who: b.who, ...t };
      case "ride": return { effect: "drop", who: b.who, ...t };
      case "get": return null;
      default: return { effect: "spawn", who: b.who, ...t };
    }
  }
  if (a?.type === "thing" && !b) return voice === "hit" ? { effect: "spawn", ...thingOf(a) } : null;
  return null;
}

function dedupe(events: GameEvent[]): GameEvent[] {
  const seen = new Set<string>();
  return events.filter((e) => {
    const key = JSON.stringify([e.effect, e.who, e.other, e.thing]);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}


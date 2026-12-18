// Builds shared/things.ts: the allow-list of things a caster can shout into
// existence. Only words on this list are ever drawn or shown publicly, so a
// stranger can't get a real person, a slur or a weapon onto the museum wall.
//
// Sources: WordNet 3.1 concrete nouns, kept only if they are common in film
// subtitles (SUBTLEX-US), plus a hand-written list of fun things.
//
//   node scripts/build-things.mjs <wordnet dict dir> <subtlex index.json>
import { readFileSync, writeFileSync } from "node:fs";

const [dict, subtlexPath] = process.argv.slice(2);
const subtlexWordFrequencies = JSON.parse(readFileSync(subtlexPath, "utf8"));
const freq = new Map();
for (const { word, count } of subtlexWordFrequencies) freq.set(word.toLowerCase(), Math.max(count, freq.get(word.toLowerCase()) ?? 0));

const CONCRETE = new Set(["05", "06", "13", "17", "20"]);
const synsets = new Map();
for (const line of readFileSync(`${dict}/data.noun`, "latin1").split("\n")) {
  if (!line || line.startsWith(" ")) continue;
  const p = line.split(" | ")[0].split(" ");
  const n = parseInt(p[3], 16);
  const words = Array.from({ length: n }, (_, i) => p[4 + i * 2]);
  const base = 5 + n * 2;
  const parents = [];
  for (let i = 0; i < parseInt(p[base - 1], 10); i++) {
    if (p[base + i * 4].startsWith("@")) parents.push(p[base + i * 4 + 1]);
  }
  synsets.set(p[0], { lex: p[1], words, parents });
}
const ancestors = (id, seen = new Set()) => {
  if (seen.has(id)) return seen;
  seen.add(id);
  for (const parent of synsets.get(id)?.parents ?? []) ancestors(parent, seen);
  return seen;
};

const UNSAFE_ANCESTORS = new Set([
  "weapon", "weaponry", "ammunition", "explosive_device", "explosive", "drug", "controlled_substance",
  "contraceptive", "instrument_of_punishment", "instrument_of_execution", "instrument_of_torture",
  "tobacco", "roll_of_tobacco", "smoking_mixture", "undergarment", "lingerie", "pharmaceutical", "medicine",
  "tomb", "grave", "brothel", "prison", "correctional_institution", "structure", "area", "location",
  "region", "geological_formation", "body_of_water", "land", "way", "facility", "building_complex",
  "room", "surface", "opening", "layer", "line", "excavation", "enclosure", "extraterrestrial_object",
  "fabric", "creation", "decoration", "commodity", "female_mammal", "microorganism", "plant_part",
]);
// Real things inside a rejected group that are fun and safe.
const BLOCK = new Set(`ass jackass cock tit tits bitch pussy crack joint fag faggot dyke chink coon ape monkey gorilla baboon
ho pimp whore hooker slut dick prick pecker wang boob boobs balls nuts beaver booby hooters dildo condom vibrator
drug pot weed grass coke heroin dope crystal acid speed noose gallows coffin casket cross crucifix idol corpse
thing things stuff object objects item items piece pieces part parts side end top bottom back front middle center
place house home way road street track course lane line lines finish start race races lead point points mark set
game show play act scene shot shots hit run fall trip slip jump fly drop push pull kick stop turn walk drive ride
round break spot hole corner area space room floor ground wall roof land earth world sky sea ocean lake river beach
water fire air ice snow rain wind light lights dark sun moon star stars cloud mud sand dust smoke rock stone
man men woman women guy guys kid kids baby boy girl people person human head hand face foot leg arm body eye
tail wing wings fur skin bone blood hair horn horns shell egg-laying male female pet animal animals creature
drink food meal dish lunch dinner breakfast supper snack plate fix mess bite sip feed
double single single-file set-up print copy card-carrying record tape film movie picture photo image sign letter
call phone ring bell-ringer button key keys lock bolt switch screen monitor network web net system computer-science
base bar club stand post camp court field yard park town city country state state-house hall church temple chapel
mosque synagogue altar bible flag uniform badge swastika jail cell cage chain chains cuffs handcuffs whip cane
medicine pill pills needle syringe cure patch plaster lead-in gas oil fuel powder paste cream lotion solution
black white red blue green yellow brown gray grey gold silver pink purple orange-colored
support cover case pack package load block bit bits plant plants crop hit-man wood iron steel metal plastic glass
second seconds minute minutes hour hours time times day days night nights morning last first leader winner loser
place-kicker bulk weight scale measure square circle box-office level stage platform deck bank bridge
moose toast toaster-oven pigeon crab grandma kevin goose chaser hunter lap banana-skin skin skins peel
home-plate wrong right left well spring fan match fly-by kit kitty-corner jet jets bull-run stock share trade can
general major minor private public spread charge draw seal-off current plain fair fine mean kind sort type
hood spade cracker slope gook zipperhead savage primitive oriental
chick chicks broad fox vixen stud mother sow`.split(/\s+/).filter(Boolean));

// Words the frequency filter lets through that make bad, rude or meaningless pictures,
// or that callers use as verbs.
for (const w of `adjutant admiral adult barker beef bot brent brill brit britt bronco bullock canine carcass cayman charger chat
clam comma coney cooter cows das down drake dug entire fang feline fetus filly fisher fitch gander gar giant greyhound hag hide hind
hogg homo hoof hound humans husky jay jenny knee lark liza loon louse mademoiselle mammal mankind mara maverick mavis medusa merlin
midge mina mite molly mount mustang mutant mutt nag nanny paw peewee pelt poultry pout predator prey primary pup puss queen redhead
relative ridley robin roebuck rump sawyer sheldrake slater soldier spawn starling steed steer stray stunt swine takin tom tick
vermin viper watchdog weaver whiff young livestock horseback snowflake cattle critter maggot thoroughbred swarm angry
appetizer baba banquet barbecue batter beverage bologna bran brat brittle brunch charlotte chew chile chilly chop chou chow chuck cisco
coho coloring concentrate cos crisp cuisine dainty danish delicacy dessert diet dodger dough dressing duff eater eats edible farce
fiber filet flan frank goody greens grinder grits grub hash hay helping herbal java kiss kosher lard leftovers limpet liver
lox luncheon malt marge mash matzo medallion menu milt mix mixer mixture mousse mouthful mulligan murphy napoleon nightcap
nourishment nutrition organs pap pasture patty pollack pollock pop potion produce provisions puff quahog quail ration refreshment relish
roast roe sage serving shake shank shellfish shin shoulder slice slop smelt special spud steamer sub sup swallow sweet swill
taffy takeout thigh tonic torpedo treat trifle tuck twister veal wedge weenie western wiener herring partridge slice stew
barge battleship bomber brig carrier clarence convertible corvette craft dandy destroyer diner dinky dolly dory electric express
fighter galley gig gurney hearse hulk jolly junk kamikaze launch lifeboat limited local pickup racer sedan semi shay shipping
technical transport transporter tug vehicle vessel warship auto freighter lorry-load buggy steamer
accelerator ace adder addition aerial alarm amulet andromeda annual antique apparatus arctic armor armour ash assembly attachment
autopilot backseat bait bale ball ballast bandage bark bars basin baton batting bbs beam beard bedpan beeper bender benny bent billy
birdie blackjack bladder blind blindfold bones booth brace braces brad brass brogan brush buck bumper bundle bunk burden bureau burner
bush butt buzzer caddy canopy canteen capsule card carton casing cassie cast cereal ceramic cheat chest china choke chum chute cinch
circuit clasp cleaner cleaver clip clipper clocks clockwork coca coco cole collar cologne columbo coma combine compact console container
containment contraption cooling cope coping cosmetic cosy cot counter covert cozy cradle cramp crusher crutch cuff curiosity daphne
dashboard davenport deathbed decker decoy deodorant detector detergent developer device diaphragm dickie die diesel digger dime disc
disk dispenser disposable dixie doorstep douche drape duffel duplicate elastic elbow elder element ell empty equipment erica
etcetera everlasting exhaust extinguisher eyeliner facing fell fetish fife filter firewall fitting fixing flagship flap flashing flats
flipper floppy fluff foil folder font footage four fraction frail funnel fuse gadget gag galaxy garter gauge gear gel gimmick girdle
glad governor grab graduate grail grand grip hamper handcuff handle harness harvest haywire headstone heater heather helm herb
hobby hoist holder holly holster honesty hop horror hub hull ignition imperial implant implement incubator ingredient inhaler insert
instrument intercom internet iris irons jasmine jig jimmy kern kingpin knife knot lash latex laurel leading lens lid lifesaver lighter
lighting lily liner ling lining link loading loop lounge lower lumber machine machinery magneto magnum mainframe makeup manger
marguerite marijuana marrow mascara mast may means medic membrane meter mic microchip microfilm mike milo mint mold moss motor mound
mum mute myrtle negative nipple objective overlapping overload override padding pale panel parcel pedestal perch peripheral
pew piling pitcher planner platter playback plumb pocket pocketbook pod pointer poke poker pole polygraph poppy porcelain portable
portfolio portion positive potty pressing probe protection pry puck putter quirt rape rapper rattle razor reactor receiver recorder
recording reed reel relic remote reset retractor revere reverse rib riddle rig rigging rim rings roach rod rook roost rosary rosemary
rouge roulette rumble rung runway sang sax scalpel scourge scum secondary segment sensor settle setup seven shades sharp shield shook
shooter shunt sights simple six skid slab slate sleeve smoother snip sonar soundtrack souvenir spare specs spectator sphere spike spoke
springer squash staff staging standby starter stein stick stinker stoop stopping straightaway strap strut subject suture swab synchro
tack tackle talisman taping tarot teddy tee telegraph ten thermostat thong thorn three throttle thumb ticker tidy timber timer timothy
tin tire-iron toby toe tool total tote tourniquet tracer trainer transit transponder trap tray trey trigger trivia trump turnout two
underlay upholstery upper upright upstairs urn vaccine valve vat veneer ventilation ventilator veronica vertical vial vibes viewer
voodoo waist ware warmer wash washer watch whatnot winch wire wiring wrapping wreckage jingle daisy violet rose-hip olive basil ginger
bell bow box-set cap case cape-cod club-foot iron ivy negative peg pew photo plug pod screw shuttle slide-rule slipper stair stool-pigeon
drug lash lice bondage clinic hemp opium poison poisoned vibes-man trojan anchorage`.split(/\s+/)) BLOCK.add(w);

const things = new Map(); // word -> category
const VEHICLE = new Set(["vehicle", "craft", "conveyance", "wheeled_vehicle", "aircraft", "vessel-ship", "ship", "boat"]);
const FOOD = new Set(["food", "foodstuff", "nutriment", "beverage", "edible_fruit", "vegetable", "sweet"]);

for (const line of readFileSync(`${dict}/index.noun`, "latin1").split("\n")) {
  if (!line || line.startsWith(" ")) continue;
  const p = line.trim().split(" ");
  const lemma = p[0];
  // Two-word entries in WordNet are mostly species names, so those are hand-written below.
  if (!/^[a-z]{3,}$/.test(lemma) || BLOCK.has(lemma) || (freq.get(lemma) ?? 0) < 45) continue;
  const ids = p.slice(4 + Number(p[3]) + 2);
  const at = ids.findIndex((id) => CONCRETE.has(synsets.get(id)?.lex));
  if (at < 0 || at > 1) continue;
  const id = ids[at];
  if (synsets.get(id).words.some((w) => w.toLowerCase() === lemma && w !== lemma)) continue; // proper nouns
  const names = new Set([...ancestors(id)].flatMap((a) => synsets.get(a).words.map((w) => w.toLowerCase())));
  if ([...names].some((n) => UNSAFE_ANCESTORS.has(n))) continue;
  const lex = synsets.get(id).lex;
  if (lex === "17") continue; // natural objects: mostly abstract or huge
  if (lex === "20" && !names.has("edible_fruit") && (freq.get(lemma) ?? 0) < 120) continue;
  const category = lex === "05" ? "creature"
    : lex === "13" || [...names].some((n) => FOOD.has(n)) ? "food"
    : [...names].some((n) => VEHICLE.has(n)) ? "vehicle" : "object";
  things.set(lemma.replace("_", " "), category);
}
const auto = things.size;

const HAND = {
  creature: `shark dinosaur t-rex velociraptor dragon unicorn ghost zombie vampire werewolf mummy skeleton robot wizard witch
pirate ninja clown mermaid yeti bigfoot alien octopus squid giant squid kraken whale dolphin narwhal walrus seal penguin polar bear
bear panda koala sloth kangaroo platypus hedgehog porcupine raccoon skunk possum badger otter capybara llama alpaca camel
giraffe elephant rhino rhinoceros hippo hippopotamus lion tiger leopard cheetah wolf hyena zebra horse pony donkey cow bull
pig sheep goat ram chicken rooster duck swan flamingo peacock ostrich emu parrot toucan owl eagle vulture seagull bat
bee wasp hornet mosquito butterfly spider tarantula scorpion centipede worm snail slug frog toad turtle tortoise lizard
chameleon iguana crocodile alligator snake python cobra jellyfish lobster shrimp prawn starfish pufferfish goldfish
piranha eel swordfish cat kitten dog puppy corgi poodle hamster guinea pig rabbit bunny squirrel chipmunk mouse rat mole
santa santa claus reindeer snowman gingerbread man elf cupid leprechaun garden gnome gnome teddy bear scarecrow mannequin
rubber duck swarm of bees angry goose honey badger wild boar bison buffalo llama dodo phoenix cyclops genie viking knight astronaut
chef plumber referee lifeguard opera singer marching band mime cheerleader sumo wrestler tax inspector traffic warden librarian
dentist lawyer accountant librarian weatherman postman ballerina cowboy
goose fox monster troll goblin fairy princess prince king police officer firefighter farmer doctor sea lion ladybug meerkat`,
  food: `cheese wheel of cheese cheese wheel pizza pizza slice taco burrito nacho nachos hot dog hotdog hamburger burger cheeseburger
sandwich sub french fries fries chips popcorn pretzel bagel croissant baguette bread pancake pancakes waffle waffles maple syrup
donut doughnut cupcake cake birthday cake wedding cake pie apple pie custard pie cookie biscuit brownie chocolate chocolate bar
candy candy cane lollipop gummy bear marshmallow ice cream ice cream cone popsicle milkshake smoothie coffee espresso latte tea
cup of tea bubble tea soda energy drink juice milk lemonade beer wine champagne spaghetti noodles ramen lasagna meatball meatballs
sushi dumpling dumplings curry biryani samosa naan dosa paneer butter chicken chai mango papaya pineapple watermelon strawberry
blueberry raspberry cherry grape grapes lemon lime orange apple pear peach plum coconut avocado tomato potato sweet potato
mashed potato carrot broccoli cauliflower cabbage lettuce cucumber pickle onion garlic chili chili pepper hot sauce ketchup
mustard mayonnaise gravy soup bowl of soup steak bacon sausage ham turkey roast chicken chicken nugget drumstick meatloaf
egg fried egg omelette pudding jelly jello peanut butter honey jam butter popcorn bucket corn mushroom pumpkin turnip spinach
fruitcake cheese sandwich grilled cheese protein shake fondue wasabi vindaloo
hot chocolate cotton candy kebab falafel quesadilla peanut toffee`,
  vehicle: `car race car sports car taxi bus school bus double decker bus truck monster truck fire truck fire engine ambulance police car
ice cream truck garbage truck dump truck tow truck bulldozer steamroller excavator forklift crane tractor combine harvester
van minivan limousine limo jeep go kart golf cart lawn mower motorcycle motorbike moped scooter bicycle bike tricycle unicycle
tandem skateboard roller skates rollerblades surfboard snowboard skis sled sleigh bobsled wheelchair shopping cart trolley
wheelbarrow rickshaw auto rickshaw tuk tuk horse and cart chariot wagon stagecoach train steam train tram subway monorail
airplane aeroplane plane jumbo jet private jet helicopter hot air balloon blimp zeppelin glider hang glider parachute drone rocket
rocket ship spaceship space shuttle flying saucer flying carpet magic carpet submarine boat rowboat speedboat yacht ship
pirate ship cruise ship canoe kayak raft jet ski hovercraft segway tank engine pogo stick space hopper office chair hovercraft
hoverboard jetpack jet pack hamster ball bathtub bumper car time machine bouncy castle mobility scooter
snowplow`,
  object: `piano grand piano trombone trumpet tuba saxophone violin cello guitar electric guitar drum drums drum kit bagpipes accordion
harp kazoo xylophone tambourine banjo flute harmonica cowbell gong anvil safe trampoline bowling ball beach ball football
basketball baseball tennis ball golf ball rubber ball bouncy ball disco ball snow globe crystal ball wrecking ball ball pit
toaster microwave oven fridge refrigerator freezer washing machine dishwasher blender kettle teapot frying pan saucepan wok
spoon fork giant spoon rolling pin spatula whisk cheese grater sofa couch armchair rocking chair deck chair beanbag table
coffee table desk bed bunk bed mattress pillow blanket duvet wardrobe bookcase lamp lava lamp chandelier candle mirror rug
carpet toilet toilet paper plunger shower umbrella bath mat toothbrush giant toothbrush hairdryer lipstick perfume wig
moustache fake moustache top hat cowboy hat party hat sombrero crown tiara helmet sunglasses monocle glasses scarf mittens
sock socks sweater christmas sweater underpants pants trousers tutu wedding dress tuxedo cape boots cowboy boots high heels
sneakers flip flops slippers clown shoes roller coaster ferris wheel carousel merry go round swing slide seesaw sandcastle
slot machine vending machine photocopier printer stapler paperclip pencil crayon paintbrush bucket bucket of paint paint
glue superglue duct tape scissors ladder hammer screwdriver wrench spanner drill chainsaw leaf blower vacuum vacuum cleaner
hoover mop broom garden hose sprinkler watering can wheelie bin trash can dustbin garbage bin traffic cone stop sign
traffic light red carpet barrel crate cardboard box present gift christmas tree christmas present fairy lights bauble wreath
snowball icicle igloo tent campfire telescope microscope magnet giant magnet lightbulb light bulb battery laptop computer
keyboard television tv remote control radio boombox jukebox record player camera phone box telephone alarm clock grandfather clock
cuckoo clock hourglass calendar spreadsheet powerpoint tax return parking ticket invoice magic wand wand cauldron
broomstick treasure chest treasure map gold bar diamond giant diamond trophy medal checkered flag balloon balloons water balloon
whoopee cushion rubber chicken yo-yo kite frisbee boomerang catapult cannon fire extinguisher air horn megaphone whistle
fireworks firework firecracker confetti cannon party popper bubble wrap bubbles cactus palm tree tree bonsai tree sunflower
rose bouquet venus flytrap tumbleweed log boulder volcano meteor asteroid satellite planet black hole rainbow puddle iceberg
statue statue of liberty eiffel tower pyramid lighthouse windmill castle sandwich toaster phone charger selfie stick
briefcase suitcase handbag backpack filing cabinet water cooler whiteboard lanyard toothpick bathroom scales dumbbell treadmill
exercise bike yoga mat punching bag boxing glove boxing gloves hockey stick cricket bat tennis racket fishing rod net
dartboard chess board rubiks cube jigsaw puzzle lego brick domino dominoes playing card dice slinky bowling pin
left sock single shoe shoe wheel tyre tire brick feather duster feather
hat ball dress shirt coat jacket book ring rope door fence coin slime glitter pinata bow tie skipping rope`,
};
// Hand lists are whitespace separated, so multi-word names are matched greedily here.
const MULTI = `police officer|sea lion|hot chocolate|cotton candy|bow tie|skipping rope|giant squid|polar bear|guinea pig|santa claus|gingerbread man|garden gnome|teddy bear|rubber duck|swarm of bees|angry goose|honey badger|wild boar|opera singer|marching band|sumo wrestler|tax inspector|traffic warden|wheel of cheese|cheese wheel|pizza slice|hot dog|french fries|maple syrup|birthday cake|wedding cake|apple pie|custard pie|chocolate bar|candy cane|gummy bear|ice cream cone|ice cream truck|ice cream|cup of tea|bubble tea|energy drink|butter chicken|sweet potato|mashed potato|chili pepper|hot sauce|bowl of soup|roast chicken|chicken nugget|fried egg|peanut butter|popcorn bucket|cheese sandwich|grilled cheese|protein shake|race car|sports car|school bus|double decker bus|monster truck|fire truck|fire engine|police car|garbage truck|dump truck|tow truck|combine harvester|go kart|golf cart|lawn mower|roller skates|shopping cart|auto rickshaw|tuk tuk|horse and cart|steam train|jumbo jet|private jet|hot air balloon|hang glider|rocket ship|space shuttle|flying saucer|flying carpet|magic carpet|pirate ship|cruise ship|jet ski|tank engine|pogo stick|space hopper|office chair|jet pack|hamster ball|bumper car|time machine|bouncy castle|mobility scooter|grand piano|electric guitar|drum kit|bowling ball|beach ball|tennis ball|golf ball|rubber ball|bouncy ball|disco ball|snow globe|crystal ball|wrecking ball|ball pit|washing machine|frying pan|giant spoon|rolling pin|cheese grater|rocking chair|deck chair|coffee table|bunk bed|lava lamp|toilet paper|bath mat|giant toothbrush|fake moustache|top hat|cowboy hat|party hat|christmas sweater|wedding dress|cowboy boots|high heels|flip flops|clown shoes|roller coaster|ferris wheel|merry go round|slot machine|vending machine|bucket of paint|duct tape|leaf blower|vacuum cleaner|garden hose|watering can|wheelie bin|trash can|garbage bin|traffic cone|stop sign|traffic light|red carpet|cardboard box|christmas tree|christmas present|fairy lights|giant magnet|light bulb|remote control|record player|phone box|alarm clock|grandfather clock|cuckoo clock|tax return|parking ticket|magic wand|treasure chest|treasure map|gold bar|giant diamond|checkered flag|water balloon|whoopee cushion|rubber chicken|fire extinguisher|air horn|confetti cannon|party popper|bubble wrap|palm tree|bonsai tree|venus flytrap|black hole|statue of liberty|eiffel tower|sandwich toaster|phone charger|selfie stick|filing cabinet|water cooler|bathroom scales|exercise bike|yoga mat|punching bag|boxing gloves|boxing glove|hockey stick|cricket bat|tennis racket|fishing rod|chess board|rubiks cube|jigsaw puzzle|lego brick|playing card|bowling pin|left sock|single shoe|feather duster`.split("|").sort((a, b) => b.length - a.length);
for (const [category, text] of Object.entries(HAND)) {
  let rest = ` ${text.replace(/\s+/g, " ")} `;
  for (const m of MULTI) if (rest.includes(` ${m} `)) { things.set(m, category); rest = rest.replaceAll(` ${m} `, " "); }
  for (const w of rest.trim().split(" ")) things.set(w, category);
}

const groups = { creature: [], food: [], vehicle: [], object: [] };
for (const [word, category] of things) groups[category].push(word);
let out = `// Generated by scripts/build-things.mjs. Do not edit by hand.
// ${things.size} things a caster can shout into existence.
export type ThingCategory = "creature" | "food" | "vehicle" | "object";

const WORDS: Record<ThingCategory, string> = {\n`;
for (const [c, words] of Object.entries(groups)) out += `  ${c}:\n    "${words.sort().join(",")}",\n`;
out += `};

export const THINGS: ReadonlyMap<string, ThingCategory> = new Map(
  (Object.entries(WORDS) as [ThingCategory, string][]).flatMap(([category, words]) =>
    words.split(",").map((word): [string, ThingCategory] => [word, category]),
  ),
);
`;
writeFileSync(new URL("../shared/things.ts", import.meta.url), out);
console.log({ auto, total: things.size, ...Object.fromEntries(Object.entries(groups).map(([k, v]) => [k, v.length])) });

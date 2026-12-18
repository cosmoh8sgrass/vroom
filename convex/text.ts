import { DataSet, englishDataset, englishRecommendedTransformers, RegExpMatcher, TextCensor, asteriskCensorStrategy, parseRawPattern } from "obscenity";

/** The word list knows swear words and slurs. These are the ones it leaves out. */
const HATE = ["hitler", "|heil", "|nazi", "swastika", "holocaust", "genocid", "|lynch", "white power", "gas the jew"];
const words = HATE.reduce(
  (all, hate) => all.addPhrase((p) => p.setMetadata({ originalWord: hate }).addPattern(parseRawPattern(hate))),
  new DataSet<{ originalWord: string }>().addAll(englishDataset).addPhrase((p) => p.addWhitelistedTerm("pussycat")),
);
const matcher = new RegExpMatcher({ ...words.build(), ...englishRecommendedTransformers });
const censor = new TextCensor().setStrategy(asteriskCensorStrategy());

export const MAX_CALL_LENGTH = 220;

// "f u c k", "f.u.c.k" and "fu.ck" get past a word list. Joining up the whole
// sentence would catch them, and also star out "Kevin gets hit".
const SPELLED_OUT = /(?<![\p{L}\p{N}])[\p{L}\p{N}](?:[^\p{L}\p{N}]+[\p{L}\p{N}](?![\p{L}\p{N}])){2,}/gu;
const BROKEN_UP = /[\p{L}\p{N}]+(?:[._*~|/\\+=]+[\p{L}\p{N}]+)+/gu;
const join = (text: string) => text.replace(/[^\p{L}\p{N}]/gu, "");
const starIfRude = (text: string) => (matcher.hasMatch(join(text)) ? "*".repeat(join(text).length) : text);

/** Strangers see this text in giant letters, so it is cleaned on the server. */
export function cleanText(text: string): string {
  // Invisible characters hide a swear word from the filter but not from people,
  // and stacked accents spill over the rest of the page.
  const visible = text.normalize("NFC").replace(/\s+/g, " ").replace(/[\p{C}\p{M}]/gu, "");
  const short = [...visible.replace(/https?:\S+|www\.\S+/gi, "").trim()].slice(0, MAX_CALL_LENGTH).join("");
  const flat = short.replace(SPELLED_OUT, starIfRude).replace(BROKEN_UP, starIfRude);
  return censor.applyTo(flat, matcher.getAllMatches(flat));
}

const ADJECTIVES = ["Breathless", "Booming", "Velvet", "Thunder", "Nervous", "Golden", "Shouty", "Husky", "Dramatic", "Caffeinated", "Overjoyed", "Unqualified", "Legendary", "Suspicious", "Panicky", "Smooth"];
const NOUNS = ["Otter", "Biscuit", "Walrus", "Kettle", "Badger", "Trombone", "Pickle", "Falcon", "Noodle", "Goblin", "Lobster", "Waffle", "Penguin", "Teapot", "Yeti", "Mango"];

/** Names are made up from the browser's id, so nobody can type one. */
export function casterName(casterId: string): string {
  let h = 2166136261;
  for (let i = 0; i < casterId.length; i++) h = Math.imul(h ^ casterId.charCodeAt(i), 16777619) >>> 0;
  return `${ADJECTIVES[h % ADJECTIVES.length]} ${NOUNS[(h >>> 8) % NOUNS.length]}`;
}

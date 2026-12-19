// Kept apart from the swear filter, so a browser can work out its own name without downloading the word list.

const ADJECTIVES = ["Breathless", "Booming", "Velvet", "Thunder", "Nervous", "Golden", "Shouty", "Husky", "Dramatic", "Caffeinated", "Overjoyed", "Unqualified", "Legendary", "Suspicious", "Panicky", "Smooth"];
const NOUNS = ["Otter", "Biscuit", "Walrus", "Kettle", "Badger", "Trombone", "Pickle", "Falcon", "Noodle", "Goblin", "Lobster", "Waffle", "Penguin", "Teapot", "Yeti", "Mango"];

/** Names are made up from the browser's id, so nobody can type one. */
export function casterName(casterId: string): string {
  let h = 2166136261;
  for (let i = 0; i < casterId.length; i++) h = Math.imul(h ^ casterId.charCodeAt(i), 16777619) >>> 0;
  return `${ADJECTIVES[h % ADJECTIVES.length]} ${NOUNS[(h >>> 8) % NOUNS.length]}`;
}

export interface Racer {
  id: number;
  key: "moose" | "grandma" | "toast" | "pigeon" | "crab" | "kevin";
  name: string;
  color: string;
  /** What casters call them, including the ways speech recognition and hurried thumbs get it wrong. */
  aliases: string[];
}

export const RACERS: readonly Racer[] = [
  { id: 0, key: "moose", name: "Moose", color: "#C9702B", aliases: ["moose", "mooses", "mousse", "moos", "moosey", "moosr"] },
  { id: 1, key: "grandma", name: "Grandma", color: "#B06BE0", aliases: ["grandma", "grandmas", "granny", "gran", "grandmother", "nana", "nan", "grandmama", "gramma", "grandmom"] },
  { id: 2, key: "toast", name: "Toast", color: "#F2A93B", aliases: ["toast", "toasts", "toasty", "toastt", "tosat", "toat"] },
  { id: 3, key: "pigeon", name: "Pigeon", color: "#6E8FC9", aliases: ["pigeon", "pigeons", "pidgeon", "pidgin"] },
  { id: 4, key: "crab", name: "Crab", color: "#F0503C", aliases: ["crab", "crabs", "crabby", "krab", "crabb", "crba"] },
  { id: 5, key: "kevin", name: "Kevin", color: "#2FA58A", aliases: ["kevin", "kevins", "kev", "kelvin"] },
];

/** Targets that only mean something at the moment the call lands. */
export const LEADER = -1;
export const LAST = -2;
export const EVERYONE = -3;

export function targetName(target: number): string {
  if (target === LEADER) return "The leader";
  if (target === LAST) return "Last place";
  if (target === EVERYONE) return "Everyone";
  return RACERS[target]?.name ?? "Someone";
}

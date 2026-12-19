const words = (text: string): string[] => text.toLowerCase().match(/[a-z']+/g) ?? [];

/** Did a microphone just hear one of these lines read out, rather than somebody calling the race? */
export function echoes(heard: string, spoken: readonly string[]): boolean {
  const said = words(heard);
  // A breath between two sentences is enough to make the microphone send them on their own.
  const lines = spoken.flatMap((line) => [line, ...line.split(/(?<=[.!?])\s+/)]);
  return said.length > 0 && lines.some((line) => {
    const all = words(line);
    return said.filter((w) => all.includes(w)).length >= Math.max(2, Math.max(said.length, all.length) * 0.7);
  });
}

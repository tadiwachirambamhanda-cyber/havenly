// Words in brackets ("Layla (sample)") and words that start with no letter are left out, so the circle
// never shows a bracket or a symbol ("L(").
export function initialsFor(name: string | null | undefined): string {
  const words = (name ?? '')
    .replace(/\([^)]*\)?/g, ' ')
    .trim()
    .split(/\s+/)
    .filter((w) => /^\p{L}/u.test(w));
  if (!words.length) return '';
  const letters = words.length === 1 ? [...words[0]].slice(0, 1) : [[...words[0]][0], [...words[words.length - 1]][0]];
  return letters.join('').toUpperCase();
}

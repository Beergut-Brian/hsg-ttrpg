/** Look lines: chip toggling and the one-sentence form printed under the heritage line. Pure. */
import { LOOK_KEYS, type Look, type LookKey } from "./types";

/** The words in a Look line, split on commas. */
export const lookWords = (value: string): string[] => value.split(",").map((w) => w.trim()).filter(Boolean);
export const hasWord = (value: string, word: string): boolean => lookWords(value).some((w) => w.toLowerCase() === word.toLowerCase());

/** Tap a chip: add the word (comma-joined) or, if it is already there, take it out. Null when the word would not fit in `max` characters. */
export function toggleWord(value: string, word: string, max: number): string | null {
  const ws = lookWords(value);
  if (hasWord(value, word)) return ws.filter((w) => w.toLowerCase() !== word.toLowerCase()).join(", ");
  const out = [...ws, word].join(", ");
  return out.length > max ? null : out;
}

export const LOOK_LEAD: Record<LookKey, string> = { clothes: "Clothes that are", eyes: "Eyes like", body: "Body that’s", skin: "Skin the color of", attitude: "Attitude like" };

/** "Clothes that are flamboyant, layered, eyes like winter, body that’s tall." Empty lines are left out; null when all are empty. */
export function lookSentence(look: Look | undefined): string | null {
  const parts = LOOK_KEYS.map((k) => ({ k, v: (look?.[k] ?? "").trim() })).filter((x) => x.v).map((x, i) => (i === 0 ? LOOK_LEAD[x.k] : LOOK_LEAD[x.k].toLowerCase()) + " " + x.v);
  return parts.length ? `${parts.join("; ")}.` : null;
}

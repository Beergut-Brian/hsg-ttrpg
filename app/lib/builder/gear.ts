/** "Use suggested weapons and armor": what the class guide suggests and what applying it would replace. Pure. */
import { getArmor, getSuggested, getWeapon } from "./data";
import { BARE_BONES } from "./rules";
import type { Character } from "./types";

export type GearSlot = "primary" | "secondary" | "armor";
export interface GearSet { primaryId: string | null; secondaryId: string | null; armorId: string | null }
export interface GearPlan { want: GearSet; have: GearSet; replaces: { slot: GearSlot; haveName: string; wantName: string }[]; unchanged: boolean }

const nameOf = (slot: GearSlot, id: string | null): string => {
  if (!id) return "nothing";
  if (slot === "armor") return id === BARE_BONES.armorId ? "Bare Bones (no armor)" : getArmor(id)?.name ?? id;
  return getWeapon(id)?.name ?? id;
};

/** Null when the guide prints no suggestion for the class (the four Hope & Fear classes). Bare Bones armor counts as a choice: it is listed in `replaces`. */
export function planSuggested(c: Pick<Character, "classId" | "primaryId" | "secondaryId" | "armorId">): GearPlan | null {
  const s = getSuggested(c.classId); if (!s) return null;
  const want: GearSet = { primaryId: s.primaryWeapon.weaponId, secondaryId: s.secondaryWeapon?.weaponId ?? null, armorId: s.armor.armorId };
  const have: GearSet = { primaryId: c.primaryId, secondaryId: c.secondaryId, armorId: c.armorId };
  const slots: [GearSlot, keyof GearSet][] = [["primary", "primaryId"], ["secondary", "secondaryId"], ["armor", "armorId"]];
  const replaces = slots.filter(([, k]) => have[k] && have[k] !== want[k]).map(([slot, k]) => ({ slot, haveName: nameOf(slot, have[k]), wantName: nameOf(slot, want[k]) }));
  return { want, have, replaces, unchanged: slots.every(([, k]) => have[k] === want[k]) };
}

import { describe, expect, it } from "vitest";
import { hasWord, lookSentence, lookWords, toggleWord } from "../../app/lib/builder/look";
import { planSuggested } from "../../app/lib/builder/gear";
import { CLASSES, SUGGESTED_TRAITS, getArmor, getWeapon } from "../../app/lib/builder/data";
import { marlowe, newCharacter } from "../../app/lib/builder/character";
import { STEPS, firstIncompleteStep, validate } from "../../app/lib/builder/validate";

describe("Look chips", () => {
  it("adds a word comma-joined and takes it out again", () => {
    let v = ""; v = toggleWord(v, "flowing", 60)!; v = toggleWord(v, "muted", 60)!;
    expect(v).toBe("flowing, muted"); expect(hasWord(v, "Muted")).toBe(true);
    expect(toggleWord(v, "flowing", 60)).toBe("muted"); expect(toggleWord("muted", "muted", 60)).toBe("");
  });
  it("keeps the player's own words and refuses a word that does not fit", () => {
    expect(lookWords("sun-kissed,  tall ,")).toEqual(["sun-kissed", "tall"]);
    expect(toggleWord("sun-kissed", "tall", 60)).toBe("sun-kissed, tall");
    expect(toggleWord("x".repeat(58), "tall", 60)).toBeNull();
  });
  it("prints as one sentence, leaving empty lines out", () => {
    expect(lookSentence(newCharacter().look)).toBeNull();
    expect(lookSentence({ clothes: "flamboyant, layered", eyes: "winter", body: "", skin: "", attitude: "a celebrity" })).toBe("Clothes that are flamboyant, layered; eyes like winter; attitude like a celebrity.");
    expect(lookSentence({ clothes: "", eyes: "", body: "tall", skin: "", attitude: "" })).toBe("Body that’s tall.");
  });
});

describe("suggested gear", () => {
  it("every core class suggestion names a real Tier 1 weapon and armor", () => {
    expect(SUGGESTED_TRAITS.length).toBe(9);
    for (const s of SUGGESTED_TRAITS) {
      expect(getWeapon(s.primaryWeapon.weaponId)?.tier, s.classId).toBe(1);
      if (s.secondaryWeapon) expect(getWeapon(s.secondaryWeapon.weaponId)?.slot, s.classId).toBe("secondary");
      expect(getArmor(s.armor.armorId)?.tier, s.classId).toBe(1);
    }
  });
  it("fills empty slots with nothing to replace", () => {
    const p = planSuggested({ ...newCharacter(), classId: "bard" })!;
    expect(p.want).toEqual({ primaryId: "rapier", secondaryId: "small-dagger", armorId: "gambeson-armor" }); expect(p.replaces).toEqual([]); expect(p.unchanged).toBe(false);
  });
  it("lists what a filled slot would lose, Bare Bones armor included, and a cleared secondary", () => {
    const p = planSuggested({ ...marlowe(), classId: "guardian", primaryId: "dualstaff", secondaryId: "small-dagger", armorId: "bare-bones" })!;
    expect(p.replaces.map((r) => r.slot)).toEqual(["primary", "secondary", "armor"]);
    expect(p.replaces[2]).toMatchObject({ haveName: "Bare Bones (no armor)", wantName: "Chainmail Armor" });
    expect(p.want.secondaryId).toBeNull();
  });
  it("is unchanged when the character already has the suggestion; none for Hope & Fear classes", () => {
    const base = planSuggested({ ...newCharacter(), classId: "sorcerer" })!;
    expect(planSuggested({ ...newCharacter(), classId: "sorcerer", ...base.want })!.unchanged).toBe(true);
    for (const id of CLASSES.filter((c) => c.book === "hope-and-fear").map((c) => c.id)) expect(planSuggested({ ...newCharacter(), classId: id }), id).toBeNull();
  });
});

describe("the ten steps", () => {
  it("You comes first and nothing there blocks Next", () => {
    expect(STEPS).toHaveLength(10); expect(STEPS[0]).toBe("you"); expect(STEPS[1]).toBe("class");
    expect(validate(newCharacter()).some((i) => i.step === "you")).toBe(false);
    expect(firstIncompleteStep(validate(newCharacter()))).toBe("class");
  });
});

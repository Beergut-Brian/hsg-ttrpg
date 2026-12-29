"use client";
import { useEffect, useState } from "react";
import type { KeyboardEvent } from "react";
import Link from "next/link";
import { ancestryFeatures } from "../../lib/builder/derive";
import { ANCESTRIES, CLASSES, COMMUNITIES, ARMORS, getArmor, TRANSFORMATIONS, adjectiveForRoll, adjectivesOf, getSuggested, getAncestry, getClass, getCommunity, getSubclass, subclassesOf, tier1Weapons, WEAPONS } from "../../lib/builder/data";
import { core, hf } from "../../lib/builder/cite";
import { BARE_BONES, BARE_BONES_NOTICE, COMBAT_TRAINING, ELEMENTS, ELEMENT_SRC, GOLD_SRC, GOLD_UNITS, MAX_HOMEBREW_TEXT, MAX_LABEL, MAX_SAYING, MAX_SHORT, TRAITS, TRAIT_VERBS } from "../../lib/builder/rules";
import { planSuggested, type GearSet } from "../../lib/builder/gear";
import { homebrewIssues, type StepId } from "../../lib/builder/validate";
import type { AncestryRec, Character, Derived, Issue, SubclassRec, Trait, WeaponRec } from "../../lib/builder/types";
import { Brew, Cite, Chevron, Dom, GuideCite, Flag, Row, Errors, Feat, FeatRow, Group, GroupLabel, Intro, Opt, Reading, SIGILS, Sub, SubGroup, arrowFocus, tabFor, BookTag } from "./ui";
import { ArtImage, ArtMissing, ZoomBtn, useCardViewer, useTileCols } from "./art";
import { CardGrid } from "./CardGrid";
import { cardArt, classArt, rowEnd, subclassCardArt } from "../../lib/builder/art";
import { Sv } from "./BuilderRoot";

export interface StepProps { c: Character; set: (f: (c: Character) => Character) => void; d: Derived; issues: Issue[] }
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
/** The standard take every character starts with (Core p.19). The book gives no number for the handful of gold. */
const STANDARD_TAKE = ["a torch", "50 feet of rope", "basic supplies", "a handful of gold"];
const CLASS_CHOICE_KEYS = [BARE_BONES_NOTICE, "element", "patron-name", "patron-sphere", "stances", "stance-favored-trait", "companion-name", "companion-kind"];

function Field({ label, value, onChange, hint, max, id }: { label: string; value: string; onChange: (v: string) => void; hint?: string; max?: number; id: string }) {
  return (
    <label className="fld" htmlFor={id}><span className="feat-k">{label}</span>
      <input id={id} className="inp" type="text" value={value} maxLength={max} onChange={(e) => onChange(e.target.value)} aria-describedby={hint ? `${id}-h` : undefined} />
      {hint ? <span className="sh-note" id={`${id}-h`}>{hint}</span> : null}</label>
  );
}

/* ---------------- Step 2: class and subclass ---------------- */
const ZOOM_SIZES = "(min-width:1080px) 240px, 45vw";

/** One class tile: official art with a name plate. The tile is the radio; the cite chip sits beside it, not inside. */
function ClassTile({ k, checked, tab, eager, onPick }: { k: ReturnType<typeof getClass> & object; checked: boolean; tab: boolean; eager: boolean; onPick: () => void }) {
  const art = classArt(k.id), hfBook = k.book === "hope-and-fear";
  const key = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget) return;
    if (e.key === " " || e.key === "Enter") { e.preventDefault(); onPick(); } else arrowFocus(e);
  };
  return (
    <li className={`v-tile hsg-cut${checked ? " hsg-is-chosen" : ""}`} role="none" data-opt={k.id} data-checked={checked}
      onClick={(e) => { if (!(e.target as HTMLElement).closest("a")) onPick(); }}>
      <div className="v-tile__pick" role="radio" aria-checked={checked} tabIndex={tab ? 0 : -1} aria-labelledby={`o-${k.id}`} onKeyDown={key}>
        {art ? <ArtImage className="v-tile__img" file={art.tile} alt="" eager={eager} sigil={SIGILS[k.id]} label={k.name} /> : <ArtMissing w={360} h={450} alt="" className="v-tile__img" sigil={SIGILS[k.id]} label={k.name} />}
        <span className={`hsg-radio${checked ? " hsg-on" : ""}`} aria-hidden="true" />
        {checked ? <Flag /> : hfBook ? <span className="v-book" aria-hidden="true">H&amp;F</span> : null}
      </div>
      <div className="opt-head v-tile__plate">
        <h3 className="v-tile__name opt-name" id={`o-${k.id}`}>{k.name}{hfBook ? <span className="sr-only"> Hope and Fear</span> : null}<Cite src={k.src} /></h3>
        <span className="v-tile__doms">{k.domains.map((d) => <Dom key={d} d={d} />)}</span>
        <span className="v-tile__facts"><b>Evasion {k.evasion}</b> · <b>HP {k.hp}</b></span>
      </div>
    </li>
  );
}

/** The chosen class's panel, inside the grid right under its row: hero art, Hope feature, features, then the subclasses. */
function ClassPanel({ k, c, set, setFc, str }: { k: NonNullable<ReturnType<typeof getClass>>; c: Character; set: StepProps["set"]; setFc: (k: string, v: string | string[]) => void; str: (k: string) => string }) {
  const art = classArt(k.id), subs = subclassesOf(k.id), sub = getSubclass(c.subclassId);
  const [more, setMore] = useState(false);
  const rest = k.classFeatures.slice(1);
  const items = subs.flatMap((sc) => { const a = subclassCardArt(sc.id, "foundation"); return a ? [{ key: sc.id, name: `${sc.name}, Foundation`, kind: "Subclass card · Foundation", art: a, summary: sc.foundation.map((f) => f.name).join(" · "), src: sc.src, action: { label: c.subclassId === sc.id ? "Chosen" : `Choose ${sc.name}`, disabled: c.subclassId === sc.id ? "Already your subclass" : undefined, run: () => set((x) => ({ ...x, subclassId: sc.id })) } }] : []; });
  const viewer = useCardViewer(items);
  const subIds = subs.map((s) => s.id), subTab = tabFor(subIds, c.subclassId);
  return (
    <li className="v-panel hsg-cut" role="none" data-testid="class-panel"><section aria-label={`${k.name}, chosen class`}>
      <div className="v-panel__top">
        <div className="v-panel__hero">{art ? <ArtImage file={art.hero} alt="" eager sigil={SIGILS[k.id]} label={k.name} /> : <ArtMissing w={480} h={270} alt="" sigil={SIGILS[k.id]} label={k.name} />}</div>
        <div className="v-panel__text">
          <h2 className="v-panel__title">{k.name} <Flag /><Cite src={k.src} /></h2>
          <p className="v-panel__facts"><span><b>Evasion {k.evasion}</b> · <b>HP {k.hp}</b></span>{k.domains.map((d) => <Dom key={d} d={d} />)}</p>
          <Feat k="Hope feature"><FeatRow name={k.hopeFeature.name} text={k.hopeFeature.summary} /></Feat>
          <Feat k="Class features">{k.classFeatures.slice(0, 1).map((f) => <FeatRow key={f.id} name={f.name} text={f.summary} />)}{more ? rest.map((f) => <FeatRow key={f.id} name={f.name} text={f.summary} />) : null}</Feat>
          {more ? <Feat k="Class items (pick one in Equipment)"><FeatRow text={`${cap(k.classItems[0])}, or ${k.classItems[1]}.`} /></Feat> : null}
          <button type="button" className="v-more" aria-expanded={more} onClick={() => setMore(!more)}><Chevron up={more} />{more ? "Show less" : `${rest.length ? `${rest.length} more class feature${rest.length === 1 ? "" : "s"} and ` : ""}class items`}</button>
        </div>
      </div>
      <div className="v-panel__sub">
        <h3 className="v-h2">Choose a subclass</h3>
        <p className="sh-note" style={{ margin: 0 }}>Tap a card to choose it, or its corner button to see it full size. Only the Foundation card applies at level 1.</p>
        <ul className="v-subcards" role="radiogroup" aria-label={`${k.name} subclass`}>
          {subs.map((sc) => <SubCard key={sc.id} sc={sc} checked={c.subclassId === sc.id} dim={!!c.subclassId && c.subclassId !== sc.id} tab={subTab(sc.id)} onPick={() => set((x) => ({ ...x, subclassId: sc.id }))} onZoom={() => viewer.open(sc.id)} />)}
        </ul>
        {sub && sub.classId === k.id ? <SubDetails sub={sub} c={c} setFc={setFc} str={str} /> : null}
      </div>
      {viewer.node}
    </section></li>
  );
}

function SubCard({ sc, checked, dim, tab, onPick, onZoom }: { sc: SubclassRec; checked: boolean; dim: boolean; tab: boolean; onPick: () => void; onZoom: () => void }) {
  const art = subclassCardArt(sc.id, "foundation");
  const key = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget) return;
    if (e.key === " " || e.key === "Enter") { e.preventDefault(); onPick(); } else arrowFocus(e);
  };
  return (
    <li className={`v-subcard${checked ? " hsg-is-chosen" : ""}${dim ? " v-dim" : ""}`} role="none" data-sub={sc.id} data-checked={checked}
      onClick={(e) => { if (!(e.target as HTMLElement).closest("a,button")) onPick(); }}>
      {checked ? <Flag /> : null}
      <div className="v-subcard__img">
        {art ? <ArtImage className="v-cardimg" file={art.thumb} full={art} sizes={ZOOM_SIZES} alt={art.alt} sigil="star" label={sc.name} /> : <ArtMissing w={360} h={505} alt={`${sc.name} subclass`} className="v-cardimg" label={sc.name} />}
        {art ? <ZoomBtn vkey={`sub-${sc.id}`} name={`${sc.name} Foundation card`} onOpen={onZoom} /> : null}
      </div>
      <div className="v-pickrow opt-head">
        <div className="v-pickrow__pick" role="radio" aria-checked={checked} tabIndex={tab ? 0 : -1} aria-labelledby={`s-${sc.id}`} onKeyDown={key}>
          <span className={`hsg-radio${checked ? " hsg-on" : ""}`} aria-hidden="true" />
          <div style={{ minWidth: 0 }}>
            <span className="v-name" id={`s-${sc.id}`}>{sc.name}{sc.book === "hope-and-fear" ? <> <BookTag book={sc.book} /></> : null}</span>
            <span className="v-meta">{`Spellcast: ${sc.spellcastTrait ? cap(sc.spellcastTrait) : "none"} · ${sc.foundation.map((f) => f.name).join(", ")}`}</span>
          </div>
        </div>
        <Cite src={sc.src} />
      </div>
    </li>
  );
}

/** Foundation (now) and the two later cards of the chosen subclass; Specialization and Mastery are dimmed, "later levels". */
function Trio({ sub }: { sub: SubclassRec }) {
  const tiers = [["foundation", "Foundation · now"], ["specialization", "Specialization · later levels"], ["mastery", "Mastery · later levels"]] as const;
  return (
    <div className="v-trio" data-testid="subclass-trio">
      {tiers.map(([t, cap2]) => {
        const a = subclassCardArt(sub.id, t);
        return (
          <figure key={t} className={t === "foundation" ? undefined : "v-later"}>
            {a ? <ArtImage className="v-cardimg" file={t === "foundation" ? a.thumb : a.mini} alt={a.alt} sigil="star" label={sub.name} /> : <ArtMissing w={120} h={168} alt={`${sub.name} subclass, ${t} card`} className="v-cardimg" label={sub.name} />}
            <figcaption>{cap2}</figcaption>
          </figure>
        );
      })}
    </div>
  );
}

function SubDetails({ sub, c, setFc, str }: { sub: SubclassRec; c: Character; setFc: (k: string, v: string | string[]) => void; str: (k: string) => string }) {
  const cls = getClass(c.classId)!;
  const stances = Array.isArray(c.featureChoices.stances) ? (c.featureChoices.stances as string[]) : [];
  const hasChoices = sub.id === "elemental-origin" || cls.id === "warlock" || !!sub.stanceChoice || sub.id === "beastbound";
  const elTab = tabFor([...ELEMENTS], str("element"));
  const want = sub.stanceChoice?.count ?? 0;
  return (
    <div className="v-detail" data-testid="subclass-detail">
      <h3 className="v-h3">{sub.name}</h3>
      <Trio sub={sub} />
      <Feat k={`${sub.name}, foundation`}>{sub.foundation.map((f) => <FeatRow key={f.id} name={f.name} text={f.summary} src={f.src} />)}</Feat>
      {sub.id === "stalwart" ? <Reading id="DHB13" /> : null}
      {hasChoices ? (
        <div className="v-choices hsg-cut" data-testid="subclass-choices" role="group" aria-labelledby="choices-h">
          <div className="v-choices__head">
            <span className="hsg-lbl hsg-lbl--hope" id="choices-h">Subclass choices</span>
            {sub.stanceChoice ? <span className="v-counter" role="status" data-testid="stance-counter">Picked <b>{stances.length}</b> of {want}</span> : null}
          </div>
          {sub.id === "elemental-origin" ? (
            <>
              <h4 className="v-h3">Choose your element <Cite src={ELEMENT_SRC} /></h4>
              <div className="v-chipset" role="radiogroup" aria-label="Element" style={{ marginTop: 10 }}>
                {ELEMENTS.map((el) => (
                  <button key={el} type="button" role="radio" aria-checked={str("element") === el} tabIndex={elTab(el) ? 0 : -1} className={`v-chip${str("element") === el ? " hsg-on" : ""}`} data-sub={`el-${el}`}
                    onClick={() => setFc("element", el)} onKeyDown={arrowFocus}>{str("element") === el ? <Sv id="i-check" /> : null}{cap(el)}</button>
                ))}
              </div>
            </>
          ) : null}
          {cls.id === "warlock" ? (
            <>
              <Feat k="Your patron"><FeatRow text={`Name your patron and settle its sphere of influence. You start with ${cls.patron?.startingFavor ?? 3} Favor and a ${cls.patron?.patronDie ?? "d6"} Patron Die.`} src={cls.classFeatures[0].src} /></Feat>
              <Field id="patron-name" label="Patron's name" value={str("patron-name")} onChange={(v) => setFc("patron-name", v)} max={MAX_LABEL} />
              <label className="fld" htmlFor="patron-sphere"><span className="feat-k">Sphere of influence</span>
                <select id="patron-sphere" className="inp" value={(cls.patron?.spheres ?? []).includes(str("patron-sphere")) ? str("patron-sphere") : str("patron-sphere") ? "__custom" : ""} onChange={(e) => setFc("patron-sphere", e.target.value === "__custom" ? " " : e.target.value)}>
                  <option value="">Choose…</option>{(cls.patron?.spheres ?? []).map((s) => <option key={s} value={s}>{s}</option>)}<option value="__custom">Write my own</option></select></label>
              {str("patron-sphere") && !(cls.patron?.spheres ?? []).includes(str("patron-sphere")) ? <Field id="patron-sphere-own" label="Your own sphere" value={str("patron-sphere").trim()} onChange={(v) => setFc("patron-sphere", v || " ")} max={MAX_SHORT} /> : null}
            </>
          ) : null}
          {sub.stanceChoice && sub.stances ? (
            <fieldset className="v-stanceset"><legend className="v-h3">Choose {want} Tier {sub.stanceChoice.tier} stances</legend>
              <ul className="v-stances" role="none">{sub.stances.filter((s) => s.tier === sub.stanceChoice!.tier).map((s) => {
                const on = stances.includes(s.id), full = !on && stances.length >= want;
                return (
                  <li key={s.id} className={`v-stance bsub hsg-cut${on ? " hsg-is-chosen" : ""}${full ? " hsg-sub--off" : ""}`} data-stance={s.id}>
                    <div className="v-pickrow">
                      <input className="hsg-radio hsg-check" id={`st-${s.id}`} type="checkbox" checked={on} disabled={full} onChange={() => setFc("stances", on ? stances.filter((x) => x !== s.id) : [...stances, s.id])} />
                      <div style={{ minWidth: 0 }}>
                        <label htmlFor={`st-${s.id}`} className="v-name">{s.name}{on ? <Flag /> : null}</label>
                        <p className="v-sum">{s.summary}</p>
                        {s.id === "favored" && on ? (
                          <>
                            <select id="stance-favored-trait" className="inp" aria-label="Favored: which trait?" value={str("stance-favored-trait")} onChange={(e) => setFc("stance-favored-trait", e.target.value)} aria-describedby="stance-favored-trait-h">
                              <option value="">Choose in play</option>{TRAITS.map((t) => <option key={t} value={t}>{cap(t)}</option>)}</select>
                            <span className="v-opt" id="stance-favored-trait-h">Optional: the trait can be chosen in play.</span>
                          </>
                        ) : null}
                      </div>
                      <Cite src={s.src} />
                    </div>
                  </li>
                );
              })}</ul></fieldset>
          ) : null}
          {sub.id === "beastbound" ? (
            <>
              <Feat k="Your companion"><FeatRow text="Note your companion's name and kind. The full companion sheet comes with level-up." src={sub.src} /></Feat>
              <Field id="comp-name" label="Companion's name" value={str("companion-name")} onChange={(v) => setFc("companion-name", v)} max={MAX_LABEL} />
              <Field id="comp-kind" label="Companion's kind" value={str("companion-kind")} onChange={(v) => setFc("companion-kind", v)} max={MAX_LABEL} />
              <Reading id="DHB15" />
            </>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

export function StepClass({ c, set }: StepProps) {
  const pickClass = (id: string) => set((x) => {
    if (x.classId === id) return x;
    const fc = { ...x.featureChoices }; for (const k of CLASS_CHOICE_KEYS) delete fc[k];
    return { ...x, classId: id, subclassId: null, featureChoices: fc, domainCardIds: [], classItem: null, background: [], connections: [], armorId: x.armorId === BARE_BONES.armorId ? null : x.armorId };
  });
  const setFc = (k: string, v: string | string[]) => set((x) => ({ ...x, featureChoices: { ...x.featureChoices, [k]: v } }));
  const fc = c.featureChoices, str = (k: string) => (typeof fc[k] === "string" ? (fc[k] as string) : "");
  const cols = Math.min(useTileCols(), 3); // the class grid stays at 3 columns from 1080 px; the card grids use 4
  const groups = [{ label: "Core Rulebook", list: CLASSES.filter((k) => k.book === "core") }, { label: "Hope & Fear", list: CLASSES.filter((k) => k.book !== "core") }];
  return (
    <>
      <Intro eyebrow="Draw your first card" title="Choose a class">Your class sets your two domains, your starting Evasion and Hit Points, and your class features. Then pick one of its two subclasses. <Cite src={core(13)} /></Intro>
      {groups.map((g, gi) => {
        const ids = g.list.map((k) => k.id), tab = tabFor(ids, ids.includes(c.classId ?? "") ? c.classId : null);
        const at = g.list.findIndex((k) => k.id === c.classId), end = at >= 0 ? rowEnd(at, cols, g.list.length) : -1;
        return (
          <div key={g.label}>
            <GroupLabel>{g.label}</GroupLabel>
            <ul className="v-tiles" role="radiogroup" aria-label={g.label}>
              {g.list.flatMap((k, i) => [
                <ClassTile key={k.id} k={k} checked={c.classId === k.id} tab={tab(k.id)} eager={gi === 0 && i < 4} onPick={() => pickClass(k.id)} />,
                ...(i === end - 1 ? [<ClassPanel key={`panel-${k.id}`} k={g.list[at]} c={c} set={set} setFc={setFc} str={str} />] : []),
              ])}
            </ul>
          </div>
        );
      })}
    </>
  );
}

/* ---------------- Step 2: heritage ---------------- */
const SLOTS = ["first", "second"] as const;
export function StepHeritage({ c, set }: StepProps) {
  const mixed = c.ancestry?.kind === "mixed";
  const [mode, setMode] = useState<"single" | "mixed">(mixed ? "mixed" : "single");
  const setFc = (k: string, v: string | string[]) => set((x) => ({ ...x, featureChoices: { ...x.featureChoices, [k]: v } }));
  const str = (k: string) => (typeof c.featureChoices[k] === "string" ? (c.featureChoices[k] as string) : "");
  const single = c.ancestry?.kind === "single" ? c.ancestry.id : null;
  const feats = ancestryFeatures(c);
  const hasBreath = feats.some((f) => f.id === "elemental-breath");
  const mx = c.ancestry?.kind === "mixed" ? c.ancestry : null;
  const sayings = Array.isArray(c.featureChoices["orderborne-sayings"]) ? (c.featureChoices["orderborne-sayings"] as string[]) : ["", "", ""];
  const setMode2 = (m: "single" | "mixed") => { setMode(m); setTicks([]); set((x) => ({ ...x, ancestry: m === "single" ? null : { kind: "mixed", label: "", first: "", second: "" } })); };
  // Mixed: the two ticked cards. A tick without a feature is only on screen (the saved shape is first/second); a saved character opens with the ones it has.
  const [ticks, setTicks] = useState<string[]>([]);
  const ticked = [...new Set([mx?.first, mx?.second, ...ticks].filter((id): id is string => !!id && !!getAncestry(id)))].slice(0, 2);
  const slotAnc = (() => { const spare = ticked.filter((id) => id !== mx?.first && id !== mx?.second); return SLOTS.map((slot) => getAncestry(mx?.[slot] || spare.shift())); })();
  const setSlots = (f: (m: { first: string; second: string }) => { first: string; second: string }) => set((x) => { const m = x.ancestry?.kind === "mixed" ? x.ancestry : null; return { ...x, ancestry: { kind: "mixed", label: m?.label ?? "", ...f({ first: m?.first ?? "", second: m?.second ?? "" }) } }; });
  const toggleTick = (id: string) => {
    if (ticked.includes(id)) { setTicks(ticked.filter((t) => t !== id)); setSlots((m) => ({ first: m.first === id ? "" : m.first, second: m.second === id ? "" : m.second })); }
    else if (ticked.length < 2) setTicks([...ticked, id]);
  };
  const pickFeature = (slot: (typeof SLOTS)[number], id: string) => {
    if (id && !ticked.includes(id) && ticked.length < 2) setTicks([...ticked, id]); else setTicks(ticked); // a pick ticks its card; the old one stays ticked until you untick it
    setSlots((m) => ({ ...m, [slot]: id }));
  };
  const groups = (list: AncestryRec[]) => [{ label: "Core Rulebook", list: list.filter((a) => a.book === "core") }, { label: "Hope & Fear", list: list.filter((a) => a.book !== "core") }];
  return (
    <>
      <Intro eyebrow="Where you come from" title="Heritage">Your heritage is an ancestry and a community. An ancestry gives you two features; a community gives you one. <Cite src={core(16)} /></Intro>

      <GroupLabel>Ancestry</GroupLabel>
      <SubGroup title="" label="Ancestry kind">
        {(["single", "mixed"] as const).map((m) => (
          <Sub key={m} name={m === "single" ? "One ancestry" : "Mixed ancestry"} meta={m === "single" ? "Both features of one ancestry" : "One feature from each of two ancestries"} checked={mode === m} tab src={m === "mixed" ? core(71) : undefined} onPick={() => setMode2(m)} />
        ))}
      </SubGroup>

      {mode === "single" ? groups(ANCESTRIES).map((g) => (
        <div key={g.label}><GroupLabel>{g.label}</GroupLabel>
          <CardGrid label={`${g.label} ancestries`} role="radio" eagerRows={g.label === "Core Rulebook" ? 1 : 0}
            entries={g.list.map((a) => ({
              id: `a-${a.id}`, name: a.name, book: a.book, art: cardArt("ancestry", a.id), src: a.src, checked: single === a.id, sigil: "star", kind: "Ancestry card", summary: a.features.map((f) => f.name).join(" · "),
              facts: a.features.map((f) => f.name).join(" · "),
              onPick: () => set((x) => ({ ...x, ancestry: { kind: "single", id: a.id } })),
              detail: <>{a.features.map((f) => <FeatRow key={f.id} name={f.name} text={f.summary} />)}</>,
            }))} /></div>
      )) : (
        <>
          <div className="hsg-formcard hsg-cut">
            <Field id="mix-label" label="Your heritage's name" value={mx?.label ?? ""} max={MAX_LABEL} hint="For example a hyphenated pair, or a name of your own."
              onChange={(v) => set((x) => ({ ...x, ancestry: { kind: "mixed", label: v, first: mx?.first ?? "", second: mx?.second ?? "" } }))} />
            <div className="v-mixed" data-testid="mixed-thumbs">
              {SLOTS.map((slot, i) => {
                const rec = slotAnc[i], art = cardArt("ancestry", rec?.id), got = !!mx?.[slot];
                return (
                  <figure key={slot} className={got ? undefined : "v-half"}>
                    {art ? <ArtImage className="v-cardimg" file={art.thumb} alt={art.alt} sigil="star" label={rec?.name} /> : <ArtMissing w={360} h={505} alt="" className="v-cardimg" label={rec?.name ?? "Tick one below"} />}
                    <figcaption>{`${i === 0 ? "First" : "Second"} feature${rec ? ` from ${rec.name}` : ""}${got ? "" : " (not picked yet)"}`}</figcaption>
                  </figure>
                );
              })}
            </div>
            {SLOTS.map((slot, i) => {
              const rec = getAncestry(mx?.[slot]), other = mx?.[SLOTS[1 - i]] ?? "";
              return (
                <div key={slot} className="fld">
                  <label htmlFor={`mix-${slot}`} className="feat-k">{i === 0 ? "First feature (from one ancestry)" : "Second feature (from the other)"}</label>
                  <select id={`mix-${slot}`} className="inp" value={mx?.[slot] ?? ""} onChange={(e) => pickFeature(slot, e.target.value)}>
                    <option value="">Choose…</option>
                    {(ticked.length === 2 ? ticked.map((id) => getAncestry(id)!) : ANCESTRIES).filter((a) => a.id !== other).map((a) => <option key={a.id} value={a.id}>{a.name}: {a.features[i].name}{a.book !== "core" ? " · H&F" : ""}</option>)}
                  </select>
                  {rec ? <FeatRow name={rec.features[i].name} text={rec.features[i].summary} src={rec.src} /> : null}
                </div>
              );
            })}
            <Reading id="DHB14" />
          </div>
          <p className="sh-note">Pick the two ancestries on their cards, then a feature from each. The cards stay half-dim until a feature from each is chosen.</p>
          {groups(ANCESTRIES).map((g) => (
            <div key={g.label}><GroupLabel>{g.label}</GroupLabel>
              <CardGrid label={`${g.label} ancestries`} role="checkbox" eagerRows={g.label === "Core Rulebook" ? 1 : 0} pick="Tick" unpick="Untick"
                entries={g.list.map((a) => ({
                  id: `a-${a.id}`, name: a.name, book: a.book, art: cardArt("ancestry", a.id), src: a.src, checked: ticked.includes(a.id), sigil: "star", kind: "Ancestry card", summary: a.features.map((f) => f.name).join(" · "),
                  facts: a.features.map((f) => f.name).join(" · "),
                  blocked: !ticked.includes(a.id) && ticked.length >= 2 ? "Remove one first" : undefined,
                  half: ticked.includes(a.id) && mx?.first !== a.id && mx?.second !== a.id,
                  onPick: () => toggleTick(a.id),
                  inline: <>{a.features.map((f) => <FeatRow key={f.id} name={f.name} text={f.summary} />)}</>,
                }))} /></div>
          ))}
        </>
      )}
      {hasBreath ? <Field id="drakona-el" label="Elemental Breath: your element" value={str("drakona-element")} onChange={(v) => setFc("drakona-element", v)} max={MAX_SHORT} /> : null}
      {feats.some((f) => f.id === "purposeful-design") ? <p className="sh-note">Clank: you choose which Experience gets the extra +1 in the Experiences step.</p> : null}

      <GroupLabel>Community</GroupLabel>
      <CardGrid label="Community" role="radio" eagerRows={0}
        entries={COMMUNITIES.map((k) => ({
          id: `c-${k.id}`, name: k.name, book: k.book, art: cardArt("community", k.id), src: k.src, checked: c.communityId === k.id, sigil: "star", kind: "Community card", summary: k.feature.name, facts: k.feature.name,
          onPick: () => set((x) => (x.communityId === k.id ? x : { ...x, communityId: k.id, adjectives: [] })),
          detail: (
            <>
              <FeatRow name={k.feature.name} text={k.feature.summary} />
              {k.id === "orderborne" ? (
                <div className="feat"><span className="feat-k">Your three sayings</span>
                  {[0, 1, 2].map((i) => (
                    <input key={i} className="inp" aria-label={`Saying ${i + 1}`} type="text" maxLength={MAX_SAYING} value={sayings[i] ?? ""} onChange={(e) => { const n = [...sayings, "", "", ""].slice(0, 3); n[i] = e.target.value; setFc("orderborne-sayings", n); }} />))}</div>
              ) : null}
              {k.id === "wanderborne" ? <p className="sh-note">A Nomadic Pack is added to your inventory.</p> : null}
            </>
          ),
        }))} />

      <Adjectives c={c} set={set} />
      <TransformationPick c={c} set={set} />
    </>
  );
}

/** The six adjectives the book prints for the community: tick any, or roll a d6 for the one at that position. */
function Adjectives({ c, set }: Pick<StepProps, "c" | "set">) {
  const [rolled, setRolled] = useState<string | null>(null);
  const com = getCommunity(c.communityId), list = adjectivesOf(c.communityId);
  if (!com || !list.length) return null;
  const toggle = (w: string) => set((x) => ({ ...x, adjectives: x.adjectives.includes(w) ? x.adjectives.filter((y) => y !== w) : [...x.adjectives, w] }));
  const roll = () => {
    const r = Math.floor(Math.random() * 6) + 1, w = adjectiveForRoll(c.communityId, r)!;
    setRolled(`You rolled a ${r}: ${w}.`);
    set((x) => (x.adjectives.includes(w) ? x : { ...x, adjectives: [...x.adjectives, w] }));
  };
  return (
    <div data-testid="adjectives">
      <GroupLabel>{com.name} adjectives (optional)</GroupLabel>
      <div className="hsg-formcard hsg-cut">
        <p className="sh-note">The book describes {com.name} people as often: tick the ones that fit your character, or roll a d6 for one. <Cite src={com.src} /></p>
        <div className="hsg-values" role="group" aria-label={`${com.name} adjectives`}>
          {list.map((w, i) => {
            const on = c.adjectives.includes(w);
            return <button key={w} type="button" className={`bbtn hsg-btn ${on ? "hsg-btn--hope" : "hsg-btn--ghost"}`} aria-pressed={on} data-adj={w} onClick={() => toggle(w)}><span aria-hidden="true">{i + 1}. </span>{w}</button>;
          })}
        </div>
        <div className="hsg-values">
          <button type="button" className="bbtn hsg-btn hsg-btn--ghost" data-testid="adj-roll" onClick={roll}>Roll d6</button>
          <span className="sh-note" role="status" data-testid="adj-rolled">{rolled ?? ""}</span>
        </div>
      </div>
    </div>
  );
}

/** Optional H&F transformation: one at most, needs the GM's permission, not part of the domain card limit. */
function TransformationPick({ c, set }: Pick<StepProps, "c" | "set">) {

  return (
    <>
      <GroupLabel>Transformation (optional)</GroupLabel>
      <p className="sh-note">A transformation brings a benefit and a drawback. It needs your GM&apos;s permission, you can have only one, and it does not count against your domain card limit. <Cite src={hf(34)} /></p>
      <CardGrid label="Transformation" role="radio" eagerRows={0}
        entries={[
          { id: "none-t", name: "No transformation", src: hf(34), checked: !c.transformationId, sigil: "duo", kind: "", facts: "Most characters take none.", onPick: () => set((x) => ({ ...x, transformationId: null })) },
          ...TRANSFORMATIONS.map((t) => ({
            id: t.id, name: t.name, book: t.book, art: cardArt("transformation", t.id), src: t.src, checked: c.transformationId === t.id, sigil: "star", kind: "Transformation card", summary: t.blurb,
            facts: <><b>Needs GM permission</b> · {t.features.map((f) => f.name).join(" · ")}</>,
            onPick: () => set((x) => ({ ...x, transformationId: t.id })),
            detail: <><p className="sh-note">{t.blurb}</p>{t.features.map((f) => <FeatRow key={f.id} name={f.name} text={f.summary} />)}</>,
          })),
        ]} />
    </>
  );
}

/* ---------------- Step 3: traits ---------------- */
export function StepTraits({ c, set, d }: StepProps) {
  const [sel, setSel] = useState<number | null>(null);
  const cls = getClass(c.classId), sug = getSuggested(c.classId);
  const pool = [2, 1, 1, 0, 0, -1];
  const used = TRAITS.map((t) => c.traits[t]).filter((v): v is number => v !== null);
  const remaining = [...pool]; for (const v of used) { const i = remaining.indexOf(v); if (i >= 0) remaining.splice(i, 1); }
  const fmt = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : "0");
  const click = (t: Trait) => {
    const cur = c.traits[t];
    if (sel !== null) { set((x) => ({ ...x, traits: { ...x.traits, [t]: sel } })); setSel(null); }
    else if (cur !== null) set((x) => ({ ...x, traits: { ...x.traits, [t]: null } }));
  };
  const shown = Array.from(new Set(remaining));
  return (
    <>
      <Intro eyebrow="Your strengths" title="Assign traits">Give each of the six traits one of these values: +2, +1, +1, 0, 0, −1. Tap a value, then tap a trait. Tap a filled trait to clear it. <Cite src={core(17)} /></Intro>
      <GroupLabel>Suggested traits</GroupLabel>
      <div className="hsg-formcard hsg-cut" data-testid="suggested-traits">
        {!cls ? <p className="sh-note">Pick a class first to see what its guide suggests.</p> : sug ? (
          <>
            <p className="sh-note">The class guide suggests these for a {cls.name}: <GuideCite src={sug.src} /></p>
            <ul className="hsg-values" aria-label={`Suggested traits for ${cls.name}`}>
              {TRAITS.map((t) => <li key={t} className="hsg-sug" data-sug={t}><span>{cap(t)}</span> <b>{fmt(sug.traits[t])}</b></li>)}
            </ul>
            <button type="button" className="bbtn hsg-btn hsg-btn--hope" data-testid="use-suggested" onClick={() => { set((x) => ({ ...x, traits: { ...sug.traits } })); setSel(null); }}>Use suggested traits for {cls.name}</button>
            <p className="sh-note">This fills all six. You can still change any of them below.</p>
          </>
        ) : <p className="sh-note">The class guides and Hope &amp; Fear print no suggested traits for {cls.name}, so there is nothing to fill in. Assign the values yourself below.</p>}
      </div>
      <GroupLabel>Values left</GroupLabel>
      <div className="hsg-values" role="group" aria-label="Values left to assign">
        {shown.length === 0 ? <span className="sh-note">All six values are placed.</span> : shown.map((v) => (
          <button key={v} type="button" className={`bbtn hsg-btn ${sel === v ? "hsg-btn--hope" : "hsg-btn--ghost"}`} aria-pressed={sel === v} onClick={() => setSel(sel === v ? null : v)} data-val={v}>
            {fmt(v)}{remaining.filter((x) => x === v).length > 1 ? ` ×${remaining.filter((x) => x === v).length}` : ""}</button>))}
      </div>
      <GroupLabel>Traits</GroupLabel>
      <ul className="opts hsg-opts hsg-opts--grid">
        {TRAITS.map((t) => {
          const e = d.traits[t], cur = c.traits[t];
          return (
            <Row key={t} name={cap(t)}
              meta={<><span>{TRAIT_VERBS[t]}</span>{cur !== null && e.effective !== cur ? <span>With your gear: <b>{fmt(e.effective ?? 0)}</b></span> : null}</>}
              aside={<button type="button" className={`bbtn hsg-btn hsg-btn--trait ${cur !== null ? "hsg-btn--hope" : "hsg-btn--ghost"}`} onClick={() => click(t)} aria-label={cur === null ? (sel === null ? `${cap(t)}: not set` : `Set ${cap(t)} to ${fmt(sel)}`) : `${cap(t)} is ${fmt(cur)}. ${sel === null ? "Clear it" : `Replace with ${fmt(sel)}`}`}
                disabled={cur === null && sel === null} data-trait={t}>{cur === null ? (sel === null ? "–" : `Set ${fmt(sel)}`) : fmt(cur)}</button>} />
          );
        })}
      </ul>
    </>
  );
}

/* ---------------- Step 4: derived numbers ---------------- */
export function StepNumbers({ c, d }: StepProps) {
  const [open, setOpen] = useState<string | null>("evasion");
  const rows: { k: keyof Derived["why"]; label: string; v: string }[] = [
    { k: "evasion", label: "Evasion", v: String(d.evasion) }, { k: "hp", label: "Hit Points", v: String(d.hp) }, { k: "stress", label: "Stress", v: String(d.stress) }, { k: "hope", label: "Hope", v: `${d.hope} of ${d.hopeMax}` },
  ];
  return (
    <>
      <Intro eyebrow="Worked out for you" title="Your numbers">These come from your class, ancestry and subclass. Nothing to choose here: tap “why?” to see how each was worked out. Armor and thresholds appear after Equipment. <Cite src={core(18)} /></Intro>
      <ul className="opts hsg-opts">
        {rows.map((r) => (
          <Row key={r.k} h="h2" name={r.label}
            aside={<><span className="v hsg-stat" data-stat={r.k}>{r.v}</span>
              <button type="button" className="why hsg-whybtn" aria-expanded={open === r.k} aria-label={`Why is ${r.label} ${r.v}?`} onClick={() => setOpen(open === r.k ? null : r.k)}>why?<Sv id="i-chev" /></button></>}>
            {open === r.k ? <div className="opt-body hsg-opt__body hsg-opt__body--always"><div className="hsg-whysum hsg-whysum--flat"><WhyRows rows={d.why[r.k]} total={r.v} /></div></div> : null}
          </Row>
        ))}
        <Row h="h2" name="Proficiency" aside={<><span className="v hsg-stat" data-stat="proficiency">{d.proficiency}</span><Cite src={core(18)} /></>} />
      </ul>
      {c.subclassId === "stalwart" ? <div style={{ marginTop: "var(--space-4)" }}><Reading id="DHB13" /></div> : null}
    </>
  );
}

/** The breakdown as a worked sum: each row is one number (or a Major / Severe pair), what it is, and the page. */
const pair = (v: string) => { const p = v.split("/").map((x) => x.trim()); return p.length === 2 ? p : null; };
function WhyNums({ v, both }: { v: string; both?: boolean }) {
  const p = pair(v) ?? (both ? [v, v] : null);
  return p ? <><span className="hsg-whysum__n">{p[0]}</span><span className="hsg-whysum__slash">/</span><span className="hsg-whysum__n">{p[1]}</span></> : <span className="hsg-whysum__n hsg-whysum__n--one">{v}</span>;
}
/** both: a single number applies to Major and Severe alike (thresholds), so it is shown in both columns. */
export function WhyRows({ rows, total, both, totalLabel = "Total" }: { rows: Derived["why"]["evasion"]; total: string; both?: boolean; totalLabel?: string }) {
  return (
    <div className="whyrows">
      {rows.map((r, i) => (
        <div key={i} className={`hsg-whysum__row${r.value.trim().startsWith("+") ? " hsg-whysum__row--add" : ""}`}>
          <WhyNums v={r.value} both={both} /><span className="hsg-whysum__what">{r.label}</span>{r.src ? <Cite src={r.src} /> : null}
        </div>
      ))}
      <div className="hsg-whysum__row hsg-whysum__row--total"><WhyNums v={total} /><span className="hsg-whysum__what">{totalLabel}</span></div>
    </div>
  );
}

/* ---------------- Step 5: equipment ---------------- */
const rangeName = (r: string) => ({ veryClose: "Very Close" } as Record<string, string>)[r] ?? cap(r);
const dmg = (w: WeaponRec) => `${w.damage.dice}${w.damage.mod ? `+${w.damage.mod}` : ""} ${w.damage.type === "mag" ? "magic" : "physical"}`;

/** "Use suggested weapons and armor": fills the slots from the class guide. A slot that already holds something else is replaced only after a one-line confirm; afterwards Undo is offered for 10 seconds. */
const UNDO_MS = 10_000;
function SuggestedGear({ c, set, cls }: { c: Character; set: StepProps["set"]; cls: ReturnType<typeof getClass> }) {
  const sug = getSuggested(c.classId), plan = planSuggested(c);
  const [ask, setAsk] = useState(false);
  const [undo, setUndo] = useState<GearSet | null>(null);
  useEffect(() => { if (!undo) return; const t = setTimeout(() => setUndo(null), UNDO_MS); return () => clearTimeout(t); }, [undo]);
  if (!cls) return null;
  if (!sug || !plan) return (
    <div className="v-suggest hsg-cut" data-testid="gear-none">
      <p className="v-suggest__cap" style={{ margin: 0 }}>Hope &amp; Fear prints no suggested gear for this class.{cls.grantedWeapon ? ` ${cls.grantedWeapon.name} is your built-in weapon.` : ""}</p>
    </div>
  );
  const apply = () => {
    setUndo(plan.have); setAsk(false);
    set((x) => {
      const fc = { ...x.featureChoices }; delete fc[BARE_BONES_NOTICE];
      return { ...x, primaryId: plan.want.primaryId, secondaryId: plan.want.secondaryId, armorId: plan.want.armorId, featureChoices: fc };
    });
  };
  const restore = () => { const g = undo; if (!g) return; setUndo(null); set((x) => ({ ...x, primaryId: g.primaryId, secondaryId: g.secondaryId, armorId: g.armorId })); };
  const w = sug.primaryWeapon, sw = sug.secondaryWeapon, ar = sug.armor;
  const rangeLabel = (r: string) => rangeName(r);
  return (
    <div className="v-suggest hsg-cut" data-testid="gear-suggest">
      <div className="v-suggest__row">
        <button className="hsg-btn hsg-btn--ghost" type="button" disabled={plan.unchanged} onClick={() => (plan.replaces.length ? setAsk(true) : apply())}><Sv id="i-check" /> Use suggested weapons and armor</button>
        {plan.unchanged ? <span className="sh-note" role="status">Already set.</span> : null}
      </div>
      <p className="v-suggest__cap" data-testid="gear-hint">From the {cls.name} class guide <GuideCite src={sug.src} /> It is only a suggestion: pick whatever you like.</p>
      <ul>
        <li><b>Primary:</b> <span>{w.name} ({cap(w.trait)} · {rangeLabel(w.range)} · {w.damage.dice}{w.damage.mod ? `+${w.damage.mod}` : ""} {w.damage.type})</span></li>
        <li><b>Secondary:</b> <span>{sw ? `${sw.name} (${cap(sw.trait)} · ${rangeLabel(sw.range)} · ${sw.damage.dice}${sw.damage.mod ? `+${sw.damage.mod}` : ""} ${sw.damage.type})` : "none"}</span></li>
        <li><b>Armor:</b> <span>{ar.name} (thresholds {ar.baseThresholds.major}/{ar.baseThresholds.severe}, score {ar.baseScore})</span></li>
      </ul>
      {ask ? (
        <div className="v-confirm" role="group" aria-label="Replace your choices?" data-testid="gear-confirm">
          <b>Replace {plan.replaces.map((r) => r.slot === "armor" ? "your armor" : `your ${r.slot} weapon`).join(", ").replace(/, ([^,]*)$/, " and $1")}?</b> {plan.replaces.map((r) => `You chose ${r.haveName}; this puts ${r.wantName} in its place.`).join(" ")}
          <div className="hsg-actions"><button className="hsg-btn hsg-btn--hope" type="button" data-testid="gear-replace" onClick={apply}>Replace</button><button className="hsg-btn hsg-btn--ghost" type="button" onClick={() => setAsk(false)}>Keep mine</button></div>
        </div>
      ) : null}
      {undo ? <p className="v-undo" role="status" data-testid="gear-undone-note">Suggested gear applied. <button type="button" className="linkish" data-testid="gear-undo" onClick={restore}>Undo</button></p> : null}
    </div>
  );
}

export function StepEquipment({ c, set, d }: StepProps) {
  const cls = getClass(c.classId);
  const warrior = cls?.id === COMBAT_TRAINING.classId;
  const setFc = (k: string, v: string) => set((x) => ({ ...x, featureChoices: { ...x.featureChoices, [k]: v } }));
  const primaries = tier1Weapons().filter((w) => w.slot !== "secondary"), secondaries = tier1Weapons().filter((w) => w.slot === "secondary");
  const primary = WEAPONS.find((w) => w.id === c.primaryId);
  const [hb, setHb] = useState("");
  const magicBlock = (w: WeaponRec) => ((w.category === "magic" || w.trait === "spellcast") && !d.spellcastTrait ? `Your subclass has no Spellcast trait, so you can't use a magic weapon.` : undefined);
  const view = (w: WeaponRec) => d.weapons.find((x) => x.rec?.id === w.id);
  const wFacts = (w: WeaponRec) => <><b>{cap(w.trait === "spellcast" ? "Spellcast" : w.trait)} · {rangeName(w.range)}</b> · {dmg(w)} · {w.burden === 2 ? "Two-handed" : "One-handed"}{w.effects.length ? ` · ${w.feature?.summary}` : ""}</>;
  const wBody = (w: WeaponRec) => (
    <>
      <Feat k="Your damage roll"><FeatRow name={view(w)?.damage ?? ""} text={`Proficiency ${d.proficiency} × ${w.damage.dice}${w.damage.mod ? `, plus ${w.damage.mod}. The flat bonus is not multiplied.` : "."}`} src={core(113)} /></Feat>
      <Feat k="Feature">{w.feature ? <FeatRow name={w.feature.name} text={w.feature.summary} /> : <FeatRow text="None." />}</Feat>
      {w.slot === "wheelchair" ? <p className="sh-note">A combat wheelchair counts as your primary weapon.</p> : null}
    </>
  );
  const none = (id: string, label: string, checked: boolean, pick: () => void, tab: boolean, note: string) => (
    <Opt id={id} name={label} checked={checked} tab={tab} onPick={pick} facts={note} />
  );
  const pIds = primaries.map((w) => w.id), tabP = tabFor(cls?.grantedWeapon ? ["none-p", ...pIds] : pIds, c.primaryId ?? (cls?.grantedWeapon ? "none-p" : null));
  const sIds = secondaries.map((w) => w.id), tabS = tabFor(["none-s", ...sIds], c.secondaryId ?? "none-s");
  // Bare Bones (Valor card, Core p.341): offered when one of the class's domains is Valor; it needs the card in a level 1 slot
  const bbOffered = !!cls?.domains.includes(BARE_BONES.domain);
  const hasBB = c.domainCardIds.includes(BARE_BONES.cardId), slotFree = c.domainCardIds.length < d.domainCardCount;
  const strB = d.traits.strength.effective ?? 0;
  const noticed = c.featureChoices[BARE_BONES_NOTICE] === "removed";
  const setArmor = (id: string | null) => set((x) => {
    const fc = { ...x.featureChoices }; delete fc[BARE_BONES_NOTICE];
    const cards = id === BARE_BONES.armorId && !x.domainCardIds.includes(BARE_BONES.cardId) ? [...x.domainCardIds, BARE_BONES.cardId] : x.domainCardIds;
    return { ...x, armorId: id, featureChoices: fc, domainCardIds: cards };
  });
  const aIds = ARMORS.filter((a) => a.tier === 1).map((a) => a.id), tabA = tabFor(["none-a", ...aIds, ...(bbOffered ? [BARE_BONES.armorId] : [])], c.armorId ?? "none-a");
  const hasTraitChoice = !!cls?.grantedWeapon && !c.primaryId && !c.secondaryId;
  return (
    <>
      <Intro eyebrow="What you carry" title="Starting equipment">Take one two-handed primary weapon, or one one-handed primary and one one-handed secondary. Then one armor, a potion and one of your class items. <Cite src={core(18)} /></Intro>

      <SuggestedGear c={c} set={set} cls={cls} />

      <GroupLabel>Primary weapon</GroupLabel>
      <Group label="Primary weapon" grid>
        {cls?.grantedWeapon ? none("none-p", "No weapon", !c.primaryId, () => set((x) => ({ ...x, primaryId: null, secondaryId: null })), tabP("none-p"), `Use ${cls.grantedWeapon.name}: d8+d6 physical, +1 Evasion while it is your only weapon.`) : null}
        {primaries.map((w) => (
          <Opt key={w.id} id={w.id} name={w.name} book={w.book} src={w.src} wide sigil={w.category === "magic" ? "staff" : "rogue"} checked={c.primaryId === w.id} tab={tabP(w.id)} blocked={magicBlock(w)} facts={wFacts(w)}
            onPick={() => set((x) => ({ ...x, primaryId: w.id, secondaryId: w.burden === 2 && !warrior ? null : x.secondaryId }))}>{wBody(w)}</Opt>
        ))}
      </Group>

      <GroupLabel>Secondary weapon (optional)</GroupLabel>
      <Group label="Secondary weapon" grid>
        {none("none-s", "No secondary", !c.secondaryId, () => set((x) => ({ ...x, secondaryId: null })), tabS("none-s"), "Leave the off hand free.")}
        {secondaries.map((w) => {
          const blocked = !c.primaryId ? "Pick a primary weapon first." : primary && primary.burden === 2 && !warrior ? `Both hands are in use. The ${primary.name} is two-handed, so you can't add a secondary weapon.` : magicBlock(w);
          return <Opt key={w.id} id={w.id} name={w.name} book={w.book} src={w.src} wide sigil={w.category === "magic" ? "staff" : "shield"} checked={c.secondaryId === w.id} tab={tabS(w.id)} blocked={blocked} facts={wFacts(w)} onPick={() => set((x) => ({ ...x, secondaryId: w.id }))}>{wBody(w)}</Opt>;
        })}
      </Group>
      {warrior ? <p className="sh-note">Warrior: Combat Training ignores burden when you equip weapons, so any pairing is allowed. <Cite src={COMBAT_TRAINING.src} /></p> : null}
      {hasTraitChoice ? (
        <SubGroup title="Brawler’s Strike: choose its trait" label="Brawler's Strike trait">
          {TRAITS.map((t) => <Sub key={t} name={cap(t)} checked={c.featureChoices["brawler-trait"] === t} tab src={cls!.classFeatures[0].src} onPick={() => setFc("brawler-trait", t)} />)}
        </SubGroup>
      ) : null}

      <GroupLabel>Armor</GroupLabel>
      {noticed ? <p className="sh-note" role="status" data-testid="bb-removed">You took the Bare Bones card off your loadout, so your armor is now &ldquo;none&rdquo;. Pick armor below, or take the card again on the domain cards step.</p> : null}
      {hasBB && getArmor(c.armorId) ? <p className="sh-note" data-testid="bb-info">You hold the Bare Bones card but wear armor, so the card does nothing. It only applies when you wear no armor. <Cite src={BARE_BONES.src} /></p> : null}
      <Group label="Armor" grid>
        {none("none-a", "No armor", !c.armorId, () => setArmor(null), tabA("none-a"), "Major threshold = level, Severe = 2 × level, Armor Score 0. The book says to pick one.")}
        {ARMORS.filter((a) => a.tier === 1).map((a) => (
          <Opt key={a.id} id={a.id} name={a.name} book={a.book} src={a.src} wide sigil="shield" checked={c.armorId === a.id} tab={tabA(a.id)} onPick={() => setArmor(a.id)}
            facts={<><b>Thresholds {a.baseThresholds.major} / {a.baseThresholds.severe}</b> · Armor Score {a.baseScore}{a.feature ? ` · ${a.feature.name}` : ""}</>}>
            <Feat k="Feature">{a.feature ? <FeatRow name={a.feature.name} text={a.feature.summary} /> : <FeatRow text="None." />}</Feat>
            <Feat k="With your level"><FeatRow text={`Thresholds ${a.baseThresholds.major + 1} / ${a.baseThresholds.severe + 1} at level 1.`} src={core(114)} /></Feat>
          </Opt>
        ))}
        {bbOffered ? (
          <Opt id={BARE_BONES.armorId} name="Bare Bones (no armor)" book="core" src={BARE_BONES.src} wide sigil="shield" checked={c.armorId === BARE_BONES.armorId} tab={tabA(BARE_BONES.armorId)}
            blocked={!hasBB && !slotFree ? <>Bare Bones is a Valor card, and both of your level 1 domain card slots are taken. <Link className="linkish" href={`/builder/edit?c=${c.id}&step=cards`}>Swap a card</Link> to make room.</> : undefined}
            onPick={() => setArmor(BARE_BONES.armorId)}
            facts={<><b>Armor Score {BARE_BONES.baseScore} + Strength = {Math.max(0, BARE_BONES.baseScore + strB)}</b> · Thresholds {BARE_BONES.thresholds.major + c.level} / {BARE_BONES.thresholds.severe + c.level} · Valor card</>}>
            <Feat k="How it works"><FeatRow text={`Wear no armor and take the Bare Bones card: Armor Score is ${BARE_BONES.baseScore} + your Strength (${strB >= 0 ? "+" : "−"}${Math.abs(strB)} now), and base thresholds are ${BARE_BONES.thresholds.major} / ${BARE_BONES.thresholds.severe}.`} src={BARE_BONES.src} /></Feat>
            <Feat k="With your level"><FeatRow text={`Thresholds ${BARE_BONES.thresholds.major + c.level} / ${BARE_BONES.thresholds.severe + c.level} at level ${c.level}.`} src={core(114)} /></Feat>
            <Reading id="BB1" />
            {hasBB ? null : <p className="sh-note">Choosing this adds the Bare Bones card to your domain cards.</p>}
          </Opt>
        ) : null}
      </Group>

      <GroupLabel>Potion</GroupLabel>
      <Group label="Potion">
        {([["health", "Minor Health Potion", "Clears Hit Points: roll a d4."], ["stamina", "Minor Stamina Potion", "Clears Stress: roll a d4."]] as const).map(([id, name, note]) => (
          <Opt key={id} id={`potion-${id}`} name={name} src={core(19)} checked={c.potion === id} tab={tabFor(["potion-health", "potion-stamina"], c.potion ? `potion-${c.potion}` : null)(`potion-${id}`)} onPick={() => set((x) => ({ ...x, potion: id }))} facts={note} />
        ))}
      </Group>
      <GroupLabel>Class item</GroupLabel>
      <Group label="Class item">
        {cls ? cls.classItems.map((it, i) => (
          <Opt key={i} id={`item-${i}`} name={cap(it)} src={cls.src} checked={c.classItem === i} tab={tabFor(["item-0", "item-1"], c.classItem === null ? null : `item-${c.classItem}`)(`item-${i}`)} onPick={() => set((x) => ({ ...x, classItem: i as 0 | 1 }))} facts={`${cls.name} class item`} />
        )) : <p className="sh-note">Pick a class first.</p>}
      </Group>

      <GroupLabel>Always in your pack</GroupLabel>
      <div className="v-chipset" data-testid="standard-take">
        {STANDARD_TAKE.map((t) => <span key={t} className="v-chip v-chip--fixed"><Sv id="i-check" /> {t}</span>)}
      </div>
      <p className="sh-note">Included for everyone. <Cite src={core(19)} /></p>
      <GroupLabel>Also in your pack</GroupLabel>
      <div className="hsg-formcard hsg-cut">
        {c.communityId === "wanderborne" ? <FeatRow name="Nomadic Pack" text="From your community." src={getCommunity("wanderborne")!.feature.src} /> : null}
        <Field id="gold" label="Gold" value={c.gold} max={MAX_SHORT} onChange={(v) => set((x) => ({ ...x, gold: v }))} hint={`The book gives no number for the handful, so write what you have. ${GOLD_UNITS}.`} />
        <Reading id="DHB17" />
        <p className="sh-note">Gold units: <Cite src={GOLD_SRC} /></p>
        <Field id="focus" label="What you carry your spells in (optional)" value={c.spellFocus} max={MAX_LABEL} onChange={(v) => set((x) => ({ ...x, spellFocus: v }))} />
      </div>

      <GroupLabel>Homebrew item (optional)</GroupLabel>
      <div className="hsg-formcard hsg-formcard--brew">
        <p className="sh-note">Not from the book. Changes no numbers. Plain text, up to {MAX_HOMEBREW_TEXT} characters.</p>
        <Field id="hb-item" label="Item or note" value={hb} onChange={setHb} />
        {(() => { const bad = hb ? homebrewIssues([{ id: "x", kind: "item", text: hb, homebrew: true }]) : []; return <>
          <Errors issues={bad} />
          <button type="button" className="bbtn hsg-btn hsg-btn--ghost" disabled={!hb.trim() || bad.length > 0} onClick={() => { set((x) => ({ ...x, customEntries: [...x.customEntries, { id: `hb${Date.now().toString(36)}`, kind: "item", text: hb.trim(), homebrew: true }] })); setHb(""); }}>Add homebrew item</button></>; })()}
        {c.customEntries.filter((e) => e.kind === "item").length ? (
          <ul className="opts hsg-opts">{c.customEntries.filter((e) => e.kind === "item").map((e) => (
            <Row key={e.id} brew name={e.text} meta="Inventory item · Not from the book. Changes no numbers."
              aside={<><Brew /><button type="button" className="linkish" onClick={() => set((x) => ({ ...x, customEntries: x.customEntries.filter((y) => y.id !== e.id) }))}>Remove<span className="sr-only"> {e.text}</span></button></>} />))}</ul>
        ) : null}
      </div>
    </>
  );
}

export const STEP_TITLES: Record<StepId, { short: string; long: string }> = {
  you: { short: "You", long: "You" }, class: { short: "Class", long: "Class & subclass" }, heritage: { short: "Heritage", long: "Heritage" }, traits: { short: "Traits", long: "Traits" },
  numbers: { short: "Numbers", long: "Your numbers" }, equipment: { short: "Equipment", long: "Equipment" }, background: { short: "Look", long: "Look & background" },
  experiences: { short: "Experiences", long: "Experiences" }, cards: { short: "Domain cards", long: "Domain cards" }, connections: { short: "Connections", long: "Connections" },
};

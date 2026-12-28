"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { marlowe, newCharacter } from "../../lib/builder/character";
import { deleteCharacter, duplicateCharacter, importText, listCharacters, readAll, saveCharacter } from "../../lib/builder/storage";
import { getAncestry, getClass, getCommunity } from "../../lib/builder/data";
import { artUrl, classArt } from "../../lib/builder/art";
import { dataUrlToBlob, idbStore } from "../../lib/builder/portrait";
import type { Character } from "../../lib/builder/types";
import { GroupLabel, Intro, Reason } from "./ui";
import { usePortraitUrl } from "./StepYou";
import { Sv } from "./BuilderRoot";
import { citeOf, core } from "../../lib/builder/cite";
import { choicesLeft, firstIncompleteStep, validate } from "../../lib/builder/validate";
import { offerable, readMeta, standing, type Link as SyncLink } from "../../lib/builder/sync";
import { retry, saveToAccount, useSync } from "../../lib/builder/syncRuntime";

const ancestryName = (c: Character) => c.ancestry?.kind === "single" ? getAncestry(c.ancestry.id)?.name : c.ancestry?.kind === "mixed" ? c.ancestry.label || [getAncestry(c.ancestry.first)?.name, getAncestry(c.ancestry.second)?.name].filter(Boolean).join(" / ") : undefined;
/** "Level 1 Sorcerer · Elf · Loreborne", whatever has been chosen so far. */
const summary = (c: Character) => [[`Level ${c.level}`, getClass(c.classId)?.name].filter(Boolean).join(" "), ancestryName(c), getCommunity(c.communityId)?.name].filter(Boolean).join(" · ");

/** The round picture on a saved row: the player's portrait, else the class art, else the Hope and Fear mark. */
function RowPic({ c }: { c: Character }) {
  const own = usePortraitUrl(c.id, c.portrait);
  const tile = classArt(c.classId)?.tile;
  const [bad, setBad] = useState<string | null>(null);
  const src = own ?? (tile ? artUrl(tile) : null);
  if (!src || bad === src) return <span className="v-row__pic v-row__pic--art v-row__pic--none" aria-hidden="true"><Sv id="duo" /></span>;
  // a plain img: the player's own photo behind an object URL, or the class art on R2
  // eslint-disable-next-line @next/next/no-img-element
  return <img className={`v-row__pic${own ? "" : " v-row__pic--art"}`} src={src} alt="" width={48} height={48} data-testid={own ? "row-portrait" : "row-art"} onError={() => setBad(src)} />;
}
export default function Start() {
  const router = useRouter();
  const [list, setList] = useState<Character[] | null>(null);
  const [corrupt, setCorrupt] = useState(false);
  const [confirm, setConfirm] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [links, setLinks] = useState<Record<string, SyncLink>>({});
  const file = useRef<HTMLInputElement>(null);
  const sync = useSync(), me = sync.userId;
  const refresh = () => { setList(listCharacters()); setLinks(readMeta().links); setCorrupt(readAll().corrupt); };
  // reading the browser's storage must wait until after hydration; sync changes the browser's list too (sign-in merge, the button)
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { refresh(); }, [sync.version]);
  // signed in: another account's characters on this browser are not shown, and never offered to this one
  const shown = list && me ? list.filter((c) => standing(c.id, me, links) !== "other-account") : list;
  const unsaved = shown && me && sync.ready ? offerable(shown, me, links) : [];

  const grouped = !!me && sync.ready && !sync.offline; // account unreachable: the standing of a character is not known, so one plain list
  const browserOnly = grouped && shown ? shown.filter((c) => standing(c.id, me!, links) === "browser-only") : [];
  const mine = shown ? shown.filter((c) => !browserOnly.includes(c)) : [];
  const who = (c: Character) => c.name || "unnamed character";
  const rowOf = (c: Character, only: boolean) => {
    const left = choicesLeft(validate(c));
    return (
      <li key={c.id} className="v-row hsg-cut" data-testid="saved-row">
        <RowPic c={c} />
        <div className="v-row__txt">
          <h2 className="v-row__name">{c.name || "Unnamed character"}</h2>
          <p className="v-row__meta">{summary(c)}{left ? <> · <span className="v-unf">Not finished: {left} {left === 1 ? "choice" : "choices"} left</span></> : null}</p>
          {me && sync.failed.has(c.id) ? <p className="hsg-note sync-row" data-testid="failed">Not saved to your account yet. It is still in this browser. <button className="linkish" type="button" onClick={() => void retry(c.id)}>Try again<span className="sr-only"> for {who(c)}</span></button></p> : null}
        </div>
        <div className="v-row__acts">
          {only ? <button className="bbtn hsg-btn hsg-btn--hope" type="button" disabled={sync.busy} onClick={() => void saveToAccount([c.id])}>Add to my account<span className="sr-only">: {who(c)}</span></button> : null}
          <Link className={`bbtn hsg-btn ${only ? "hsg-btn--ghost" : "hsg-btn--hope"}`} href={`/builder/sheet?c=${c.id}`}>Open<span className="sr-only"> {who(c)}</span></Link>
          <Link className="bbtn hsg-btn hsg-btn--ghost" href={`/builder/edit?c=${c.id}&step=${firstIncompleteStep(validate(c)) ?? "you"}`}>Edit<span className="sr-only"> {who(c)}</span></Link>
          <button className="bbtn hsg-btn hsg-btn--ghost" type="button" onClick={() => void duplicate(c)}>Duplicate<span className="sr-only"> {who(c)}</span></button>
          {confirm === c.id ? (
            <><button className="bbtn hsg-btn hsg-btn--hope" type="button" onClick={() => { deleteCharacter(c.id); void idbStore.del(c.id); setConfirm(null); refresh(); }}>Delete for good</button>
              <button className="bbtn hsg-btn hsg-btn--ghost" type="button" onClick={() => setConfirm(null)}>Keep</button></>
          ) : <button className="bbtn hsg-btn hsg-btn--ghost" type="button" onClick={() => setConfirm(c.id)}>Delete<span className="sr-only"> {who(c)}</span></button>}
        </div>
      </li>
    );
  };
  const open = (c: Character) => router.push(`/builder/edit?c=${c.id}&step=you`); // a new or imported character starts at step 1
  const create = (c: Character) => { if (!saveCharacter(c)) setMsg("This browser would not save the character. You can still build it; export the file to keep it."); open(c); };
  /** The copy gets its own picture (stored under its own id), so deleting one never removes the other's. */
  const duplicate = async (c: Character) => {
    const copy = duplicateCharacter(c.id);
    const blob = copy && c.portrait ? await idbStore.get(c.id) : null;
    if (copy && blob && (await idbStore.put(copy.id, blob))) saveCharacter({ ...copy, portrait: copy.id });
    refresh();
  };
  const onFile = async (f: File | undefined) => {
    if (!f) return;
    const r = importText(await f.text());
    if (!r.ok) { setMsg(r.error); return; }
    const id = readAll().characters[r.character.id] ? newCharacter().id : r.character.id;
    const blob = r.portraitData ? dataUrlToBlob(r.portraitData) : null;
    const kept = blob ? await idbStore.put(id, blob) : false; // the picture is stored under the character's id
    create({ ...r.character, id, portrait: kept ? id : null });
  };

  return (
    <>
      <Intro eyebrow="Hope & Fear" title="Character Builder">Build a level 1 Daggerheart character from the Core Rulebook and Hope &amp; Fear. Every option links to its page in the book. {me ? "Your characters are saved to your account, and a copy stays in this browser." : "Your characters stay in this browser."} <a className="textlink" href={citeOf(core(13)).href} target="_blank" rel="noopener">Read Character Creation in the Core Rulebook (p.13)<span className="sr-only">, opens in a new tab</span></a>.</Intro>
      <div className="sh-actions hsg-actions">
        <button className="bbtn hsg-btn hsg-btn--hope" type="button" onClick={() => create(newCharacter())}>New character <Sv id="i-arrow" /></button>
        <button className="bbtn hsg-btn hsg-btn--ghost" type="button" onClick={() => create(marlowe())}>Load the book’s example: Marlowe</button>
        <button className="bbtn hsg-btn hsg-btn--ghost" type="button" onClick={() => file.current?.click()}>Import file</button>
        <input ref={file} type="file" accept=".json,application/json" hidden aria-label="Import a character file" onChange={(e) => { void onFile(e.target.files?.[0]); e.target.value = ""; }} />
      </div>
      {msg ? <div role="alert"><Reason><b>{msg}</b></Reason></div> : null}
      {corrupt ? <div role="alert"><Reason><b>The saved characters in this browser could not be read, so they are not shown. They have not been deleted.</b></Reason></div> : null}
      {unsaved.length ? (
        <div className="hsg-formcard hsg-cut sync-banner" data-testid="save-banner" role="region" aria-label="Characters not in your account">
          <p className="hsg-txt"><b>{unsaved.length === 1 ? "1 character on this browser isn’t" : `${unsaved.length} characters on this browser aren’t`} saved to your account.</b></p>
          <div className="sh-actions hsg-actions"><button className="bbtn hsg-btn hsg-btn--hope" type="button" disabled={sync.busy} onClick={() => void saveToAccount()}>{sync.busy ? "Saving…" : "Save to my account"}</button></div>
        </div>
      ) : null}
      {sync.note ? <div role={sync.failed.size ? "alert" : "status"} data-testid="save-note"><Reason><b>{sync.note}</b></Reason></div> : null}
      {me ? <p className="hsg-note"><Link className="linkish" href="/builder/account">My links</Link>: the short links you have made.</p> : null}
      {me && sync.offline ? <p className="hsg-note" role="status">Your account could not be reached, so only this browser’s characters are shown. Changes are kept here and sent when it works again.</p> : null}
      {shown === null ? <><GroupLabel>Saved characters</GroupLabel><p className="hsg-txt">Loading…</p></> : shown.length === 0 ? <><GroupLabel>{me ? "My characters" : "Saved characters"}</GroupLabel><div className="hsg-formcard hsg-cut" data-testid="empty"><p className="hsg-txt">Nothing saved yet. Start a new character above.</p></div></> : (
        <>
          <GroupLabel>{grouped ? "My characters" : "Saved characters"}</GroupLabel>
          {mine.length ? <ul className="v-saved" data-testid="saved">{mine.map((c) => rowOf(c, false))}</ul> : <p className="hsg-txt" data-testid="saved-none">None of your characters are in your account yet.</p>}
          {grouped && browserOnly.length ? (
            <div className="v-group">
              <GroupLabel>This browser only</GroupLabel>
              <p className="v-group-note" data-testid="browser-only">Made here before you signed in. Add them to keep them everywhere.</p>
              <ul className="v-saved" data-testid="saved-browser">{browserOnly.map((c) => rowOf(c, true))}</ul>
            </div>
          ) : null}
        </>
      )}
    </>
  );
}

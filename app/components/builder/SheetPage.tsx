"use client";
import { MAX_REPORT_NOTE } from "../../lib/builder/rules";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { derive, ancestryFeatures } from "../../lib/builder/derive";
import { DATA_VERSION, getTransformation, getArmor, getClass, getCommunity, getSubclass, getWeapon } from "../../lib/builder/data";
import { newId } from "../../lib/builder/character";
import { blobToDataUrl, idbStore } from "../../lib/builder/portrait";
import { useSync } from "../../lib/builder/syncRuntime";
import { liveLinkFor, loadSharedBySlug, shareShortLink, turnOffLink } from "../../lib/builder/shortlinkRuntime";
import { shareKind, shortUrl } from "../../lib/builder/shortlink";
import { standing, readMeta } from "../../lib/builder/sync";
import { builderAccountsOn, supabaseSettings } from "../../lib/supabase/env";
import { portraitUrl as portraitUrlOf } from "../../lib/builder/portraitSync";
import { exportText, isStored, loadCharacter, saveCharacter } from "../../lib/builder/storage";
import { SHARE_KEY, packCharacter, packedFromHash, reportText, shareUrl, unpackCharacter } from "../../lib/builder/share";
import { choicesLeft, firstIncompleteStep, validate } from "../../lib/builder/validate";
import { citeOf } from "../../lib/builder/cite";
import type { Character, Src } from "../../lib/builder/types";
import Sheet from "./Sheet";
import { usePortraitUrl } from "./StepYou";
import { Reason } from "./ui";
import { Sv } from "./BuilderRoot";

type Load = { state: "loading" } | { state: "missing" } | { state: "off" } | { state: "unreachable" } | { state: "bad"; error: string } | { state: "ok"; c: Character; shared: boolean; remotePortrait?: string | null };

async function copy(text: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); return true; } catch { return false; }
}

/** `slug`: the page at /builder/s/<slug>, the live shared view of an account character. Without it: a saved character or an old #s= link. */
export default function SheetPage({ slug }: { slug?: string } = {}) {
  const router = useRouter();
  const sp = useSearchParams();
  const id = sp.get("c") ?? "";
  const [load, setLoad] = useState<Load>({ state: "loading" });
  const [msg, setMsg] = useState("");
  const [manual, setManual] = useState<{ label: string; text: string } | null>(null);
  const [blocked, setBlocked] = useState(false);
  const [note, setNote] = useState("");
  const h1 = useRef<HTMLHeadingElement>(null);
  const sync = useSync(), syncVersion = sync.version; // signed in: a character from the account may arrive after this page opens
  const me = sync.userId;
  const [liveSlug, setLiveSlug] = useState<string | null>(null); // this character's live short link, when signed in and it has one

  useEffect(() => {
    if (slug) return;
    let live = true;
    const run = async () => {
      // a character saved in this browser wins (its address-bar #s= copy is only for other browsers); otherwise the #s= payload is a shared copy
      const mine = id ? loadCharacter(id) : null;
      const packed = packedFromHash(window.location.hash);
      if (mine) {
        if (live) { setLoad({ state: "ok", c: mine, shared: false }); if (!isStored(mine.id)) setBlocked(true); }
      } else if (packed) {
        const r = await unpackCharacter(packed);
        if (live) setLoad(r.ok ? { state: "ok", c: r.character, shared: true } : { state: "bad", error: r.error });
      } else if (live) setLoad({ state: "missing" });
    };
    void run();
    window.addEventListener("hashchange", run);
    return () => { live = false; window.removeEventListener("hashchange", run); };
  }, [id, syncVersion, slug]);
  // the short-link page asks for the character as it is now, every time it opens
  useEffect(() => {
    if (!slug) return;
    let live = true;
    void loadSharedBySlug(slug).then((r) => {
      if (!live) return;
      setLoad(r.kind === "ok" ? { state: "ok", c: r.character, shared: true, remotePortrait: r.portraitPath } : r.kind === "bad" ? { state: "bad", error: r.error } : r.kind === "off" ? { state: "off" } : { state: "unreachable" });
    });
    return () => { live = false; };
  }, [slug]);
  useEffect(() => { if (load.state !== "loading") h1.current?.focus({ preventScroll: true }); }, [load.state]);

  const c = load.state === "ok" ? load.c : null;
  const d = useMemo(() => (c ? derive(c) : null), [c]);
  const issues = useMemo(() => (c ? validate(c) : []), [c]);
  const ownUrl = usePortraitUrl(c?.id ?? "", load.state === "ok" && !load.shared ? c?.portrait ?? null : null);
  // a short link shows the account's picture straight from the public bucket; a long link or file never carries one
  const settings = supabaseSettings();
  const portraitUrl = load.state === "ok" && load.shared ? (settings ? portraitUrlOf(settings.url, load.remotePortrait) : null) : ownUrl;

  // Keep the address bar shareable: a saved character's sheet URL carries its own #s= copy, refreshed when the character changes.
  // history.replaceState, so no new history entry; copying the address bar then works like the Share link in another browser.
  const stored = load.state === "ok" && !load.shared;
  const cid = load.state === "ok" ? load.c.id : null;
  useEffect(() => {
    if (!cid || !stored || !me || !sync.ready) return;
    let live = true;
    void liveLinkFor(cid).then((s) => { if (live) setLiveSlug(s); });
    return () => { live = false; setLiveSlug(null); };
  }, [cid, stored, me, sync.ready]);
  useEffect(() => {
    if (!c || !stored) return;
    let live = true;
    void packCharacter(c).then((p) => {
      if (!live) return;
      const url = `${window.location.pathname}?c=${encodeURIComponent(c.id)}#${SHARE_KEY}=${p}`;
      if (window.location.pathname + window.location.search + window.location.hash !== url) window.history.replaceState(window.history.state, "", url);
    });
    return () => { live = false; };
  }, [c, stored]);

  if (load.state === "loading") return <p className="hsg-txt" role="status">Loading…</p>;
  if (load.state === "missing") return (<div className="hsg-intro"><h1 className="hsg-h1" ref={h1} tabIndex={-1}>Character not found</h1><p data-testid="not-found">This character lives in someone else&rsquo;s browser. Ask them for the Share link (on their sheet page).</p><p>To share your own: on your sheet, tap Share link and send that.</p><p><Link className="linkish" href="/builder">Back to the builder</Link></p></div>);
  if (load.state === "off") return (<div className="hsg-intro"><h1 className="hsg-h1" ref={h1} tabIndex={-1}>{"This link was turned off or doesn't exist"}</h1><p data-testid="link-off">Ask the player for a new Share link.</p><p><Link className="linkish" href="/builder">Back to the builder</Link></p></div>);
  if (load.state === "unreachable") return (<div className="hsg-intro"><h1 className="hsg-h1" ref={h1} tabIndex={-1}>This link could not be opened right now</h1><p data-testid="link-unreachable">The character could not be loaded. Check your connection and reload the page.</p><p><Link className="linkish" href="/builder">Back to the builder</Link></p></div>);
  if (load.state === "bad") return (<div className="hsg-intro"><h1 className="hsg-h1" ref={h1} tabIndex={-1}>Share link not readable</h1><div role="alert"><Reason><b>{load.error}</b></Reason></div><p><Link className="linkish" href="/builder">Back to the builder</Link></p></div>);
  if (!c || !d) return null;

  const shared = load.shared;
    const tell = (m: string) => { setMsg(m); setManual(null); };
  const give = async (label: string, text: string, extra = "") => { if (await copy(text)) tell(`${label} copied.${extra ? ` ${extra}` : ""}`); else { setMsg(extra); setManual({ label, text }); } };
  const mine = !shared && isStored(c.id) && !!me && standing(c.id, me, readMeta().links) !== "other-account";
  // linked to this account and the last upload did not fail: the account has it, so the line says so
  const inAccount = mine && !!me && standing(c.id, me, readMeta().links) === "synced" && !sync.offline && !sync.failed.has(c.id);
  const onShare = async () => {
    const origin = window.location.origin;
    if (slug) return give("Share link", shortUrl(origin, slug)); // the short link page: the link is the address
    if (shareKind({ accountsOn: builderAccountsOn(), userId: me, mine }) === "short" && me) {
      tell("Making your short link…");
      const r = await shareShortLink(c, me, origin);
      if (r.kind === "short") { setLiveSlug(r.slug); return give("Share link", r.url); }
      return give("Share link", await shareUrl(origin, c), r.why);
    }
    return give("Share link", await shareUrl(origin, c));
  };
  const onTurnOff = async () => {
    if (!liveSlug) return;
    if (await turnOffLink(liveSlug)) { setLiveSlug(null); tell("Short link turned off. The old link no longer opens."); } else tell("The short link could not be turned off just now. Try again.");
  };
  const onExport = async () => {
    // the portrait lives in this browser's IndexedDB; the file carries it as a data URL
    const blob = c.portrait && !shared ? await idbStore.get(c.id) : null;
    const url = URL.createObjectURL(new Blob([exportText(c, blob ? await blobToDataUrl(blob) : null)], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url; a.download = `${(c.name.trim() || "character").replace(/[^\w-]+/g, "-").toLowerCase()}.dhchar.json`;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
    tell("Character file downloaded.");
  };
  const onSaveCopy = () => {
    // a short link's character, and any copy made while signed in, is a new character; signed out, an old link keeps its id unless that is taken here
    const copyOf: Character = { ...c, id: slug || me || loadCharacter(c.id) ? newId() : c.id };
    if (saveCharacter(copyOf)) { setBlocked(false); setLoad({ state: "ok", c: copyOf, shared: false }); router.replace(`/builder/sheet?c=${copyOf.id}`); } else setBlocked(true);
  };
  const where: Src[] = [getClass(c.classId)?.src, getSubclass(c.subclassId)?.src, ...ancestryFeatures(c).map((f) => f.src), getCommunity(c.communityId)?.src, getTransformation(c.transformationId)?.src,
    getWeapon(c.primaryId)?.src, getWeapon(c.secondaryId)?.src, getArmor(c.armorId)?.src].filter((s): s is Src => !!s)
    .filter((s, i, a) => a.findIndex((t) => citeOf(t).href === citeOf(s).href && t.book === s.book) === i);
  const onReport = () => give("Report", reportText(c, d, where, note, window.location.origin));

  return (
    <>
      <div className="b-intro-sheet hsg-toolbar">
        <p className="sh-note hsg-note">Level {c.level} {getClass(c.classId)?.name ?? ""}. {slug ? "A shared sheet: it shows the character as it is now, and it is not saved here unless you save a copy." : shared ? "A shared copy: it is not saved in this browser unless you save it." : blocked ? "Not saved in this browser." : inAccount ? "Saved to your account and in this browser." : "Saved in this browser."}</p>
        {c.dataVersion !== DATA_VERSION ? <p className="sh-note hsg-note" role="note">The rules data was updated after you built this character; the numbers below use the new data.</p> : null}
        {issues.some((i) => i.level === "error") ? (
          <div className="hsg-reason err" data-testid="unfinished" role="note">
            <Sv id="i-block" /><div><p><b>Not finished: {choicesLeft(issues)} {choicesLeft(issues) === 1 ? "choice" : "choices"} left.</b> {shared ? "This is a copy of an unfinished character." : "The sheet shows what is filled in so far."}</p></div>
            {shared ? null : <Link className="bbtn hsg-btn hsg-btn--hope" href={`/builder/edit?c=${c.id}&step=${firstIncompleteStep(issues)}`}>Finish building</Link>}
          </div>
        ) : null}
        {blocked ? <div role="alert"><Reason><b>Not saved in this browser: export the file to keep it.</b></Reason></div> : null}
        <div className="sh-actions hsg-actions">
          <button className="bbtn hsg-btn hsg-btn--hope" type="button" onClick={() => window.print()}>Print / Save as PDF</button>
          <button className="bbtn hsg-btn hsg-btn--ghost" type="button" onClick={() => void onShare()}>Share link</button>
          {!shared && me && liveSlug ? <button className="bbtn hsg-btn hsg-btn--ghost" type="button" onClick={() => void onTurnOff()}>Turn off short link</button> : null}
          <button className="bbtn hsg-btn hsg-btn--ghost" type="button" onClick={() => void onExport()}>Export file</button>
          {shared ? <button className="bbtn hsg-btn hsg-btn--ghost" type="button" onClick={onSaveCopy}>{me ? "Save a copy to my account" : "Save a copy in this browser"}</button>
            : <Link className="bbtn hsg-btn hsg-btn--ghost" href={`/builder/edit?c=${c.id}&step=${firstIncompleteStep(issues) ?? "you"}`}>Edit</Link>}
        </div>
        <p className="sh-note hsg-note" role="status" data-testid="sheet-status">{msg}</p>
        {!shared && builderAccountsOn() && sync.checked && !me ? <p className="sh-note hsg-note" data-testid="short-hint"><Link className="linkish" href={`/signin?next=${encodeURIComponent(`/builder/sheet?c=${c.id}`)}`}>Sign in for a short link</Link></p> : null}
        {manual ? (
          <label className="fld" htmlFor="manual-copy"><span className="feat-k hsg-lbl">{manual.label}: copy this text</span>
            <textarea id="manual-copy" className="inp ta" readOnly rows={4} value={manual.text} onFocus={(e) => e.currentTarget.select()} /></label>
        ) : null}
        <details className="report">
          <summary className="linkish">Something wrong? Copy a report</summary>
          <label className="fld" htmlFor="report-note"><span className="feat-k hsg-lbl">What looks wrong (optional)</span>
            <textarea id="report-note" className="inp ta" rows={3} maxLength={MAX_REPORT_NOTE} value={note} onChange={(e) => setNote(e.target.value)} /></label>
          <p className="sh-note hsg-note">The report has the rules data version, the numbers shown and the book pages to check. It leaves out your homebrew text, your name and your answers.</p>
          <button className="bbtn hsg-btn hsg-btn--ghost" type="button" onClick={() => void onReport()}>Copy report</button>
        </details>
      </div>
      <Sheet c={c} d={d} h1Ref={h1} portraitUrl={portraitUrl} />
    </>
  );
}

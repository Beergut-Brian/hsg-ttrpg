"use client";
import Link from "next/link";
import { useState } from "react";
import { browserClient } from "../../lib/supabase/client";
import { supabaseSettings } from "../../lib/supabase/env";
import { idbStore } from "../../lib/builder/portrait";
import { portraitUrl } from "../../lib/builder/portraitSync";
import { buildBackup, zipName, type AccountRow } from "../../lib/builder/downloadAll";
import { CONFIRM } from "../../lib/builder/accountWords";
import { SYNC_KEY } from "../../lib/builder/sync";
import { useSync } from "../../lib/builder/syncRuntime";
import { GroupLabel, Reason } from "./ui";

/** /builder/account, signed in: Download all my characters (a ZIP of files), and Delete my account. */
export default function AccountTools() {
  const sync = useSync(), me = sync.userId;
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState<"zip" | "del" | null>(null);
  const [asking, setAsking] = useState(false);
  const [typed, setTyped] = useState("");
  const [gone, setGone] = useState(false);

  if (gone) return <div className="hsg-formcard hsg-cut" data-testid="account-deleted" role="status"><p className="hsg-txt"><b>Your account is deleted.</b> Its characters and pictures are gone from the account. Any copies in this browser are still here: <Link className="linkish" href="/builder">go to the builder</Link>.</p></div>;
  if (!me) return null;

  const download = async () => {
    const client = browserClient(), s = supabaseSettings();
    if (!client || !s) return;
    setBusy("zip"); setMsg(null);
    try {
      const { data, error } = await client.from("characters").select("id, data, portrait_path, deleted_at").is("deleted_at", null);
      if (error || !data) throw new Error("read");
      const fetchPortrait = async (path: string) => {
        const u = portraitUrl(s.url, path);
        try { const r = u ? await fetch(u) : null; if (r?.ok) return await r.blob(); } catch { /* the copy in this browser is tried next */ }
        const id = path.split("/")[1];
        return (await idbStore.get(id)) ?? null;
      };
      const r = await buildBackup(data as AccountRow[], fetchPortrait);
      if (!r.count) { setMsg({ ok: false, text: "There are no characters in your account to download." }); return; }
      const url = URL.createObjectURL(new Blob([r.zip as BlobPart], { type: "application/zip" }));
      const a = document.createElement("a"); a.href = url; a.download = zipName();
      document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
      const extra = [r.missing.length ? ` ${r.missing.length === 1 ? "One portrait" : `${r.missing.length} portraits`} could not be fetched, so ${r.missing.join(", ")} ${r.missing.length === 1 ? "is" : "are"} saved without ${r.missing.length === 1 ? "it" : "them"}.` : "", r.skipped ? ` ${r.skipped} could not be read and ${r.skipped === 1 ? "was" : "were"} left out.` : ""].join("");
      setMsg({ ok: !r.missing.length && !r.skipped, text: `Downloaded ${r.count} ${r.count === 1 ? "character" : "characters"}.${extra} Each file opens with Import file on the builder's first screen.` });
    } catch { setMsg({ ok: false, text: "Your characters could not be downloaded just now. Check your connection and try again." }); } finally { setBusy(null); }
  };

  const remove = async () => {
    setBusy("del"); setMsg(null);
    try {
      const r = await fetch("/api/builder/account/delete", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ confirm: CONFIRM }) });
      if (!r.ok) { setMsg({ ok: false, text: r.status === 503 ? "Deleting accounts is not switched on here yet. Nothing was deleted." : "Your account could not be deleted just now, and nothing was lost. Try again." }); return; }
      try { await browserClient()?.auth.signOut({ scope: "local" }); } catch { /* the account is already gone */ }
      try { localStorage.removeItem(SYNC_KEY); } catch { /* the copies here become "this browser only" */ }
      setGone(true);
    } catch { setMsg({ ok: false, text: "Your account could not be reached, and nothing was deleted. Try again." }); } finally { setBusy(null); }
  };

  return (
    <section aria-labelledby="acct-tools-h" data-testid="account-tools">
      <GroupLabel>Your data</GroupLabel>
      <div className="hsg-formcard hsg-cut">
        <h2 id="acct-tools-h" className="hsg-txt"><b>Download all my characters</b></h2>
        <p className="hsg-txt">One ZIP file with a file for every character in your account, portraits included. Each file is the same one Export file makes on a sheet.</p>
        <div className="sh-actions hsg-actions"><button className="bbtn hsg-btn hsg-btn--ghost" type="button" disabled={busy !== null} onClick={() => void download()}>{busy === "zip" ? "Preparing…" : "Download all my characters"}</button></div>
      </div>
      <div className="hsg-formcard hsg-cut" style={{ marginTop: 14 }}>
        <h2 className="hsg-txt"><b>Delete my account</b></h2>
        <p className="hsg-txt">This deletes your sign-in, every character in your account, their portraits and your short links. It cannot be undone. Copies already in this browser stay here.</p>
        {asking ? (
          <>
            <label className="fld" htmlFor="del-confirm"><span className="feat-k hsg-lbl">Type “{CONFIRM}” to go ahead</span>
              <input id="del-confirm" className="inp" type="text" autoComplete="off" value={typed} onChange={(e) => setTyped(e.target.value)} /></label>
            <div className="sh-actions hsg-actions">
              <button className="bbtn hsg-btn hsg-btn--hope" type="button" disabled={busy !== null || typed.trim().toLowerCase() !== CONFIRM} onClick={() => void remove()}>{busy === "del" ? "Deleting…" : "Delete my account for good"}</button>
              <button className="bbtn hsg-btn hsg-btn--ghost" type="button" disabled={busy !== null} onClick={() => { setAsking(false); setTyped(""); }}>Keep my account</button>
            </div>
          </>
        ) : <div className="sh-actions hsg-actions"><button className="bbtn hsg-btn hsg-btn--ghost" type="button" onClick={() => setAsking(true)}>Delete my account</button></div>}
      </div>
      {msg ? <div role={msg.ok ? "status" : "alert"} data-testid="tools-msg">{msg.ok ? <p className="sh-note hsg-note">{msg.text}</p> : <Reason><b>{msg.text}</b></Reason>}</div> : null}
    </section>
  );
}

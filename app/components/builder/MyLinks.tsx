"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { myLinks, turnOffLink } from "../../lib/builder/shortlinkRuntime";
import { shortUrl, type ShareRow } from "../../lib/builder/shortlink";
import { useSync } from "../../lib/builder/syncRuntime";
import { GroupLabel, Intro, Reason, Row } from "./ui";

type Item = ShareRow & { name: string };
const day = (t: string) => { const d = new Date(t); return Number.isNaN(d.getTime()) ? "" : d.toISOString().slice(0, 10); };

/** /builder/account: the short links this player has made, each with Copy and Turn off. */
export default function MyLinks() {
  const sync = useSync(), me = sync.userId;
  const [items, setItems] = useState<Item[] | null>(null);
  const [bad, setBad] = useState(false);
  const [msg, setMsg] = useState("");

  useEffect(() => {
    if (!me) return;
    let live = true;
    void myLinks().then((r) => { if (!live) return; if (r.ok) { setItems(r.links); setBad(false); } else setBad(true); });
    return () => { live = false; };
  }, [me]);

  const origin = typeof window === "undefined" ? "" : window.location.origin;
  const onCopy = async (slug: string) => {
    try { await navigator.clipboard.writeText(shortUrl(origin, slug)); setMsg("Link copied."); } catch { setMsg("Could not copy: select the link and copy it."); }
  };
  const onOff = async (it: Item) => {
    if (await turnOffLink(it.slug)) { setItems((l) => (l ?? []).filter((x) => x.slug !== it.slug)); setMsg(`The short link for ${it.name} is turned off.`); } else setMsg("That link could not be turned off just now. Try again.");
  };

  if (!sync.checked) return <p className="hsg-txt" role="status">Loading…</p>;
  if (!me) return (
    <>
      <Intro eyebrow="Your account" title="My links">Sign in to see the short links you have made.</Intro>
      <p><Link className="linkish" href={`/signin?next=${encodeURIComponent("/builder/account")}`}>Sign in</Link> · <Link className="linkish" href="/builder">Back to the builder</Link></p>
    </>
  );
  return (
    <>
      <Intro eyebrow="Your account" title="My links">Short links to your characters. Each one always shows the character as it is now. Turn a link off and it stops working for good.</Intro>
      {bad ? <div role="alert"><Reason><b>Your links could not be loaded just now. Reload the page to try again.</b></Reason></div> : null}
      <p className="sh-note hsg-note" role="status" data-testid="links-status">{msg}</p>
      <GroupLabel>Short links</GroupLabel>
      {items === null ? (bad ? null : <p className="hsg-txt">Loading…</p>) : items.length === 0 ? <div className="hsg-formcard hsg-cut" data-testid="no-links"><p className="hsg-txt">You have no short links. Open a character&rsquo;s sheet and tap Share link to make one.</p></div> : (
        <ul className="opts hsg-opts hsg-opts--grid" data-testid="links">
          {items.map((it) => (
            <Row key={it.slug} h="h2" name={it.name} meta={<>Made {day(it.created_at)}</>} testId="link-row">
              <p className="hsg-txt"><code className="link-url" data-testid="link-url">{shortUrl(origin, it.slug)}</code></p>
              <div className="saved-actions hsg-opt__foot">
                <button className="bbtn hsg-btn hsg-btn--ghost" type="button" onClick={() => void onCopy(it.slug)}>Copy<span className="sr-only"> link for {it.name}</span></button>
                <button className="bbtn hsg-btn hsg-btn--ghost" type="button" onClick={() => void onOff(it)}>Turn off<span className="sr-only"> link for {it.name}</span></button>
              </div>
            </Row>
          ))}
        </ul>
      )}
      <p><Link className="linkish" href="/builder">Back to the builder</Link></p>
    </>
  );
}

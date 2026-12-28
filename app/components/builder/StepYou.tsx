/* eslint-disable @next/next/no-img-element -- the portrait and the crop preview are the player's own photo behind an object URL, not a hosted asset */
"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { MAX_NAME, MAX_PRONOUNS, PORTRAIT_SIZE } from "../../lib/builder/rules";
import { MAX_ZOOM, UNREADABLE, cropRect, cropToWebp, decodeImage, fileProblem, idbStore, type Crop } from "../../lib/builder/portrait";
import { portraitEdited, retry, useSync } from "../../lib/builder/syncRuntime";
import { Sv } from "./BuilderRoot";
import { Intro } from "./ui";
import type { StepProps } from "./steps";

/** The saved portrait of a character as an object URL (null while loading or when there is none). `bump` reloads after a change. */
export function usePortraitUrl(id: string, portrait: string | null, bump = 0): string | null {
  const [url, setUrl] = useState<string | null>(null);
  const synced = useSync().version; // a picture that arrives from the account after this screen opened
  useEffect(() => {
    let live = true, made: string | null = null;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (!portrait) { setUrl(null); return; }
    void idbStore.get(id).then((b) => { if (!live) return; made = b ? URL.createObjectURL(b) : null; setUrl(made); });
    return () => { live = false; if (made) URL.revokeObjectURL(made); };
  }, [id, portrait, bump, synced]);
  return url;
}

const STEP = 0.05; // arrow-key move, as a share of the window

/** The crop sheet: a square window over the photo. Drag (or arrow keys) to move, slider or +/- to zoom. Esc or Cancel closes. */
function CropSheet({ img, src, onCancel, onUse, busy }: { img: ImageBitmap; src: string; onCancel: () => void; onUse: (c: Crop) => void; busy: boolean }) {
  const [crop, setCrop] = useState<Crop>({ zoom: 1, cx: 0.5, cy: 0.5 });
  const box = useRef<HTMLDivElement>(null), dlg = useRef<HTMLDivElement>(null), drag = useRef<{ x: number; y: number; cx: number; cy: number } | null>(null);
  const r = cropRect(img.width, img.height, crop);
  const clampC = useCallback((c: Crop): Crop => { const q = cropRect(img.width, img.height, c); return { zoom: Math.min(MAX_ZOOM, Math.max(1, c.zoom)), cx: (q.sx + q.side / 2) / img.width, cy: (q.sy + q.side / 2) / img.height }; }, [img]);
  const zoomTo = (z: number) => setCrop((c) => clampC({ ...c, zoom: z }));

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    dlg.current?.querySelector<HTMLElement>("[data-first]")?.focus();
    return () => opener?.focus();
  }, []);
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") { e.stopPropagation(); onCancel(); return; }
    if (e.key !== "Tab") return;
    const f = [...dlg.current!.querySelectorAll<HTMLElement>("button:not([disabled]), input, [tabindex='0']")];
    const a = document.activeElement;
    if (e.shiftKey && a === f[0]) { e.preventDefault(); f[f.length - 1].focus(); } else if (!e.shiftKey && a === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
  };
  const move = (dx: number, dy: number) => setCrop((c) => clampC({ ...c, cx: c.cx + dx * (r.side / img.width), cy: c.cy + dy * (r.side / img.height) }));
  const onPointerDown = (e: React.PointerEvent) => { box.current?.setPointerCapture(e.pointerId); drag.current = { x: e.clientX, y: e.clientY, cx: crop.cx, cy: crop.cy }; };
  const onPointerMove = (e: React.PointerEvent) => {
    const d = drag.current, w = box.current?.clientWidth; if (!d || !w) return;
    // one window pixel is r.side / w image pixels; dragging right moves the photo right, so the window moves left
    setCrop((c) => clampC({ ...c, cx: d.cx - ((e.clientX - d.x) / w) * (r.side / img.width), cy: d.cy - ((e.clientY - d.y) / w) * (r.side / img.height) }));
  };

  return (
    <div className="v-scrim v-scrim--sheet" role="presentation" onKeyDown={onKey}>
      <div className="v-dialog hsg-cut" role="dialog" aria-modal="true" aria-labelledby="crop-h" ref={dlg} data-testid="crop-sheet">
        <div className="v-dialog__head"><h2 id="crop-h">Crop your portrait</h2><button className="v-x" type="button" aria-label="Cancel" onClick={onCancel}>×</button></div>
        <div className="v-crop" ref={box} onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }}
          tabIndex={0} role="group" aria-label="Photo. Drag to move, or use the arrow keys." data-testid="crop-window"
          onKeyDown={(e) => { const k = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (k) { e.preventDefault(); move(k[0] * STEP * r.side, k[1] * STEP * r.side); } }}>
          {/* a plain img: the player's own photo, shown through an object URL */}
          <img src={src} alt="" draggable={false} style={{ width: `${(img.width / r.side) * 100}%`, left: `${(-r.sx / r.side) * 100}%`, top: `${(-r.sy / r.side) * 100}%` }} />
          <div className="v-crop__win" aria-hidden="true"><i /></div>
          <span className="v-crop__hint" aria-hidden="true">Drag to move</span>
        </div>
        <div className="v-zoomrow">
          <button type="button" className="hsg-btn hsg-btn--ghost v-expand" aria-label="Zoom out" onClick={() => zoomTo(crop.zoom - 0.25)}>−</button>
          <input type="range" min={1} max={MAX_ZOOM} step={0.01} value={crop.zoom} aria-label="Zoom" data-testid="crop-zoom" onChange={(e) => zoomTo(Number(e.target.value))} />
          <button type="button" className="hsg-btn hsg-btn--ghost v-expand" aria-label="Zoom in" onClick={() => zoomTo(crop.zoom + 0.25)}>+</button>
        </div>
        <p className="sh-note">Saved as a {PORTRAIT_SIZE} × {PORTRAIT_SIZE} square.</p>
        <div className="v-dialog__foot">
          <button type="button" className="hsg-btn hsg-btn--ghost" data-first onClick={onCancel}>Cancel</button>
          <button type="button" className="hsg-btn hsg-btn--hope" disabled={busy} onClick={() => onUse(crop)} data-testid="crop-use">{busy ? "Saving…" : "Use this"}</button>
        </div>
      </div>
    </div>
  );
}

/* ---------------- Step 1: You ---------------- */
export function StepYou({ c, set }: StepProps) {
  const [bump, setBump] = useState(0);
  const url = usePortraitUrl(c.id, c.portrait, bump);
  const [pending, setPending] = useState<{ img: ImageBitmap; src: string } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const sync = useSync(), signedIn = !!sync.userId;
  const up = useRef<HTMLInputElement>(null), cam = useRef<HTMLInputElement>(null);
  useEffect(() => () => { if (pending) { URL.revokeObjectURL(pending.src); pending.img.close(); } }, [pending]);

  const pick = async (f: File | undefined) => {
    if (!f) return;
    const bad = fileProblem(f); if (bad) { setErr(bad); return; }
    try { const img = await decodeImage(f); setErr(null); setPending({ img, src: URL.createObjectURL(f) }); } catch (e) { setErr(e instanceof Error ? e.message : UNREADABLE); }
  };
  const use = async (crop: Crop) => {
    if (!pending) return;
    setBusy(true);
    try {
      const blob = await cropToWebp(pending.img, crop);
      if (!(await idbStore.put(c.id, blob))) throw new Error("This browser would not store the photo, so it was not saved.");
      portraitEdited(c.id); set((x) => ({ ...x, portrait: x.id })); setBump((n) => n + 1); setErr(null); setPending(null);
    } catch (e) { setErr(e instanceof Error ? e.message : UNREADABLE); setPending(null); } finally { setBusy(false); }
  };
  const remove = async () => { await idbStore.del(c.id); portraitEdited(c.id); set((x) => ({ ...x, portrait: null })); setErr(null); };
  const fileInput = (ref: React.RefObject<HTMLInputElement | null>, label: string, capture?: "user") => (
    <input ref={ref} type="file" accept="image/*" capture={capture} hidden aria-label={label} data-testid={capture ? "portrait-camera" : "portrait-file"} onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ""; }} />
  );

  return (
    <>
      <Intro eyebrow="Begin your legend" title="Who are you?">A name and a face. Rules come next. Everything here can change later, and the name can wait until Review.</Intro>
      <div className="v-you">
        <div className="v-you__frame">
          {url ? (
            <div className="v-portrait hsg-cut" data-testid="portrait-frame"><img src={url} alt="Your portrait" width={280} height={280} /></div>
          ) : (
            <div className="v-portrait v-portrait--empty hsg-cut" data-testid="portrait-frame"><div><Sv id="duo" /><br />No portrait yet</div></div>
          )}
        </div>
          <div className="v-portrait__btns">
            {url ? (
              <>
                <button className="hsg-btn hsg-btn--ghost" type="button" onClick={() => up.current?.click()}>Change</button>
                <button className="hsg-btn hsg-btn--ghost" type="button" onClick={() => void remove()}>Remove</button>
              </>
            ) : (
              <>
                <button className="hsg-btn hsg-btn--ghost" type="button" onClick={() => up.current?.click()}>Upload</button>
                <button className="hsg-btn hsg-btn--ghost" type="button" onClick={() => cam.current?.click()}>Take photo</button>
              </>
            )}
          </div>
          {fileInput(up, "Choose a portrait picture")}{fileInput(cam, "Take a portrait photo", "user")}
        <div className="v-you__fields">
          <div className="hsg-formcard hsg-cut">
            <label className="fld" htmlFor="name"><span className="feat-k hsg-lbl">Name</span>
              <input id="name" className="inp" type="text" value={c.name} maxLength={MAX_NAME} placeholder="What do they call you?" onChange={(e) => set((x) => ({ ...x, name: e.target.value }))} /></label>
            <label className="fld" htmlFor="pronouns"><span className="feat-k hsg-lbl">Pronouns</span>
              <input id="pronouns" className="inp" type="text" value={c.pronouns} maxLength={MAX_PRONOUNS} placeholder="e.g. she/her, they/them" onChange={(e) => set((x) => ({ ...x, pronouns: e.target.value }))} /></label>
            <p className="sh-note">Portrait: JPG, PNG, WebP or a phone photo. You crop it square; it is saved at {PORTRAIT_SIZE} × {PORTRAIT_SIZE}.</p>
          </div>
          {err ? <div role="alert" className="v-err" data-testid="portrait-error"><b>{err}</b></div> : null}
          {signedIn && sync.portraitFailed.has(c.id) ? (
            <div role="alert" className="v-err" data-testid="portrait-sync-error"><b>Your portrait is saved in this browser, but it could not be sent to your account. It will be tried again.</b> <button className="linkish" type="button" onClick={() => void retry(c.id)}>Try again now</button></div>
          ) : null}
          <p className="sh-note" style={{ marginTop: 14 }} data-testid="portrait-note">{signedIn ? "The portrait goes to your account with the character, so it shows on your other devices and on your short link. A long share link does not carry it." : "The portrait stays in this browser, with the character. Export the file from the sheet to keep or move it; a share link does not carry it."}</p>
        </div>
      </div>
      {pending ? <CropSheet img={pending.img} src={pending.src} busy={busy} onCancel={() => setPending(null)} onUse={(cr) => void use(cr)} /> : null}
    </>
  );
}

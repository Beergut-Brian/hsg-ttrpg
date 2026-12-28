/* eslint-disable @next/next/no-img-element -- plain <img> on purpose: the art is pre-sized WebP on R2, not next/image (ART-PLAN, Hosting) */
"use client";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { KeyboardEvent, ReactNode } from "react";
import { artSrcSet, artUrl, tileCols, type ArtFile, type CardArt } from "../../lib/builder/art";
import type { Src } from "../../lib/builder/types";
import { Sv } from "./BuilderRoot";
import { Cite } from "./ui";

interface ArtProps {
  /** The file to show (a thumb, tile, hero or full file). */
  file: ArtFile;
  /** A bigger file of the same picture: the browser picks by `sizes`. */
  full?: ArtFile;
  sizes?: string;
  /** Informative alt text; "" when the name is always visible next to the picture (class art). */
  alt: string;
  className?: string;
  eager?: boolean;
  /** Sigil in the fallback, from the sprite (sg-*). */
  sigil?: string;
  /** Text in the fallback: the item's name. */
  label?: string;
}

/** What shows where a picture is missing: the box keeps its shape, with the item's sigil and name. */
export function ArtMissing({ w, h, alt, className, sigil, label }: { w: number; h: number; alt: string; className?: string; sigil?: string; label?: string }) {
  return (
    <span className={`v-missing${className ? ` ${className}` : ""}`} data-testid="art-missing" style={{ aspectRatio: `${w} / ${h}` }}
      role={alt ? "img" : undefined} aria-label={alt || undefined} aria-hidden={alt ? undefined : true}>
      <Sv id={`sg-${sigil ?? "star"}`} className="v-missing__sigil" />
      {label ? <span className="v-missing__name" aria-hidden="true">{label}</span> : null}
    </span>
  );
}

function ArtImageInner({ file, full, sizes, alt, className, eager, sigil, label }: ArtProps) {
  const [bad, setBad] = useState(false);
  const ref = useRef<HTMLImageElement>(null);
  // an image that failed before React attached onError (server-rendered, or cached as broken) shows the fallback too
  useEffect(() => { const i = ref.current; if (i && i.complete && i.naturalWidth === 0) setBad(true); }, []);
  if (bad) return <ArtMissing w={file.w} h={file.h} alt={alt} className={className} sigil={sigil} label={label} />;
  return (
    <img ref={ref} className={className} src={artUrl(file)} srcSet={full ? artSrcSet([file, full]) : undefined} sizes={full ? sizes : undefined}
      width={file.w} height={file.h} alt={alt} loading={eager ? "eager" : "lazy"} decoding="async" onError={() => setBad(true)} />
  );
}
/** A plain `<img>` with width and height, lazy except the first row, and a visible fallback (sigil and name) when the file is missing. */
export const ArtImage = (p: ArtProps) => <ArtImageInner key={p.file.file} {...p} />;

/** Tile columns now (2, 3 or 4), tracking the viewport like the CSS. Two on the server and until mounted. */
export function useTileCols(): 2 | 3 | 4 {
  const [n, setN] = useState<2 | 3 | 4>(2);
  useEffect(() => {
    const on = () => setN(tileCols(window.innerWidth));
    on(); window.addEventListener("resize", on);
    return () => window.removeEventListener("resize", on);
  }, []);
  return n;
}

export interface ViewerItem {
  key: string;
  name: string;
  /** "Domain card · Level 1", "Subclass · Foundation" */
  kind: string;
  art: CardArt;
  summary?: string;
  /** The rule's own cite chip (ours); the card sheet page is added from the art. */
  src: Src;
  action?: { label: string; run: () => void; disabled?: string };
}

/** One dialog for any card: the full picture, name, kind, our summary, both cites, and a Choose/Remove button. Esc and the close button close it; focus is trapped and goes back to where it was; arrows and swipes move between cards of the same group. */
export function CardViewer({ items, index, onIndex, onClose }: { items: ViewerItem[]; index: number; onIndex: (i: number) => void; onClose: () => void }) {
  const dlg = useRef<HTMLDivElement>(null), touch = useRef<number | null>(null);
  const it = items[index], many = items.length > 1;
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null, key = opener?.getAttribute("data-vkey");
    dlg.current?.querySelector<HTMLElement>("[data-first]")?.focus();
    return () => {
      // the opener may have been re-rendered (a card that moved rows): find it again by its key
      const back = opener && opener.isConnected ? opener : key ? document.querySelector<HTMLElement>(`[data-vkey="${CSS.escape(key)}"]`) : null;
      back?.focus();
    };
  }, []);
  const step = (d: number) => onIndex((index + d + items.length) % items.length);
  const onKey = (e: KeyboardEvent) => {
    if (e.key === "Escape") { e.stopPropagation(); onClose(); return; }
    if (many && (e.key === "ArrowLeft" || e.key === "ArrowRight") && (e.target as HTMLElement).tagName !== "INPUT") { e.preventDefault(); step(e.key === "ArrowLeft" ? -1 : 1); return; }
    if (e.key !== "Tab") return;
    const f = [...dlg.current!.querySelectorAll<HTMLElement>("button:not([disabled]), a[href]")];
    const a = document.activeElement;
    if (e.shiftKey && a === f[0]) { e.preventDefault(); f[f.length - 1].focus(); } else if (!e.shiftKey && a === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
  };
  if (!it) return null;
  const a = it.art;
  // portalled to the builder root: a card panel's clip-path would otherwise clip the fixed overlay
  return createPortal(
    <div className="v-scrim" role="presentation" onKeyDown={onKey} onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="v-dialog v-viewer hsg-cut" role="dialog" aria-modal="true" aria-labelledby="viewer-h" ref={dlg} data-testid="card-viewer"
        onTouchStart={(e) => { touch.current = e.touches[0].clientX; }}
        onTouchEnd={(e) => { const x0 = touch.current; touch.current = null; if (many && x0 !== null) { const dx = e.changedTouches[0].clientX - x0; if (Math.abs(dx) > 60) step(dx < 0 ? 1 : -1); } }}>
        <div className="v-dialog__head"><h2 id="viewer-h">{it.name}</h2><button className="v-x" type="button" aria-label="Close" data-first onClick={onClose}>×</button></div>
        <ArtImage file={a} alt={a.alt} className="v-cardimg" eager label={it.name} />
        <div className="v-viewer__meta"><span className="hsg-lbl">{it.kind}</span><Cite src={it.src} /><Cite src={a.cite} /></div>
        {it.summary ? <p className="v-sum">{it.summary}</p> : null}
        {it.action ? (
          <div className="v-dialog__foot" style={{ justifyContent: "space-between" }}>
            {it.action.disabled ? <span className="v-nope"><Sv id="i-block" /> {it.action.disabled}</span> : <span />}
            <button type="button" className="hsg-btn hsg-btn--hope" disabled={!!it.action.disabled} onClick={it.action.run}>{it.action.label}</button>
          </div>
        ) : null}
        {many ? (
          <div className="v-swipe">
            <button type="button" className="v-expand" aria-label="Previous card" onClick={() => step(-1)}>‹ Previous</button>
            <span aria-live="polite">{index + 1} of {items.length}</span>
            <button type="button" className="v-expand" aria-label="Next card" onClick={() => step(1)}>Next ›</button>
          </div>
        ) : null}
      </div>
    </div>,
    document.querySelector(".hsg-root") ?? document.body,
  );
}

/** Viewer state for one step: `open(key)` from a card's zoom button, `node` rendered once at the end of the step. */
export function useCardViewer(items: ViewerItem[]): { open: (key: string) => void; node: ReactNode } {
  const [idx, setIdx] = useState<number | null>(null);
  const open = (key: string) => { const i = items.findIndex((x) => x.key === key); if (i >= 0) setIdx(i); };
  const node = idx !== null && items[idx] ? <CardViewer items={items} index={idx} onIndex={setIdx} onClose={() => setIdx(null)} /> : null;
  return { open, node };
}

/** Two ways to open the viewer. The corner button on the picture is for a finger or a mouse and stays out of the Tab order and the reading order (its twin below the card is what keyboard and screen reader users get). */
export const ZoomBtn = ({ name, onOpen }: { name: string; onOpen: () => void }) => (
  <button type="button" className="v-zoom" tabIndex={-1} aria-hidden="true" onClick={(e) => { e.stopPropagation(); onOpen(); }} data-testid="zoom-corner" data-name={name}><Sv id="i-zoom" /></button>
);
/** The same action as a labelled button under the card, in reading order: data-vkey lets the viewer give focus back to it. */
export const FullSizeBtn = ({ vkey, name, onOpen }: { vkey: string; name: string; onOpen: () => void }) => (
  <button type="button" className="v-expand v-full" data-vkey={vkey} aria-label={`See ${name} full size`} onClick={(e) => { e.stopPropagation(); onOpen(); }}><Sv id="i-zoom" />Full size</button>
);

"use client";
import { useState } from "react";
import type { KeyboardEvent, ReactNode } from "react";
import type { CardArt } from "../../lib/builder/art";
import type { Src } from "../../lib/builder/types";
import { ArtImage, ArtMissing, ZoomBtn, useCardViewer, useTileCols, type ViewerItem } from "./art";
import { BookTag, Chevron, Cite, Flag, arrowFocus, tabFor } from "./ui";

export interface CardEntry {
  id: string;
  name: string;
  book?: string;
  art?: CardArt;
  /** Line under the name: type, recall, features. */
  facts?: ReactNode;
  src: Src;
  checked: boolean;
  /** Checkbox cards only: why it cannot be picked now. */
  blocked?: string;
  /** Ticked, but not finished yet: the picture is half-dim. */
  half?: boolean;
  onPick: () => void;
  /** Dropped in under the grid row of a chosen card (radio grids). */
  detail?: ReactNode;
  /** Shown under the card behind a "Details" button (checkbox grids). */
  inline?: ReactNode;
  /** Viewer kind line: "Ancestry card". */
  kind: string;
  summary?: string;
  sigil?: string;
}

const NONE_ART = { w: 360, h: 505 };

/** A grid of official card images: 2 columns on phones, 4 from 1080 px. Radio grids drop the chosen card's details under its row; checkbox grids show a blocked card dimmed. Every image opens the card viewer from its corner button. */
export function CardGrid({ label, role, entries, eagerRows = 1, pick = "Choose", unpick = "Remove" }: { label: string; role: "radio" | "checkbox"; entries: CardEntry[]; eagerRows?: number; pick?: string; unpick?: string }) {
  const cols = useTileCols() === 4 ? 4 : 2;
  const items: ViewerItem[] = entries.flatMap((e) => (e.art ? [{
    key: e.id, name: e.name, kind: e.kind, art: e.art, summary: e.summary, src: e.src,
    action: role === "radio" ? { label: e.checked ? "Chosen" : `${pick} ${e.name}`, disabled: e.checked ? "Already chosen" : undefined, run: e.onPick }
      : { label: e.checked ? unpick : pick, disabled: e.blocked, run: e.onPick },
  }] : []));
  const viewer = useCardViewer(items);
  const tab = tabFor(entries.map((e) => e.id), entries.find((e) => e.checked)?.id ?? null);
  const at = role === "radio" ? entries.findIndex((e) => e.checked && e.detail) : -1;
  const end = at >= 0 ? Math.min(entries.length, (Math.floor(at / cols) + 1) * cols) : -1;
  return (
    <>
      <ul className="v-cards" role={role === "radio" ? "radiogroup" : "group"} aria-label={label}>
        {entries.flatMap((e, i) => [
          <Card key={e.id} e={e} role={role} tab={role === "radio" ? tab(e.id) : true} eager={i < cols * eagerRows} onZoom={() => viewer.open(e.id)} />,
          ...(i === end - 1 ? [<li key={`d-${e.id}`} className="v-rowdetail hsg-cut" role="none" data-testid="card-detail">{entries[at].detail}</li>] : []),
        ])}
      </ul>
      {viewer.node}
    </>
  );
}

function Card({ e, role, tab, eager, onZoom }: { e: CardEntry; role: "radio" | "checkbox"; tab: boolean; eager: boolean; onZoom: () => void }) {
  const [open, setOpen] = useState(false);
  const off = !!e.blocked && !e.checked;
  const toggle = () => { if (!off) e.onPick(); };
  const key = (ev: KeyboardEvent<HTMLDivElement>) => {
    if (ev.target !== ev.currentTarget) return;
    if (ev.key === " " || ev.key === "Enter") { ev.preventDefault(); toggle(); } else if (role === "radio") arrowFocus(ev);
  };
  return (
    <li className={`v-card opt${e.checked ? " hsg-is-chosen" : ""}${off ? " v-card--blocked" : ""}${e.half ? " v-card--half" : ""}`} role="none" data-opt={e.id} data-checked={e.checked}
      onClick={(ev) => { if (!(ev.target as HTMLElement).closest("a,button,input,select,textarea")) toggle(); }}>
      {e.checked ? <Flag /> : null}
      <div className="v-card__img">
        {e.art ? <ArtImage className="v-cardimg" file={e.art.thumb} alt={e.art.alt} eager={eager} sigil={e.sigil} label={e.name} /> : <ArtMissing w={NONE_ART.w} h={NONE_ART.h} alt="" className="v-cardimg v-none" sigil={e.sigil} label={e.name} />}
        {e.art ? <ZoomBtn vkey={`c-${e.id}`} name={e.name} onOpen={onZoom} /> : null}
      </div>
      <div className="v-pickrow opt-head">
        <div className="v-pickrow__pick" role={role} aria-checked={e.checked} aria-disabled={off ? true : undefined} tabIndex={tab ? 0 : -1} aria-labelledby={`o-${e.id}`} aria-describedby={off ? `e-${e.id}` : undefined} onKeyDown={key}>
          <span className={`${role === "radio" ? "hsg-radio" : "v-check"}${e.checked ? " hsg-on" : ""}`} aria-hidden="true" />
          <div style={{ minWidth: 0 }}>
            <h3 className="v-name opt-name" id={`o-${e.id}`}>{e.name}{e.book === "hope-and-fear" ? <> <BookTag book={e.book} /></> : null}</h3>
            {e.facts ? <span className="v-meta">{e.facts}</span> : null}
          </div>
        </div>
        <Cite src={e.src} />
      </div>
      {off ? <span className="v-nope" id={`e-${e.id}`}>{e.blocked}</span> : null}
      {e.inline ? (
        <div className="v-card__btns">
          {e.inline ? <button type="button" className="v-expand" aria-expanded={open} aria-controls={`body-${e.id}`} onClick={() => setOpen(!open)}>{open ? "Hide details" : "Details"}<Chevron up={open} /></button> : null}
        </div>
      ) : null}
      {e.inline && open ? <div className="v-inline" id={`body-${e.id}`}>{e.inline}</div> : null}
    </li>
  );
}

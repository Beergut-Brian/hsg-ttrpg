import artJson from "../../data/daggerheart/art.json";
import { citeOf } from "./cite";
import type { BookId, Cite } from "./types";

/** Where the official art is hosted (Cloudflare R2, next to the PDFs). One constant; the files are not in the repo. */
export const ART_BASE: string = (process.env.NEXT_PUBLIC_ART_BASE || "https://pdfs.highsodiumgaming.com/art/v1").replace(/\/+$/, "");

export interface ArtFile { file: string; w: number; h: number; bytes: number }
export interface CardArt extends ArtFile {
  kind: "card";
  /** The id printed on the card, e.g. "DH Core 082/270". */
  card: string;
  thumb: ArtFile;
  mini: ArtFile;
  /** Informative alt text for the card image. */
  alt: string;
  /** The card sheet page in the book. */
  cite: { book: BookId; pdf: number };
}
export interface ClassArt {
  kind: "class-art";
  hero: ArtFile;
  tile: ArtFile;
  /** Decorative: the class name is always visible next to it. */
  alt: "";
  cite: { book: BookId; pdf: number };
}
export type ArtItem = CardArt | ClassArt;
export type SubclassTier = "foundation" | "specialization" | "mastery";
export type CardKind = "domain-card" | "ancestry" | "community" | "transformation";

export const ART = artJson.items as unknown as Record<string, ArtItem>;
export const ART_VERSION: string = artJson.version;

export const artUrl = (f: ArtFile | string): string => `${ART_BASE}/${typeof f === "string" ? f : f.file}`;
export const cardArt = (kind: CardKind, id: string | null | undefined): CardArt | undefined => (id ? (ART[`${kind}:${id}`] as CardArt | undefined) : undefined);
export const subclassCardArt = (id: string | null | undefined, tier: SubclassTier): CardArt | undefined => (id ? (ART[`subclass:${id}:${tier}`] as CardArt | undefined) : undefined);
export const classArt = (id: string | null | undefined): ClassArt | undefined => (id ? (ART[`class:${id}`] as ClassArt | undefined) : undefined);
/** "Card: Core p.367" chip for the card sheet page (printed page = pdf - 1). */
export function cardSheetCite(a: CardArt | ClassArt): Cite {
  const c = citeOf({ book: a.cite.book, pdf: a.cite.pdf });
  return { ...c, label: a.kind === "card" ? `Card: ${c.label}` : c.label };
}

/** `srcset` text for files of the same picture at different widths (thumb and full). */
export const artSrcSet = (files: ArtFile[]): string => files.map((f) => `${artUrl(f)} ${f.w}w`).join(", ");
/** Index (exclusive) where a row of a `cols`-column grid ends for the item at `i`: the class panel opens right there. */
export const rowEnd = (i: number, cols: number, length: number): number => Math.min(length, (Math.floor(i / cols) + 1) * cols);
/** Tile columns by viewport width, as builder-v15-art.css: 2 on phones, 3 from 720 px, 4 from 1080 px. */
export const tileCols = (width: number): 2 | 3 | 4 => (width >= 1080 ? 4 : width >= 720 ? 3 : 2);

/** Player portraits. The picture lives in this browser's IndexedDB, keyed by character id, never in localStorage (its ~5 MB quota is shared by every character). Export carries it as a data URL. */
import { PORTRAIT_DATA_PREFIX, PORTRAIT_MAX_INPUT_BYTES, PORTRAIT_QUALITY, PORTRAIT_SIZE } from "./rules";

export interface PortraitStore { get(id: string): Promise<Blob | null>; put(id: string, b: Blob): Promise<boolean>; del(id: string): Promise<void> }

const DB = "dhb-portraits", OS = "portraits";
const open = () => new Promise<IDBDatabase>((res, rej) => {
  const q = indexedDB.open(DB, 1);
  q.onupgradeneeded = () => q.result.createObjectStore(OS);
  q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error);
});
const run = async <T,>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> => {
  const db = await open();
  try { return await new Promise<T>((res, rej) => { const r = f(db.transaction(OS, mode).objectStore(OS)); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); } finally { db.close(); }
};

/** The browser's store. Every call fails soft: a blocked or missing IndexedDB means no portrait, never a broken page. */
export const idbStore: PortraitStore = {
  async get(id) { try { return ((await run("readonly", (s) => s.get(id))) as Blob | undefined) ?? null; } catch { return null; } },
  async put(id, b) { try { await run("readwrite", (s) => s.put(b, id)); return true; } catch { return false; } },
  async del(id) { try { await run("readwrite", (s) => s.delete(id)); } catch { /* nothing to remove */ } },
};

export async function blobToDataUrl(b: Blob): Promise<string> {
  const u = new Uint8Array(await b.arrayBuffer()); let s = "";
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000));
  return `${PORTRAIT_DATA_PREFIX}${btoa(s)}`;
}
export function dataUrlToBlob(url: string): Blob | null {
  if (!url.startsWith(PORTRAIT_DATA_PREFIX)) return null;
  try { const s = atob(url.slice(PORTRAIT_DATA_PREFIX.length)); return new Blob([Uint8Array.from(s, (ch) => ch.charCodeAt(0))], { type: "image/webp" }); } catch { return null; }
}

/** The crop window over an image: `zoom` 1 shows the whole short side; `cx`,`cy` (0 to 1) are the window centre as a share of the image. */
export interface Crop { zoom: number; cx: number; cy: number }
export const MAX_ZOOM = 4;

/** The source square (in image pixels) a crop selects. Always inside the image. */
export function cropRect(w: number, h: number, crop: Crop): { sx: number; sy: number; side: number } {
  const zoom = Math.min(MAX_ZOOM, Math.max(1, crop.zoom));
  const side = Math.min(w, h) / zoom;
  const sx = Math.min(w - side, Math.max(0, crop.cx * w - side / 2));
  const sy = Math.min(h - side, Math.max(0, crop.cy * h - side / 2));
  return { sx, sy, side };
}

/** Why a chosen file cannot be used, or null when it can be tried. */
export function fileProblem(f: { size: number; type: string }): string | null {
  if (f.size > PORTRAIT_MAX_INPUT_BYTES) return "That photo is over 15 MB. Pick a smaller one.";
  if (f.type && !f.type.startsWith("image/")) return "That file is not a picture.";
  return null;
}
export const UNREADABLE = "This photo type can’t be read here, try a screenshot or JPG.";

/** Decode with the browser. Rejects when this browser cannot read the type (HEIC outside Safari, say). */
export async function decodeImage(f: Blob): Promise<ImageBitmap> {
  try { return await createImageBitmap(f, { imageOrientation: "from-image" }); } catch { throw new Error(UNREADABLE); }
}

/** Crop to the 1024 square and encode WebP (quality 0.82). */
export async function cropToWebp(img: ImageBitmap, crop: Crop): Promise<Blob> {
  const { sx, sy, side } = cropRect(img.width, img.height, crop);
  const cv = document.createElement("canvas"); cv.width = cv.height = PORTRAIT_SIZE;
  const g = cv.getContext("2d"); if (!g) throw new Error(UNREADABLE);
  g.imageSmoothingQuality = "high"; g.drawImage(img, sx, sy, side, side, 0, 0, PORTRAIT_SIZE, PORTRAIT_SIZE);
  const blob = await new Promise<Blob | null>((res) => cv.toBlob(res, "image/webp", PORTRAIT_QUALITY));
  if (!blob || blob.type !== "image/webp") throw new Error(UNREADABLE);
  return blob;
}

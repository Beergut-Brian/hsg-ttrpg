import type { Page } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

/** Serves the official art from the local cut (../art-out/v1) so screenshots show the pictures without R2. */
const DIR = path.resolve(__dirname, "../../../art-out/v1");
export async function routeArt(page: Page, opts: { missing?: (file: string) => boolean } = {}): Promise<{ bytes: Map<string, number> }> {
  const bytes = new Map<string, number>();
  await page.route("**/art/v1/**", async (route) => {
    const file = decodeURIComponent(new URL(route.request().url()).pathname.split("/art/v1/")[1] ?? "");
    const f = path.join(DIR, path.basename(file));
    if (opts.missing?.(file) || !fs.existsSync(f)) return route.fulfill({ status: 404, body: "" });
    const body = fs.readFileSync(f);
    bytes.set(file, body.length);
    return route.fulfill({ status: 200, contentType: "image/webp", headers: { "cache-control": "no-store" }, body });
  });
  return { bytes };
}

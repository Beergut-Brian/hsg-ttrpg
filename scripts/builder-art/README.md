# builder-art (run A1)

Cuts the official card faces and class art out of the book PDFs, encodes them as WebP and writes the manifest. The PDFs are only read; the images are never written into the repo (they are hosted on Cloudflare R2, see `app/lib/builder/art.ts`).

```
P=/srv/ai-hub/jobs/daggerheart-site-2026-10-23/pdfs
N=/srv/ai-hub/jobs/daggerheart-builder-v15-plan-2026-12-06/notes
node scripts/builder-art/extract.mjs --core $P/Daggerheart_Core_Book_-_Full_Art_Cards_-_9-09-25.pdf --hf $P/Daggerheart-Hope-and-Fear.pdf \
  --ocr $P/ocr/hope-and-fear.ocr.json --catalog $N/art-catalog-core-270.json --out ../art-out [--only core|hf|class]
node scripts/builder-art/manifest.mjs ../art-out [--apply-refs]
node scripts/builder-art/contact.mjs ../art-out <evidence-dir>/art-contact
```

- `extract.mjs`: one Chromium + pdf.js session per PDF; core card pages 368-397 at scale 4, H&F pages 198-204 at native scale; cells cut by grid, each cell identified by its footer id (core: text layer positions, H&F: OCR boxes), core ids also checked against the catalog. Writes `v1/` (the 153 level-1 cards as full/thumb/mini, 13 class art as hero/tile), `later/` (180 level 2-10 domain cards, full/thumb) and `cards.json`.
- `class-art-boxes.json`: hand-set crop box per class opener (page points) and tile focal point. Core pages are rendered without text so the figure is clean. Most openers paint the figure over the white page; `paper` replaces the paper that touches the box edge with the painting's own ground (flood fill, colour-to-alpha at the figure edge, page bullets and the sidebar seam painted out), so each piece is artwork only.
- `pages.mjs`: renders each opener page with a 50/100-point grid and the current box, for setting boxes by eye (`node scripts/builder-art/pages.mjs --core <pdf> --hf <pdf> --out <dir> [ids]`).
- `manifest.mjs`: matches cards to data ids twice (A: printed name, B: the book's order) and refuses to continue unless both agree; writes `app/data/daggerheart/art.json`, `subclass-map.json`, `refs-compare.md`; `--apply-refs` adds the missing `alsoSrc.card` refs and sets dataVersion 1.3.0.
- `contact.mjs`: one PNG per kind with every card next to its data name, key, card id and source page.
- `class-art-v2.mjs` (F3): class art from the full painting on a subclass Foundation card, 3:2 tile (`class-<id>-tile-v2.webp`) and hero (`class-<id>-v2.webp`), choice of card per class in `class-art-v2.json`. Core: the painting is its own image in the cards PDF (read with pdf.js, no render, no ribbon); a grey "WORK IN PROGRESS" image sits under some of them and is skipped by colour. Hope & Fear: the card is flat in the page image, so the painting is cut right of the ribbon and above the title band. No upscaling: each file is at most the source's pixel size. `--cache <dir>` keeps the pictures read from the core PDF (pdf.js sometimes never answers for a card; the script retries on a fresh page). Writes into `<out>/v1/`, `<out>/cards.json` and `app/data/daggerheart/art.json`.

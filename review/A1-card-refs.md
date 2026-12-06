# A1: card refs and art matches (two-pass compare)

Run A1 (2026-12-06). dataVersion 1.2.0 -> 1.3.0.

## What was added

| Data | Added | Count |
|---|---|---|
| subclasses (core) | `alsoSrc` = Foundation card page + "Name (DH Core a/270, b/270, c/270)" | 18 |
| subclasses (H&F) | the existing name-only `alsoSrc.card` now carries "(DH HF a/063, b/063, c/063)" | 8 |
| communities (H&F) | `alsoSrc` for Duneborne, Freeborne, Frostborne (pdf 203); Hearthborne, Reborne, Warborne got their id | 6 |
| transformations | `alsoSrc` (pdf 204) with the card id | 6 |
| ancestries (H&F) | name-only refs now carry "(DH HF nnn/063)" | 6 |
| Dread level 1 cards | name-only refs now carry "(DH HF nnn/063)" | 3 |

Core domain cards, ancestries and communities already carried their ids (27 + 18 + 9, no change).

## The two passes

- **Pass A (printed name):** the name read from the card itself (core: text layer title per cell, from the catalog; H&F: the OCR title lines inside the cell) is matched to the data name. Subclass tier comes from the sheet (core pp.389-390 Foundation, 391-392 Specialization, 393-394 Mastery) or the column (H&F).
- **Pass B (the book's order):** core domain/ancestry/community use the card id data already carries; core subclasses use the book numbering (3 cards per subclass in class order, F/S/M = 3k+1..3); H&F ids use the printed ranges and grid positions (001-024 subclasses in the order Executioners, Poisoners, Juggernaut, Martial Artist, Endless, Wrathful, Hedge, Moon; 025-030 ancestries; 031-036 communities; 037-042 transformations; 043-045 Dread level 1).
- Every cell's id was also read from the page itself (core footer text position, H&F OCR box) and, for core, checked against the 270-card catalog by page/row/column; `extract.mjs` stops on any mismatch.

**Result: 153 cards, both passes agree on all 153, 0 differences** (table: `refs-compare.md` in the art-out folder, copied to evidence). Position decides over sequence: H&F p.203 row 2 holds Skykin 029, Tidekin 030, Gnome 028 (not row-major), core Faun 063 sits before Firbolg 061 on p.396, Simiah 055 is last on p.397.

Then checked by eye on the contact sheets (evidence/art-contact): each face shows the name and the Foundation/Specialization/Mastery label it is filed under.

## Notes for the reviewer

- **Class art choices.** Core Druid, Guardian and Wizard openers (pdf 31, 37, 51) and the H&F Warlock opener (pdf 15) carry no figure of their own, only a backdrop. Their class art is the figure on the next page: Druid pdf 32, Guardian pdf 38, Wizard pdf 52, Warlock pdf 16 (`why` in `class-art-boxes.json`). Some class art includes a strip of white page where the figure overlaps the page seam (Bard, Sorcerer, Wizard, Ranger).
- Core class art is rendered without the printed text, so the figures are clean; H&F class art is cut from the flattened page and a few have a thin remnant of page text at an edge if the box was tight (checked, none visible at the sizes shown).
- Existing tests changed: `builder-data.test.ts` (the worked subclass sample ignores the new `alsoSrc`), `builder-data-hf.test.ts` (all six H&F communities and the six transformations now carry `alsoSrc`).

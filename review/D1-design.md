# Builder v1.5 mockups (run D1): summary for the design checkpoint

(Copy of design-v15/SUMMARY.md in the job folder; the mockups, CSS and generator live there, outside the repo, with the art they load.)

Open `index.html` (any browser, no server needed). There are 17 screens. Each is shown at phone 390 and desktop 1440 in `../handoff/evidence/design-v15/` (`*-phone.png`, `*-desktop.png`, the first screen in `*-first.png`, all of them in `contact-sheet.png`).

How they are made:
- The page shell is captured from today's build: nav, sprite, crumb, gems, "Sheet so far" and the whole sheet, with both CSS files (`css/`, `tools/capture*.mjs`). Only the new pieces are new CSS (`css/v15.css`), built from the hsg tokens.
- Every option name, number, summary and cite is read from `site/app/data/daggerheart` by `tools/build.mjs`.
- Card images load from R2 (`art.json`). Class art loads from `art/`, the re-cut files, until RobBot re-uploads them.
- The Look words are the Sorcerer guide's (Core p.23 = guide p.17), read off the page. U1 builds `appearance.json` two-pass.
- The player portrait is a stand-in: a crop of the Bard class art.
- Rebuild with `node tools/build.mjs && node tools/shoot.mjs ../handoff/evidence/design-v15`.

## What changes, step by step

| Step | Screen(s) | What changed |
|---|---|---|
| 0 Start | `11a-start`, `11b-start-import` | Each saved row shows the portrait, or the class art if there is none. Signed in, the list has two groups: "My characters" and "This browser only" (with "Add to my account"). The first sign-in dialog lists the local characters, all ticked: "Add 3 to my account" or "Not now". Nothing is deleted. |
| 1 You (new) | `01a-you`, `01b-you-crop` | Portrait frame (cut corners, 280 px on desktop, 180 px on phone) with Upload / Take photo, then Change / Remove. Name and Pronouns. A quiet "Sign in" line. The crop sheet is full screen on phone and a dialog on desktop: drag, zoom slider with − / +, "Saved as a 1024 × 1024 square". Next is never blocked. |
| 2 Class & subclass | `02a`, `02b`, `02c` | The class picker is art tiles: 2 columns on phone, 4 on desktop, with the name plate over the art. The chosen tile gets a gold edge and the Chosen flag. The class panel opens right under the row holding the chosen tile: the hero art on top on phone, on the left 40% on desktop. Below it, the subclasses are two big Foundation cards side by side on every width (Kaden: "Big and 2 col"); tapping a card's corner opens it full size. Then the chosen subclass's three cards: Foundation now, and Specialization and Mastery dimmed as "later levels". Martial Artist gets a "Subclass choices" block: four stance cards, two columns, "Picked 2 of 2", and a trait select on Favored. |
| 3 Heritage | `03a-heritage`, `03b-heritage-mixed` | Ancestry, community and transformation are official card grids (2 columns on phone, 4 on desktop). The chosen card's features drop in under its row. Mixed ancestry shows the two source cards side by side; the one still waiting for its feature is half dim. |
| 4 Traits, 5 Numbers | (not drawn) | No change, apart from the crumb (N of 10) and the dock header. |
| 6 Equipment | `06-equipment` | A "Use suggested weapons and armor" block with the guide cite and what it will set. When it would replace something, a one-line confirm says so ("Replace your armor? You chose Leather Armor…") with Replace / Keep mine. The standard take shows as fixed "Always in your pack" chips. The weapon and armor cards are as today. |
| 7 Look & background | `07-look` | Five Look lines, each a short input with suggestion chips (tap to add, tap again to remove), plus a "Show suggestions" switch. "Anything else about how they look" and the background questions follow. On desktop the lines sit in two columns. |
| 9 Domain cards | `09a`, `09b`, `09c` | Official card images with a checkbox, name, type, Recall and cite, and a "Picked N of 2" counter. Once two are picked, the other cards dim with "Remove one first". The card viewer shows the full card, our summary, the cite and Choose/Remove; it is full width on phone with a swipe hint. `09c` shows a Witch with Dread, to show the proposed Dread colour. |
| Sign in | `10a-signin`, `10b-signin-code` | One form for sign-in and sign-up (DHB26 c: anyone can sign up, no table code): email, a light bot check, then "Email me a code". The next screen has a 6-box code entry, "send a new code" with a timer, and "Use a different email". It also says the builder works without an account. |
| Sheet | `12-sheet-title` | The portrait replaces the medal in the title block (gold ring, 120 px). The Look sentence sits under Pronouns / Heritage / Subclass. On page 2, card images sit above the text cards (on screen only; print keeps the text cards). |
| Everywhere | all steps | The crumb is "N of 10", with "Sign in" (signed out) or an account initial on the right. There are 10 gems (the gem row is now 10 columns). "Sheet so far" on desktop gets a portrait and name header and, from step 9, the picked card thumbnails. The phone mini-bar stays numbers only. |

## Decisions the mockups made that the plan didn't

1. **Class art is artwork only.** Most class openers paint the figure over the white page, so no rectangle can avoid the paper without cutting the figure (Ranger, Rogue, Sorcerer). `scripts/builder-art` now swaps the paper touching the box edge for the painting's own ground (the sidebar colour, or `--hsg-night` for figures on a white ground). It also removes the paper colour at the figure's edge and paints out the sidebar seam and the page's bullet squares. Seraph, Warrior and Guardian boxes were tightened.
   - Known limit: on Sorcerer, Ranger and Rogue the page's dark sidebar ran over part of the figure. A faint tone step through the figure stays visible where the sidebar ended. It is part of the printed page and can't be removed without repainting.
2. **Portrait size: 1024 × 1024** (DHB29 b), not the 512 in FLOW.md. U1 should use 1024 (WebP, about 150-300 KB).
3. **Sign-in has no "Join" page and no table code** (DHB26 c). The bot check is drawn as Cloudflare Turnstile in managed mode (usually no click). It is free, sits beside the R2 account, and Supabase Auth accepts its token. S1 should confirm.
4. **Domain cards on desktop are stacked, not side by side.** Two domains side by side in the ~820 px main column made the cards about 120 px wide, too small to read. Stacked, with four columns, they are about 190 px.
5. **Subclass card selection.** The whole card area selects. A zoom button on the image corner opens the viewer, so tapping a card never opens a dialog by surprise. FLOW said "tapping the image opens the viewer".
6. **Class features in the panel** show the first feature, then "N more class features and class items", so the subclass cards come up sooner on phones.
7. **The suggested-gear confirm** is inline inside the same block (Replace / Keep mine), not a dialog. "Undo for 10 seconds" stays as planned after Replace.
8. **Mixed ancestry** picks its two ancestries with checkboxes on the same card grid, then the two feature selects (DHB14 reading kept).
9. **"No transformation"** is the first card in the transformation grid, and is chosen by default.
10. **Start list**: rows without a portrait show the class art in the round thumbnail.
11. **Proposed `--hsg-dom-dread: #a7a2d6`** (cold slate violet, from the Dread card banner #655e8b, 7.0:1 on `--hsg-surface`), with `--hsg-dom-dread-deep: #655e8b` for the parchment card fill. Today `builder.css` sets `#e08ad0`, which reads as Grace pink.

## Not drawn

- Traits, Numbers, Experiences, Connections and Review are unchanged apart from the crumb and the dock header.
- `/builder/account` is not drawn.
- The equipment "Undo" state, the H&F "no suggested gear" line, and the H&F Look lines (plain inputs plus the shared Eyes/Body/Skin words) are described in FLOW.md and not drawn separately.

# U1: appearance.json (Look words), two-pass

Source: class guide PDF (sources/class-guides-aug2026.pdf), the CHARACTER DESCRIPTION box on pages 2, 6, 8, 11, 13, 15, 17, 19, 21 (Bard, Druid, Guardian, Ranger, Rogue, Seraph, Sorcerer, Warrior, Wizard).
- Pass A: scripts/builder-data/extract-a-appearance.mjs (text layer) -> work/a-appearance/appearance.json.
- Pass B: a separate agent that read only the page images (work/images-guide) and did not see pass A -> work/b-appearance/appearance.json.
- Compare/build: scripts/builder-data/build-appearance.mjs. 9 classes x 5 lines = 45 lists compared; 1 difference (Sorcerer "a wolf in sheep’s clothing": straight vs typographic apostrophe; the guide prints the typographic one), resolved in resolutions-appearance.json. Diff log: work/diff-appearance.md.
- Eyes (9), Body (11), Skin (8) are identical on all nine pages (asserted by the build and by tests). Clothes 7 (Sorcerer 6), Attitude 5 per class. Seraph's Clothes are printed in a non-alphabetical order; kept as printed, checked on the page image.
- H&F classes (Assassin, Brawler, Warlock, Witch): the guides print nothing, so Clothes and Attitude have no suggestions; Eyes, Body and Skin use the shared lists, labelled "From the core class guides".
- dataVersion 1.3.0 -> 1.4.0.

---
title: Elemental arena interface
summary: Build an original arena menu, live HUD and ability controls
category: Games
tools: node
example: node studio.mjs plan arena-interface --brief "A jade mountain shrine at dawn with a compact duel HUD" --out Arena01
technical: interaction web-quality rapid-prototype delivery-quality minimal-deps
keywords: elemental mythology MOBA HUD menu icons cooldowns wind water earth fire playtest combat arena
---

Open arena/index.html directly in a modern browser. Copy the complete arena directory into a fresh project for a fork. The offline Fourfold demonstration takes a player from affinity selection through a local practice duel and a results screen. Its generated effects, symbols and valley illustration belong together. Keep the chosen element recognizable by silhouette at every size and carry the same accent from menu to avatar, abilities and cooldowns. Build fresh symbols and layouts for a new setting.

Reserve the middle of the field for reading threats. Keep the score and clock together above it, place the ability keys in a compact bottom strip, and use matching map and field markers. Bronze keylines separate layers of ink. Bright jade marks available actions. Readiness also needs text, shape or elapsed time. Match the size of the hit area to the user's input method. Use the field guide to explain controls before combat.

Start with the plan above. Edit the elemental data in arena/arena.js, palette and breakpoints in arena/arena.css, and the original landscape in arena/valley.svg. Check all four affinities, tab navigation, pause and resume, cooldown expiry, a win, a loss, retry and return to menu. Inspect the menu, duel and results at 320 by 568, 390 by 844, 1280 by 720 and a wide desktop size. Test touch, keyboard and reduced motion. Verify the whole directory works offline. Preview the state of a real match before wiring live data or adding networking.

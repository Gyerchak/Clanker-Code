---
title: Review an offline web deliverable
summary: Inspect local links, assets, anchors, and basic markup
category: Web
tools: node python3
optional:
example: node studio.mjs utility web-review html site/index.html site
technical: web-quality interaction rapid-prototype delivery-quality minimal-deps
keywords: HTML static offline accessibility links anchors CSS keyboard responsive
---
1. Point `utility web-review html PAGE.html SITE_ROOT` at each important page in an exported site folder. The JSON report checks local `href`, `src` and video `poster` targets along with same-page anchors, duplicate IDs, title, document language and image alt attributes. It reports issues with exit status 1.
2. Fix paths in the source and check the exported folder again. A root-relative URL is resolved against the provided site directory. For a folder that must open directly from disk, prefer relative links and test using the intended opening method. External URLs are counted without fetching. Cross-page fragments, CSS URLs, `srcset`, and runtime DOM changes need separate review. A document base URL is flagged for manual review.
3. With authorization to open the result, inspect at 320 pixels and a wide viewport. Tab through the primary flow, test empty and failure states, and check light and dark themes where offered. Compare the exported folder in the environment where the recipient will use it.

For a portfolio or asset gallery, move the whole export to a fresh folder and use the smallest device size to check that each piece can still be opened.

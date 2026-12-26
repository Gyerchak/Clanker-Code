---
title: Polish a user interface
summary: Test one real flow, refine hierarchy and check access
category: Web
tools: node
optional:
example: node studio.mjs anti-slop check --only design,motion ../web/style.css
technical: web-quality interaction delivery-quality
keywords: interface-polish design UI CSS keyboard accessibility responsive motion hierarchy
---
1. Pick a task and identify how a user knows it succeeded. Read the local DESIGN.md if present, then inspect nearby components, spacing, colors and typography. Preserve the product's existing vocabulary and interaction conventions.
2. Run the example on the relevant stylesheet or markup. Check findings against the rendered screen when authorized. Identify where competing decoration, unclear labels or weak focus make the next action hard to find.
3. For a review, give a reproducible example. When edits are requested, use existing components to address the observed obstacle. Keep links, keyboard order and user data intact.
4. Repeat the flow with keyboard and pointer at narrow and wide sizes. Check visible focus, contrast, long labels, empty content, error recovery and reduced motion. Report tested states and any checks still needing a browser.

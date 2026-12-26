---
title: Review a draft for generic writing
summary: Find filler, check claims and preview small prose edits
category: Writing
tools: node
optional:
example: node studio.mjs anti-slop check --only prose,evidence,structure README.md
technical: agent-practices delivery-quality
keywords: anti-slop writing clarity voice English Polish citations style editing preview
---
1. Identify the reader, the decision they face and the voice to preserve. Choose the authorized draft. Start with balanced checks. Use `--level light` for direct patterns or `--level strict` for more questions.
2. Read each flagged sentence in context. Trace numbers to a source and compare like units. Keep useful repetition, deliberate phrasing, quotations, uncertainty and terms of art.
3. Run `node studio.mjs anti-slop preview --only prose README.md` on the chosen file. Review the diff for changes to meaning and tone. For a review request, return suggested edits. Apply only changes within the requested scope.
4. Reread the revised passage and repeat the check. Exit 1 means findings and 2 means an input problem or incomplete scan. A clean scan leaves factual accuracy and authorship unresolved.

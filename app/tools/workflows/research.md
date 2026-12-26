---
title: Research from a local source packet
summary: Find exact evidence in selected source files
category: Research
tools: node rg
optional: pdftotext
example: node studio.mjs utility research find "exact term" source-a.txt source-b.md
technical: agent-practices docs-first reproducible-work
keywords: research evidence snippets provenance local sources citations literal search
---
1. Write the question and the decision it supports. Gather a few relevant source files, recording title, author or owner, edition or date, and where each came from. Extract PDFs with the document workflow when needed.
2. Pass the quoted search term and selected files to `utility research find`. Try identifiers, exact terms, then spelling and terminology variants. The command reports file names and line numbers. It searches up to 20 explicit files and emits up to 40 matches per file. Exit status 1 means no literal matches.
3. Read the neighboring paragraphs in the originals. Record the finding, its source location, and the conclusion it can support. Keep contrary evidence and uncertainties visible. Verify any time-sensitive claim directly against an authorized current source when the task calls for it.

Use Web Research for live sources and verify any claim that a local note cannot establish. For a documentary or creative worldbuilding brief, attach source locations to production notes so a collaborator can trace a prop, quotation, or visual reference.

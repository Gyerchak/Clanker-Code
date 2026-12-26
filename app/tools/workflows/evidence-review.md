---
title: Verify claims against direct evidence
summary: Trace a conclusion to a source, test or observed result
category: Research
tools: node rg
optional:
example: node studio.mjs utility research find "Studio workflows" README.md
technical: agent-practices docs-first reproducible-work delivery-quality
keywords: evidence-review verification reverify claims source reproducible failures compact-log
---
1. Pick a consequential claim and describe an observation that would contradict it. Identify the relevant artifact, version and conditions. Use only permitted sources and checks.
2. For a written claim, search the original source for an exact phrase and read the surrounding passage. For behavior, run a representative input through the actual entry point. Try an edge case that could distinguish another explanation.
3. For noisy output, preserve the command, exit status and original log. Use `node studio.mjs compact-log build.log` to navigate a local copy. Confirm the first relevant failure and final outcome in the full log. Omit secrets from shared excerpts.
4. Cite the section, file and line, or command and observed result. Distinguish what the evidence supports, contradicts or leaves open. Narrow the conclusion when a check is unavailable.

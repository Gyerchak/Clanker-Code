---
title: Follow my request
summary: Keep the requested subject and avoid unintended edits
category: Quality
tools:
example: node studio.mjs show follow-brief
keywords: intent request questions consent reference substitution fidelity subject
portable: true
---
Ask for an explanation and get an answer without an edit, rerun or replacement. Request a change and keep the work within the scope you set. Permissions still apply. A material substitution requires your existing authorization or consent. If work is blocked, the assistant tells you what is blocked and why.

This option is off by default. Left-click **Follow my request** below **REA-Media** to toggle it for the active scope. Use `/brief` to choose a level.

- **Explicit details** (`essential`) keeps each detail, exclusion and reference constraint you specify.
- **Key details** (`balanced`) preserves the requested subject and defining details. This is the default level when enabled.
- **Match reference** (`strict`) also checks each supplied reference for defining details within its assigned role.
- **Ask first** (`ask`) keeps Match reference checks and asks only about relevant unresolved ambiguities that could materially change the result before choosing.

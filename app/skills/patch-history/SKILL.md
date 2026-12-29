---
name: patch-history
description: Use earlier bug fixes to investigate possible regressions across affected components and versions.
---

# Patch history

When investigating bugs, check relevant changelogs, patch notes, issues and commits for each affected item. List the symptom, trigger, version, previous fix and source. Count mirrored notes once. Keep independent reports and verify which fixes shipped in the affected version.

Prioritize high-impact repeats. Check the current implementation, shared code and related variants before assuming the same cause. When asked to fix a confirmed problem, address the cause and add a regression check. Compare the failing case before and after the change and check an unaffected case where allowed. State what remains unverified.

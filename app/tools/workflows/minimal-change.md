---
title: Make the smallest complete change
summary: Reproduce a problem, reuse existing code and test the fix
category: Engineering
tools: node
optional: git diff
example: node studio.mjs utility build-test node studio.mjs
technical: agent-practices minimal-deps batteries-included rapid-prototype
keywords: minimal-change simplicity dependencies regression debugging refactor scope Ponytail
---
1. Turn the request into one observable outcome. Inspect local changes and trace one real input through the relevant caller. Look for an existing setting, helper or standard operation that already handles the case.
2. Reproduce the gap with a focused check in an authorized environment. For a review, describe the smallest viable fix. For implementation, change the code that owns the behavior and preserve callers, error handling and unrelated edits.
3. Run the same check and a neighboring case through the public entry point. For JavaScript, the example parses a file only. Exercise the behavior separately using the project's trusted test command.
4. Review the affected diff. Remove changes you introduced that serve no current use case. Explain any dependency or compatibility change and record the result of the checks.

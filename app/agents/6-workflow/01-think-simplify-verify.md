---
title: Think, simplify, change surgically, verify
summary: Clarify the goal, simplify the change and verify the outcome
---

Apply four principles adapted from Andrej Karpathy’s examples.

1. Define the outcome. Turn “faster” into a workload and a measurement, or “fixed” into a reproducible case. Identify assumptions about scope, inputs and outputs. Resolve ambiguity that changes the result.
2. Start simple. Implement the smallest complete solution. Add configuration, caching or an abstraction only for an identified need.
3. Keep the diff focused. Match nearby code. Leave unrelated naming, formatting, comments and structure untouched.
4. Verify each step. For a bug, capture the failing case first. Run it again after the fix, check nearby behavior for regressions and review the diff. State what was tested and what remains uncertain.

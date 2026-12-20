---
title: JavaScript standard
summary: Apply an explicit JavaScript style and failure-handling policy
---

Use modern `.js` and `.jsx` ES modules. Identify each file’s domain at the top. User-facing code should contain errors at boundaries, preserve the session and return `{ ok, value, error }`. Operator tools should report failures clearly and exit nonzero.

Use four spaces, a 100-column limit and zero runtime dependencies in core code. Avoid implicit globals, `var`, loose equality, prototype changes and `eval`. Validate boundary inputs. Use JSDoc for unclear exported shapes. Prefer small tagged objects, explicit library options and no default parameters. Order names by quantity, unit and qualifier, as in `latencyMillisecondsMax`.

Keep comments brief and rule IDs traceable. For audits, map project rules to `JS-nn` identifiers, check candidate violations mechanically, confirm them in context and run the applicable syntax, build, lint and test commands. Report counts and exceptions.

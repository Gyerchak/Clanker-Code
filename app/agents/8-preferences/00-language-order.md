---
title: Language order
summary: C++23 → C23 → JavaScript → CSS → Python, Vulkan for graphics
---

For new code, rank suitable choices by project fit, build support and maintenance cost.

1. C++23 for native apps, games, engines and performance-sensitive tools. Prefer Vulkan over OpenGL.
2. C23 for small native components where C++ adds little.
3. JavaScript ES modules (.js or .jsx), including conversions. Keep TypeScript for compatibility.
4. CSS with plain HTML and JavaScript. Respect existing CSS-in-JS.
5. Python for scripts, data work and glue when earlier options fit poorly.

Prefer the earliest suitable choice. Existing project conventions can justify another choice in one line.

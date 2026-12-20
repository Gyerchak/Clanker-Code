---
title: Review changes and plan program checks
summary: Check JavaScript syntax, file diffs, and CTest declarations
category: Engineering
tools: node diff
optional: cmake ctest npm
example: node studio.mjs utility build-test node example.mjs
technical: agent-practices batteries-included rapid-prototype language-order delivery-quality
keywords: build test JavaScript syntax CMake CTest diff C23 C++23 validation
---
1. Pick a representative supported input, a likely failure and one neighboring behavior to check. Use the existing project's entry point, installed toolchain and dependency setup.
2. Use `utility build-test node FILE.mjs` to parse a JavaScript file without running it. Use `utility build-test diff BEFORE AFTER` to review two explicit text files. Exit status 1 indicates differences.
3. For an existing CMake build directory, `utility build-test ctest-list BUILD_DIR` prints test, subdirectory and include declarations from its top-level generated test file. Follow included files explicitly as needed. This is a static inventory, with no CMake execution.
4. For a trusted project, inspect the existing build and test commands, then run its targeted check in the intended environment when authorized. Verify generated outputs through the actual entry point. Record commands, failures and relevant tool versions.

For a playable demo or visual tool, start with the smallest deterministic scene and run the same input after a build or export change.

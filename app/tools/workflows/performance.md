---
title: Compare representative performance runs
summary: Compare recorded timings and inspect ELF binaries
category: Engineering
tools: node
optional: readelf size
example: node studio.mjs utility performance compare baseline.json candidate.json
technical: performance reproducible-work language-order
keywords: benchmark median p90 timing ELF startup latency memory native Vulkan
---
1. Choose a user-visible workload and a repeatable input. Record the build configuration, hardware, software versions and whether the caches were warm. Keep startup and steady-state measurements in separate groups.
2. Run the same authorized benchmark for baseline and candidate. Store one JSON array of measured milliseconds for each, for example `[41.2, 39.9, 40.1]`. Collect at least three observations per group. For meaningful tail comparisons, use more measurements and repeat interleaved runs when machine load drifts.
3. Run `utility performance compare BASELINE.json CANDIDATE.json` for median, nearest-rank p90, minimum and change in the median. A positive change means the candidate took longer. Check correctness before interpreting timing differences.
4. For native output, run `utility performance elf FILE` to inspect header architecture and section-size totals without executing the binary. Static sizes do not measure memory residency or startup time.

For animation or interactive previews, compare first usable frame separately from steady playback and verify that the chosen workload resembles an actual editing session.

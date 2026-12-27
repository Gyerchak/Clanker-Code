# Evidence by source type

## Build a search that can change the answer

For each open question, write the smallest claim that would affect a decision. Start with the exact identifier and the institution or project responsible. Search a second way with the vocabulary found in the primary material. Look for an erratum, deprecation, counterexample or dissenting interpretation. Compare the strongest evidence for both readings. If official material explains an intention while independent tests measure behavior, tell the user which question each source answers.

Keep a compact record for complex work. Each row should connect a claim to the exact page, section or table, the applicable version or date, supporting or conflicting evidence, and the decision it changes. Collapse republished copies into one source. For long documents inspect the relevant pages, including footnotes, tables, figure captions and annexes. Distinguish an unavailable source from evidence that something never happened.

## Official documentation and releases

- Pin the product, version, platform, and feature variant. Search official docs, release notes, and maintained examples using the exact name or symbol. Open the version selector, release tag, or history to verify when behavior changed.
- Match the evidence to the claim. A specification states intended behavior. A tagged implementation or a reproducible check can establish behavior for that release. A maintainer issue can explain a discrepancy, pending change, or known platform limit.
- When a change depends on a compatibility cutoff, verify the boundary with the release that introduced it and the preceding supported release when those sources are available.

## Data, studies, and historical records

- Use the publisher's dataset, table or original study for numbers. Check the indicator definition, geography, population, unit, denominator, measurement period, release and revision. Distinguish observed, modeled, projected, and provisional figures.
- When comparing values, verify their definitions and convert units explicitly. Preserve a data locator such as a table ID, indicator code, series identifier or dataset version. Cite the methods when those methods affect the conclusion.
- For historical claims, prefer contemporaneous records for what they establish and use scholarly or editorial synthesis for context and disputed interpretation. Distinguish event date from publication date and verify translations or transcription where wording matters.

## Wikis, fandom, and canon

- Use a wiki's references and edit history to trace a detail to the source. When evidence differs between wikis, check their cited origins and whether the same statement propagated between them. If a wiki is the only accessible source, attribute the claim to it and state the verification gap.
- Establish continuity before reconciling differences. Identify the edition, adaptation, localization, platform, time period or canonical scope of the particular claim. Use the book, episode, game text, official transcript or licensed reference where accessible, with a precise chapter, episode, quest or similar locator. Publisher and creator statements can clarify publication intent or franchise policy. Determine whether they establish the event or merely comment on it.
- Search original titles and spellings along with localized names when they vary. If translations differ, show which source supports which reading and label your own translated wording when it bears on the conclusion.

## Video evidence

- Match the original publisher, episode or recording, edition, language and runtime. A compilation, dub or edited replay can change timing or omit the setup. Record the source URL or supplied filename and the time range on that specific version.
- Use chapter markers, captions or a transcript to locate relevant moments. Check spoken claims against the actual audio when possible. Flag generated captions and translations. Silent footage can support visual observations only.
- Review the surrounding action at playback speed. For fast changes inspect the lead-in, the event and the result at higher temporal resolution. Check alternate explanations such as a cut, speed change, overlay, occlusion or camera motion. A frame cannot establish the order of two events on its own.
- For authorized local video in Clanker-Code, use `/references` to prepare multiple files or run `node tools/studio.mjs reference INPUT.mp4 --out Overview` from the application directory. Match tiles in `reference.png` to `reference.md`. To examine a short interval, run `node tools/studio.mjs reference INPUT.mp4 --start 12.5 --seconds 2 --samples 36 --out Detail`. Times remain relative to the original. The scan is picture-only. Check suspected cuts and precise timings against the source. Never claim to have watched a sequence solely from the scan.
- For each decisive observation give the interval, the observed detail, its relevance and the remaining uncertainty. In a software demonstration, corroborate behavior against the same release or reproduce it locally. In fictional continuity, separate events on screen from interpretations of motive. When a video is unavailable, look for official transcripts, documentation or accessible primary accounts and state what they cannot verify.

## Worked output patterns

- **Versioned feature support.** For a question about compatibility with a legacy runtime, give the supported versions and cite the release note and versioned API reference for the cutoff. If the current docs advertise the feature without a minimum version, check the last legacy release or verify behavior with the installed runtime before drawing a conclusion.
- **Conflicting measurements.** If sources report different population totals, show the value, year, geography and definition for each. A city-proper census and a metro-area estimate answer different questions. Give the figure that matches the requested geography and cite its original table.
- **Conflicting canon claims.** If two wikis give different origins for a character, trace each to its cited chapter or episode. Report the novel and adaptation findings with their own locators. If the cited chapter is inaccessible, attribute the claim to the wiki and leave its primary verification open.

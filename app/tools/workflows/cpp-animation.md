---
title: C++23 · Vulkan animation
summary: Render timed procedural geometry and inspect an editable take
category: Moving image
medium: animation
tools: node glslc spirv-val ffmpeg ffprobe
optional: g++ clang++ vulkaninfo FilmSkill MotionGuide
example: node studio.mjs vulkan render --out Exchange01 --size 960x540 --frames 72 --fps 24 --samples 4
technical: language-order delivery-quality performance reproducible-work
keywords: C++23 Linux GPU shader compute Vulkan physics animation camera simulation
---

Use this Linux method for precise physical motion, procedural geometry or repeatable cameras. Run node studio.mjs vulkan check to compile, validate and encode two frames first. Verify which device actually rendered. A software device can be much slower.

Start in a fresh directory with a copy of the bundled example. The example contains frames.cpp, scene.comp and run.mjs. Author the shot in that copy. Time positions in seconds from absolute frame numbers. Keep the camera, simulation and sampling deterministic at cuts. Validate contact, light and silhouette in sparse frames before rendering the full interval. Run node run.mjs render --out NEW_FOLDER from a trusted edited copy to create another take. Use --first for isolated frames. The original demonstration is a test of motion and lighting, not a finished response to a different brief.

Inspect the encoded frames and keep the source and settings together. Use Blender for editable meshes, rigs, skinning, GLB or motion transfer. The optional film director and vulkan-take commands add shot planning and chunked rendering for compatible private pipelines.

Use node studio.mjs rehearse --demo --out Study01 to exercise the matched guide, final and comparison. For the requested subject, work in a trusted editable copy. Author both forms of the shot from the same clock, including layout, joints, occlusion and light. For your own Vulkan sources, replace --demo with --trusted-scene DIR. This compiles and executes the selected sources. For the optional tutorial kit use film guide --trusted-source FILE.cpp with its own API. Never execute unreviewed sources from a project manifest.

Use --camera front, high or orbit at the same --tempo. Change only the tempo for the next rehearsal. Inspect --pass depth and ids before adjusting surfaces. For aligned exports, run node studio.mjs take-review guide.mp4 final.mp4 --shots shots.json --out Review01. Review the sheet around critical contacts, check the exported result in motion and verify the cause of any timing discrepancy.

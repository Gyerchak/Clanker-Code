---
title: Retarget a filmed performance to 3D animation
summary: Measure one take and key a robot or mapped Blender armature
category: Moving image
medium: animation
tools: node ffmpeg ffprobe blender
optional: python3
example: node studio.mjs retarget own-Roll --start 1 --seconds 2 --fps 24 --render --out Motion01
technical: rapid-prototype reproducible-work delivery-quality
keywords: local mocap gesture pose video acting body MediaPipe bones rig game animation motion roll
---

Use local footage with permission. Pick one continuous take with one clearly visible performer against a simple background. Crop to the performer with --crop W:H:X:Y, leaving space around hands and feet. Check MediaPipe Tasks, NumPy and the local pose model before capture. The Studio guide describes paths and a JSON map for a custom forward-kinematics rig.

Read capture.json for untracked frames and joints with uncertain visibility. Inspect performance.blend and compare the source and preview at contact, compression, weight transfer and release. A single view cannot recover hidden limbs or absolute depth. Clean up foot sliding, joint twist and collisions by hand. Rehearse a fall or roll using existing footage. Preserve its timing and choose an original character with its own proportions.

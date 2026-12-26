---
title: Inspect shape and refine mesh edges
summary: Bevel selected meshes, smooth silhouettes and orbit a model
category: Moving image
medium: animation
tools: node blender
optional: ffmpeg
example: node studio.mjs detail prop.blend --object Shell --bevel 0.002 --turntable --out Detail01
technical: rapid-prototype delivery-quality
keywords: blender detail shape geometry silhouette subdivision topology surface bevel mesh turntable
---

Use a trusted local Blender scene and exact mesh names. Set a bevel width in local units and inspect highlights at the final shot distance. On curved surfaces try --bevel 0 --subdivide 1 first. The modifiers remain editable on the copy. Read geometry.json for base and evaluated face counts. A larger face count alone says little about the result.

Use --turntable on one mesh to inspect the evaluated surface under fixed lights without textures. Inspect the outline, edge thickness and grazing reflections. For a face compare the brow, eye openings and lip corner placement with the original references. Fix topology or sculpt missing landmarks before raising subdivision. Check deformation under the most extreme pose.

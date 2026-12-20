---
title: Discover and qualify local models
summary: Inventory local weights and Ollama manifests offline
category: Models
tools: node
optional: ollama nvidia-smi
example: node studio.mjs utility models files model-cache 4
technical: local-models-first agent-practices performance reproducible-work
keywords: local models discovery models safetensors GGUF ONNX Ollama Hugging Face VRAM cache
---
1. Choose a narrow cache directory. Use `utility models files DIRECTORY DEPTH` to list recognized weight files by relative path, byte size and symlink status. A Hugging Face repository directory can contain several snapshot links to the same blob. The output shows files as seen, with no claim about unique disk use.
2. For Ollama, pass the explicit directory containing its manifest tree to `utility models ollama MANIFEST_DIRECTORY`. This reads local manifest JSON and reports declared layer sizes. It leaves blobs unopened and does not start the Ollama server. Both routes cap traversal at 5,000 entries.
3. Check that the selected model matches modality, license, language and runtime. Confirm that auxiliary models and tokenizers are present. Verify available memory and GPU compatibility. On NVIDIA, `nvidia-smi` helps inspect currently available GPU memory.
4. Run a small representative inference with the selected installed runtime when authorized. Record the exact model and runtime, settings, elapsed time and useful output. A weight file or manifest does not prove that inference works.

For a style study, compare a few eligible local models on the same small prompt and reference input before spending time on a full batch.

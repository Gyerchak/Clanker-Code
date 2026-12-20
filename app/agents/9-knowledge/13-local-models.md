---
title: Local models (Ollama)
summary: Size Ollama workloads against measured memory and capability
---

Check the installed Ollama version, available models and each model’s advertised capabilities. Verify tool use, vision or reasoning with a small representative request when needed. Model size alone is a poor guide to task quality.

Budget context for instructions, history, tool results and output. Inspect `ollama ps` under load for context size and CPU/GPU placement. If required context is truncated, check the effective `num_ctx` and any client overrides. If memory is tight, compare smaller models, quantization or a shorter context on the same task.

For unexpected CPU use, inspect runtime logs, the installed backend and device support. Check version-specific options for attention, cache precision, concurrent models and keep-alive before tuning. Compare latency, memory use and answer quality after each change.

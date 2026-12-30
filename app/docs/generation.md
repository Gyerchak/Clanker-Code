# Picture and video generation

Choose **VideoCreator** in `/prebuild` for video work. For a different profile, turn on **Creative mode**. The ordinary Coding preset keeps it off until you need it. VideoCreator and GameDev remember Local, GPT, Gemini and Qwen for both media, plus GitHub Copilot for pictures. Your selected connections and permissions remain independent.

1. Right-click **Creative mode** or open `/creative`, then choose **Picture generation** (`/image-sources`) or **Video generation** (`/video-sources`). Check as many sources as you want. Uncheck them all to block that medium in Clanker's generator.
2. Right-click a checked source for its model, connection and parameters. The same picker lists all sources and a settings row for each enabled source. Enable another source directly without closing the list. Unchecking a source preserves its choices for later and removes their effect. The short instruction lists only eligible source names. It includes no keys or model options.
3. Choose **Auto** to prefer a configured, enabled media MCP server, **Direct** for a local service, CLI or API, or **MCP** to require the connector. A failed request stops with its error. Clanker never retries on a different provider or automates a browser.
4. Ask for the picture or video. Review the proposed model, prompt, exclusions and settings before approving a connected request. Each revision through a remote service or MCP needs separate approval and may be billed. Closing a request stops waiting, but an accepted job may finish at the provider or in ComfyUI.

| Source | Pictures | Videos | Connection |
| --- | --- | --- | --- |
| Local | On | On | ComfyUI on `127.0.0.1:8188`. Select an SD or SDXL checkpoint, or let Clanker use the only compatible checkpoint. The [Wan 2.1 text-to-video recipe](https://docs.comfy.org/tutorials/video/wan/wan-video) needs `wan2.1_t2v_1.3B_fp16.safetensors`, `umt5_xxl_fp8_e4m3fn_scaled.safetensors` and `wan_2.1_vae.safetensors`. Models are never downloaded by this picker. |
| GitHub Copilot | On | — | Authenticate Copilot CLI once. The account must have [image generation access](https://docs.github.com/en/copilot/concepts/agent-capabilities/agent-powered-workflows-and-operations/image-generation). Copilot selects the image model. You can set the requested aspect ratio. |
| GPT | On | On | Use the [OpenAI Image API](https://developers.openai.com/api/docs/guides/image-generation) or `media-gpt`. Video requires a compatible `media-gpt` server since [OpenAI retired Sora](https://developers.openai.com/api/docs/deprecations). |
| Gemini | Off | Off | Google API key. [Omni video](https://aistudio.google.com/docs/omni) uses stored interactions for video delivery. |
| Qwen | Off | Off | Alibaba Model Studio in Singapore. Choose [Qwen Image](https://www.alibabacloud.com/help/en/model-studio/qwen-image-generation-and-editing-api-reference) or [Wan video](https://www.alibabacloud.com/help/en/model-studio/text-to-video-api-reference). |
| Other | Off | Off | A trusted `media-other` server. Enter its model ID or use the server default. |

**On** means allowed. You still need the account, model or server. **Connect API key** stores a media-specific credential in local auth storage. Without one, the direct clients check `OPENAI_API_KEY`, `GEMINI_API_KEY` or `GOOGLE_API_KEY`, or `DASHSCOPE_API_KEY`, then the corresponding saved provider key. Web access off restricts Clanker's generator to direct local ComfyUI.

## Review a take

**Negative prompts** starts on **Always**. Clanker sends targeted exclusions at each generation stage. When an API has no dedicated negative input, instructions carry the exclusions and the result identifies that limitation. Explicit user exclusions still apply with automatic negatives off.

**Image match** and **Video match** start on **Strict**. Open either control in Creative mode settings to change its [checks](creator.md#follow-brief-and-visual-prompt-review) independently. The agent inspects the actual result and supplies observations to `creative_review`. A failed check can request a revised take on the same source. The tool records the observations and checks for missing evidence. It does not measure visual similarity by itself. Stop on success, lack of progress, missing evidence or a time, attempt or cost limit.

Each `creative_generate` result has its own `work/generation-…` folder with the output and `generation.json`. This record includes the prompt, negative prompt, model, settings and required checks. A submitted review adds `review.json`. Keep these files private if the brief is sensitive. ComfyUI can also keep its own output.

## Use a dedicated connector

Register a trusted server in `/mcps` under `media-local`, `media-copilot`, `media-gpt`, `media-gemini`, `media-qwen` or `media-other`. Enable it for the current harness in `/mcp-settings`. Clanker connects on demand over stdio or HTTPS and calls one tool, `generate_image` or `generate_video`. The input fields are `source`, `model`, `prompt`, `negative` and `settings`.

Return one inline MCP image block or `structuredContent` with base64 `data`, `mime` and optional `negativeMode` (`native`, `instruction` or `off`). Use PNG, JPEG or MP4 up to 16 MiB. File paths and URLs are rejected. Only register servers you trust to use the intended service.

These controls govern Clanker's tools and the generation requests that a harness submits to Clanker for permission. An external harness can have independent tools and shell access. Control those permissions in the harness itself.

## Commit messages

In `/git-settings`, the default AI writer uses [GitHub Copilot CLI](https://docs.github.com/en/copilot/how-tos/copilot-cli/automate-copilot-cli/run-cli-programmatically). It gets a short summary and filtered file names. If unavailable, Clanker writes a local summary. Git Auto stays off until you enable it. Previously selected writers remain selected. The writer is independent of Creative mode and GitHub MCP access.

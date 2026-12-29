import { basename, isAbsolute } from "node:path"

const maxBytes = 16 * 1024 * 1024
const maxMessage = 24 * 1024 * 1024
const timeout = 15 * 60 * 1000
const sources = ["gpt", "gemini", "qwen", "local", "copilot", "other"]
const tools = { image: "generate_image", video: "generate_video" }
class MediaError extends Error {}

function dictionary(pairs = []) {
  if (!Array.isArray(pairs)) throw new MediaError("Invalid MCP configuration.")
  return Object.fromEntries(pairs.map(({ name, value }) => {
    if (!/^[a-zA-Z_][a-zA-Z0-9_-]*$/.test(name) || typeof value !== "string" || /[\0\r\n]/.test(value)) {
      throw new MediaError("Invalid MCP environment or header.")
    }
    return [name, value]
  }))
}

function connection(entry, source) {
  if (entry?.name !== "media-" + source || entry.disabled) throw new MediaError("Dedicated media MCP server required.")
  if (entry.type === "http") {
    const url = new URL(entry.url)
    if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash) {
      throw new MediaError("Media MCP requires HTTPS with credentials in headers.")
    }
    return { url, headers: dictionary(entry.headers) }
  }
  const { command, args = [] } = entry
  const forbidden = /^(?:(?:ba|da|z|fi|c|k)?sh|env|cmd|powershell|pwsh|xdg-open|open|firefox|google-chrome|chrome|chromium|msedge)(?:\.exe)?$/i
  if ((entry.type && entry.type !== "stdio") || !isAbsolute(command) || forbidden.test(basename(command))) {
    throw new MediaError("Media MCP requires an absolute server executable.")
  }
  // Credentials go in env. No interpreter snippets, credential flags or prompt interpolation.
  if (!Array.isArray(args) || args.some(arg => typeof arg !== "string" ||
      !(isAbsolute(arg) || ["--stdio", "stdio", "--transport", "--transport=stdio"].includes(arg)))) {
    throw new MediaError("Use absolute MCP script paths and stdio options only. Put secrets in the server environment.")
  }
  return { command, args: [...args], env: dictionary(entry.env) }
}

async function sdkClient(config, signal) {
  const { Client } = await import("@modelcontextprotocol/sdk/client/index.js")
  const client = new Client({ name: "clanker-code-media", version: "1.0.0" })
  if (!config.url) {
    const { StdioClientTransport, DEFAULT_INHERITED_ENV_VARS } = await import("@modelcontextprotocol/sdk/client/stdio.js")
    // The SDK merges its own inherited defaults before applying these overrides.
    const empty = Object.fromEntries(DEFAULT_INHERITED_ENV_VARS.map(name => [name, undefined]))
    const transport = new StdioClientTransport({
      ...config, stderr: "ignore", maxBufferSize: maxMessage,
      env: { ...empty, PATH: "/usr/bin:/bin", ...config.env },
    })
    return { client, transport }
  }
  const { StreamableHTTPClientTransport } = await import("@modelcontextprotocol/sdk/client/streamableHttp.js")
  const transport = new StreamableHTTPClientTransport(config.url, {
    requestInit: { headers: config.headers },
    async fetch(input, init) {
      if (String(input) !== config.url.href) throw new MediaError("Unexpected media server URL.")
      const response = await fetch(input, {
        ...init, credentials: "omit", redirect: "error",
        signal: init?.signal ? AbortSignal.any([signal, init.signal]) : signal,
      })
      if (!response.body) return response
      let length = 0
      const stream = response.body.pipeThrough(new TransformStream({
        transform(chunk, controller) {
          length += chunk.byteLength
          if (length > maxMessage) throw new MediaError("MCP response too large.")
          controller.enqueue(chunk)
        },
      }))
      return new Response(stream, { status: response.status, headers: response.headers })
    },
  })
  return { client, transport }
}

function inlineMedia(result, kind, negative) {
  if (result?.isError) throw new MediaError("Media MCP tool failed.")
  const item = result?.structuredContent ?? (kind === "image" && result?.content?.find(part => part.type === "image"))
  const { data, mime, mimeType, negativeMode } = item ?? {}
  if (typeof data !== "string" || data.length > 4 * Math.ceil(maxBytes / 3) ||
      !/^[a-zA-Z0-9+/]+={0,2}$/.test(data) || data.length % 4 !== 0) {
    throw new MediaError("Expected inline base64 media up to 16 MiB.")
  }
  const bytes = Buffer.from(data, "base64")
  const type = mime ?? mimeType
  const valid = kind === "image"
    ? (type === "image/png" && bytes.subarray(0, 8).toString("hex") === "89504e470d0a1a0a") ||
      (type === "image/jpeg" && bytes.subarray(0, 3).toString("hex") === "ffd8ff")
    : type === "video/mp4" && bytes.toString("latin1", 4, 8) === "ftyp"
  if (!valid || bytes.length > maxBytes) throw new MediaError("Unexpected MCP media type or size.")
  const mode = ["native", "instruction", "off"].includes(negativeMode) ? negativeMode : "unverified"
  return { bytes, mime: type, negativeMode: negative ? mode : "off" }
}

// One call to media-<source>'s generate_image or generate_video. The caller authorizes
// the server, model and settings. Arguments are {source, model, prompt, negative, settings}.
// Return an MCP image block or structuredContent {data: base64, mime, negativeMode?}.
// Only PNG, JPEG and MP4 are accepted. Paths, links and server messages are never opened.
export async function generateViaMcp({
  kind, source, model, prompt, negative = "", settings = {}, entry, signal, clientFactory = sdkClient,
}) {
  if (typeof kind !== "string" || !Object.hasOwn(tools, kind) || !sources.includes(source) || (source === "copilot" && kind !== "image") ||
      typeof model !== "string" || !/^[A-Za-z0-9][A-Za-z0-9_./-]{0,100}$/.test(model) ||
      typeof prompt !== "string" || !prompt.trim() || typeof negative !== "string") {
    throw new MediaError("Invalid media MCP request.")
  }
  // The SDK includes the abort reason in its cancellation notification.
  const controller = new AbortController()
  const cancel = () => controller.abort()
  const deadline = AbortSignal.timeout(timeout)
  const stop = signal ? AbortSignal.any([signal, deadline]) : deadline
  stop.addEventListener("abort", cancel, { once: true })
  let client
  try {
    stop.throwIfAborted()
    const session = await clientFactory(connection(entry, source), controller.signal)
    client = session.client
    stop.throwIfAborted()
    const options = { timeout, signal: controller.signal }
    await client.connect(session.transport, options)
    stop.throwIfAborted()
    const result = await client.callTool({
      name: tools[kind], arguments: { source, model, prompt, negative, settings },
    }, undefined, options)
    stop.throwIfAborted()
    return inlineMedia(result, kind, negative.trim())
  } catch (error) {
    if (signal?.aborted) throw new DOMException("Media generation canceled.", "AbortError")
    if (deadline.aborted) throw new MediaError("Media MCP timed out.")
    if (error instanceof MediaError) throw error
    throw new MediaError("Media MCP request failed. Check the dedicated server configuration and tool.")
  } finally {
    stop.removeEventListener("abort", cancel)
    try { await client?.close() } catch { /* Do not surface transport credentials. */ }
  }
}

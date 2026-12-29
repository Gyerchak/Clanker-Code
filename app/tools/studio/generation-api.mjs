import { setTimeout as delay } from "node:timers/promises"

const size = ["1024x1024", "1536x1024", "1024x1536"]
const video = {
  aspectRatio: ["16:9", "9:16"],
  resolution: ["720p", "1080p"],
  duration: [5, 3, 4, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15],
}

// First option is the default. Qwen's optional numeric seed is validated separately.
export const apiMediaChoices = {
  image: {
    gpt: {
      models: ["gpt-image-2.6-flare", "gpt-image-2.6-sunburst", "gpt-image-2.5-flare", "gpt-image-2.5-sunburst", "gpt-image-2"],
      settings: { size, quality: ["medium", "low", "high", "auto"] },
    },
    gemini: {
      models: ["gemini-3.1-flash-image", "gemini-3-pro-image"],
      settings: { aspectRatio: ["1:1", "16:9", "9:16", "4:3", "3:4"], imageSize: ["1K", "2K", "4K"] },
    },
    qwen: {
      models: ["qwen-image-3.0", "qwen-image-3.0-pro"],
      settings: { size, promptExtend: [false, true] },
    },
  },
  video: {
    gemini: { models: ["gemini-omni-1.2-flash"], settings: video },
    qwen: { models: ["wan2.7-t2v"], settings: { ...video, promptExtend: [false, true] } },
  },
}

const google = "https://generativelanguage.googleapis.com/v1beta"
const dashscope = "https://dashscope-intl.aliyuncs.com"
// DashScope's documented result buckets. Other OSS buckets may belong to third parties.
const videoHosts = new Set([
  "dashscope-result-sh.oss-accelerate.aliyuncs.com",
  "dashscope-result-bj.oss-accelerate.aliyuncs.com",
  "dashscope-result-sh.oss-cn-shanghai.aliyuncs.com",
  "dashscope-result-bj.oss-cn-beijing.aliyuncs.com",
  "dashscope-result-wlcb.oss-cn-wulanchabu.aliyuncs.com",
  "dashscope-result-wlcb-acdr-1.oss-cn-wulanchabu-acdr-1.aliyuncs.com",
])
const MiB = 1024 * 1024
const imageLimit = 64 * MiB
const videoLimit = 128 * MiB
class GenerationError extends Error {}

function optionsFor(kind, source, model, input) {
  const provider = typeof kind === "string" && typeof source === "string" && apiMediaChoices[kind]?.[source]
  if (!provider?.models?.includes(model)) throw new GenerationError("Unsupported media provider, model or output type.")
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new GenerationError("Invalid media settings.")
  const settings = Object.fromEntries(Object.entries(provider.settings).map(([name, choices]) => [name, choices[0]]))
  for (const [name, value] of Object.entries(input)) {
    if (source === "qwen" && name === "seed") {
      if (value === undefined) continue
      if (!Number.isInteger(value) || value < 0 || value > 2147483647) throw new GenerationError("Invalid seed.")
    } else if (!Object.hasOwn(provider.settings, name) || !provider.settings[name].includes(value)) {
      throw new GenerationError("Unsupported media setting or value.")
    }
    settings[name] = value
  }
  return settings
}

// Never expose provider response bodies, signed URLs or fetch exception messages.
function transport(fetchImpl, signal, key) {
  async function read(url, headers, body, limit) {
    signal.throwIfAborted()
    if (!body && decodeURIComponent(url).includes(key)) throw new GenerationError("Invalid media reference.")
    const response = await fetchImpl(url, {
      method: body ? "POST" : "GET",
      headers: body ? { ...headers, "Content-Type": "application/json" } : headers,
      body: body && JSON.stringify(body),
      redirect: "error", credentials: "omit", signal,
    })
    if (!response.ok || response.redirected || Number(response.headers.get("content-length")) > limit) {
      await response.body?.cancel()
      if (response.redirected) throw new GenerationError("Unexpected provider redirect.")
      if (!response.ok) throw new GenerationError("Media request failed (HTTP " + response.status + ").")
      throw new GenerationError("Media response too large.")
    }
    const chunks = []
    let size = 0
    for await (const chunk of response.body) {
      signal.throwIfAborted()
      size += chunk.length
      if (size > limit) throw new GenerationError("Media response too large.")
      chunks.push(chunk)
    }
    return Buffer.concat(chunks, size)
  }
  return {
    async json(url, headers, body, limit = MiB) {
      const bytes = await read(url, headers, body, limit)
      try {
        return JSON.parse(bytes.toString())
      } catch {
        throw new GenerationError("Invalid JSON from media provider.")
      }
    },
    download: (url, headers = {}) => read(url, headers, undefined, videoLimit),
    async poll(check, interval) {
      for (let attempt = 0; attempt < 60; attempt++) {
        if (attempt) await delay(interval, undefined, { signal })
        const result = await check()
        if (result) return result
      }
      throw new GenerationError("Timed out waiting for generated video.")
    },
  }
}

function decode(data) {
  if (typeof data !== "string" || !data || !/^[A-Za-z0-9+/]+={0,2}$/.test(data)) {
    throw new GenerationError("Missing or invalid generated media.")
  }
  return Buffer.from(data, "base64")
}

function mediaType(bytes, kind) {
  if (kind === "image") {
    if (bytes.subarray(0, 8).toString("hex") === "89504e470d0a1a0a") return "image/png"
    if (bytes.subarray(0, 3).toString("hex") === "ffd8ff") return "image/jpeg"
  } else if (bytes.toString("latin1", 4, 8) === "ftyp") {
    return "video/mp4"
  }
  throw new GenerationError("Unexpected generated media format.")
}

async function gemini(client, key, kind, model, input, settings) {
  const headers = { "x-goog-api-key": key }
  const format = kind === "image"
    ? { image_size: settings.imageSize, mime_type: "image/png" }
    : { duration: settings.duration + "s", resolution: settings.resolution, delivery: "uri" }
  // Omni requires stored interactions for URI delivery of larger video files.
  const result = await client.json(google + "/interactions", { ...headers, "Api-Revision": "2026-05-20" }, {
    model, input, store: kind === "video",
    response_format: { type: kind, aspect_ratio: settings.aspectRatio, ...format },
  }, imageLimit)
  const output = result?.steps?.findLast(step => step.type === "model_output")
  const part = output?.content?.find(item => item.type === kind)
  if (kind === "image" || part?.data) return decode(part?.data)
  // Rebuild both URLs from the file ID. Never send a key to a returned URL.
  const file = /^(?:https:\/\/generativelanguage\.googleapis\.com\/v1beta\/)?files\/([a-zA-Z0-9_-]{1,128})(?::download\?alt=media)?$/.exec(part?.uri)?.[1]
  if (!file) throw new GenerationError("Missing or invalid Gemini video reference.")
  const url = google + "/files/" + file
  return client.poll(async () => {
    const { state } = await client.json(url, headers)
    if (state === "ACTIVE") return client.download(url + ":download?alt=media", headers)
    if (state !== "PROCESSING") throw new GenerationError("Gemini video processing failed.")
  }, 5000)
}

async function wan(client, headers, model, prompt, negative, settings) {
  if (prompt.length > 5000 || negative.length > 500) throw new GenerationError("Wan allows 5000 prompt and 500 negative prompt characters.")
  const { output } = await client.json(dashscope + "/api/v1/services/aigc/video-generation/video-synthesis", {
    ...headers, "X-DashScope-Async": "enable",
  }, {
    model, input: { prompt, negative_prompt: negative || undefined },
    parameters: {
      ratio: settings.aspectRatio, resolution: settings.resolution.toUpperCase(), duration: settings.duration,
      prompt_extend: settings.promptExtend, seed: settings.seed,
    },
  })
  const task = output?.task_id
  if (typeof task !== "string" || !/^[a-zA-Z0-9_-]{1,128}$/.test(task)) throw new GenerationError("Invalid Wan task ID.")
  return client.poll(async () => {
    const { output } = await client.json(dashscope + "/api/v1/tasks/" + task, headers)
    if (["PENDING", "RUNNING"].includes(output?.task_status)) return
    if (output?.task_status !== "SUCCEEDED") throw new GenerationError("Wan video generation failed.")
    // Only DashScope result buckets. The signed OSS request gets no API headers.
    const url = new URL(output.video_url)
    if (url.protocol !== "https:" || url.port || url.username || url.password || !videoHosts.has(url.hostname)) {
      throw new GenerationError("Unexpected Wan download host.")
    }
    return client.download(url.href)
  }, 15000)
}

export async function generateViaApi({ kind, source, model, prompt, negative = "", settings = {}, key, signal, fetchImpl = fetch }) {
  const options = optionsFor(kind, source, model, settings)
  if (typeof key !== "string" || !/^[!-~]+$/.test(key)) throw new GenerationError("A valid provider API key is required.")
  if (typeof prompt !== "string" || !prompt.trim() || typeof negative !== "string") throw new GenerationError("Invalid generation prompt.")
  negative = negative.trim()
  const negativeMode = !negative ? "off" : source === "qwen" ? "native" : "instruction"
  if (negativeMode === "instruction") prompt += "\n\nAvoid the following in the result: " + negative
  const deadline = AbortSignal.timeout(15 * 60 * 1000)
  const client = transport(fetchImpl, signal ? AbortSignal.any([signal, deadline]) : deadline, key)
  try {
    let bytes
    if (source === "gemini") {
      bytes = await gemini(client, key, kind, model, prompt, options)
    } else {
      const headers = { Authorization: "Bearer " + key }
      if (kind === "video") {
        bytes = await wan(client, headers, model, prompt, negative, options)
      } else {
        const openai = source === "gpt"
        const url = openai ? "https://api.openai.com/v1/images/generations" : dashscope + "/compatible-mode/v1/images/generations"
        const extra = openai ? { quality: options.quality, output_format: "png" } : {
          response_format: "b64_json", negative_prompt: negative || undefined, prompt_extend: options.promptExtend, seed: options.seed,
        }
        const result = await client.json(url, headers, { model, prompt, n: 1, size: options.size, ...extra }, imageLimit)
        bytes = decode(result?.data?.[0]?.b64_json)
      }
    }
    return { bytes, mime: mediaType(bytes, kind), negativeMode }
  } catch (error) {
    if (signal?.aborted) throw new DOMException("Media generation canceled.", "AbortError")
    if (deadline.aborted) throw new GenerationError("Media generation timed out.")
    if (error instanceof GenerationError) throw error
    throw new GenerationError("Media request failed or provider response was invalid.")
  }
}

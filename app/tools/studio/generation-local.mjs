import { randomInt, randomUUID } from "node:crypto"
import { setTimeout as delay } from "node:timers/promises"

// Listing settings never probes the machine. Only the local picker and an
// explicit generation request contact an already running ComfyUI instance.
export const localChoices = {
  image: {
    models: ["sd-sdxl"],
    settings: {
      size: ["512x512", "768x512", "512x768", "1024x1024", "1152x896", "896x1152"],
      steps: [24, 12, 32, 40], cfg: [7, 5, 9],
    },
  },
  video: {
    models: ["wan2.1-t2v-1.3B"],
    settings: {
      size: ["640x384", "384x640", "832x480", "480x832"],
      frames: [33, 49, 65, 81], steps: [20, 30, 40], cfg: [6, 5, 7],
    },
  },
}

const wan = {
  model: "wan2.1_t2v_1.3B_fp16.safetensors",
  clip: "umt5_xxl_fp8_e4m3fn_scaled.safetensors",
  vae: "wan_2.1_vae.safetensors",
}
const MiB = 1024 * 1024
const checkpoint = value => typeof value === "string" && /^[\p{L}\p{N}_][\p{L}\p{N}_. ()-]{0,180}\.safetensors$/iu.test(value)

function optionsFor(kind, model, input) {
  const recipe = (kind === "image" || kind === "video") && localChoices[kind]
  if (!recipe || !recipe.models.includes(model)) throw Error("Unsupported local generation recipe.")
  if (!input || typeof input !== "object" || Array.isArray(input)) throw Error("Invalid local generation settings.")
  const options = Object.fromEntries(Object.entries(recipe.settings).map(([name, choices]) => [name, choices[0]]))
  for (const [name, value] of Object.entries(input)) {
    if (name === "seed") {
      if (value === undefined) continue
      if (!Number.isInteger(value) || value < 0 || value > 2147483647) throw Error("Invalid seed.")
    } else if (kind === "image" && name === "checkpoint") {
      if (value === undefined || value === "") continue
      if (!checkpoint(value)) throw Error("Select a local SD or SDXL checkpoint in Advanced.")
    } else if (!Object.hasOwn(recipe.settings, name) || !recipe.settings[name].includes(value)) {
      throw Error("Unsupported local generation setting or value.")
    }
    options[name] = value
  }
  return options
}

function client(fetchImpl, signal, timeout) {
  const deadline = AbortSignal.timeout(timeout)
  const active = signal ? AbortSignal.any([signal, deadline]) : deadline
  async function request(route, body, mediaLimit) {
    const limit = mediaLimit || 2 * MiB
    try {
      active.throwIfAborted()
      const response = await fetchImpl("http://127.0.0.1:8188" + route, {
        signal: active, redirect: "error", credentials: "omit", method: body ? "POST" : "GET",
        headers: body ? { "Content-Type": "application/json" } : {},
        body: body && JSON.stringify(body),
      })
      if (!response.ok || response.redirected || Number(response.headers.get("content-length")) > limit) {
        await response.body?.cancel()
        throw Error()
      }
      let size = 0
      const chunks = []
      for await (const chunk of response.body) {
        active.throwIfAborted()
        size += chunk.length
        if (size > limit) throw Error()
        chunks.push(chunk)
      }
      const bytes = Buffer.concat(chunks, size)
      return mediaLimit ? bytes : JSON.parse(bytes.toString())
    } catch {
      if (signal?.aborted) throw new DOMException("Local generation canceled.", "AbortError")
      if (deadline.aborted) throw Error("Local ComfyUI timed out.")
      throw Error("Local ComfyUI request failed. Check the trusted server on 127.0.0.1:8188 and its installed models.")
    }
  }
  async function models(loader, input) {
    const info = await request("/object_info/" + loader)
    const field = info?.[loader]?.input?.required?.[input]
    const values = field?.[0] === "COMBO" ? field[1]?.options : field?.[0]
    if (!Array.isArray(values)) throw Error("Local ComfyUI did not list the required model choices.")
    return values.filter(checkpoint)
  }
  return { request, models, signal: active }
}

export function listLocalCheckpoints({ signal, fetchImpl = fetch } = {}) {
  return client(fetchImpl, signal, 5000).models("CheckpointLoaderSimple", "ckpt_name")
}

async function checkModels(server, video, options) {
  if (!video) {
    const choices = await server.models("CheckpointLoaderSimple", "ckpt_name")
    if (!options.checkpoint && choices.length === 1) options.checkpoint = choices[0]
    if (!choices.includes(options.checkpoint)) throw Error("Select an installed SD or SDXL checkpoint in Advanced.")
    return
  }
  for (const [loader, input, file] of [["UNETLoader", "unet_name", wan.model], ["CLIPLoader", "clip_name", wan.clip], ["VAELoader", "vae_name", wan.vae]]) {
    if (!(await server.models(loader, input)).includes(file)) throw Error("Local Wan 2.1 needs " + file + " in ComfyUI.")
  }
}

// Both recipes use only built-in nodes. Neither prompt can supply graph links,
// node names, file paths, server addresses or a workflow to execute.
const node = (class_type, inputs) => ({ class_type, inputs })
function graph(video, prompt, negative, { size, checkpoint, seed, steps, cfg, frames }, prefix) {
  const [width, height] = size.split("x").map(Number)
  const dimensions = { width, height, batch_size: 1 }
  const clip = video ? ["2", 0] : ["1", 1]
  return {
    ...(video ? {
      1: node("UNETLoader", { unet_name: wan.model, weight_dtype: "default" }),
      2: node("CLIPLoader", { clip_name: wan.clip, type: "wan" }),
      3: node("VAELoader", { vae_name: wan.vae }),
      4: node("EmptyHunyuanLatentVideo", { ...dimensions, length: frames }),
      10: node("ModelSamplingSD3", { model: ["1", 0], shift: 8 }),
      11: node("CreateVideo", { images: ["8", 0], fps: 16 }),
      // Current SaveVideo nests codec under format. Earlier releases use the flat input.
      9: node("SaveVideo", { video: ["11", 0], filename_prefix: prefix, format: "mp4", "format.codec": "auto", codec: "auto" }),
    } : {
      1: node("CheckpointLoaderSimple", { ckpt_name: checkpoint }),
      4: node("EmptyLatentImage", dimensions),
      9: node("SaveImage", { images: ["8", 0], filename_prefix: prefix }),
    }),
    5: node("CLIPTextEncode", { clip, text: prompt }),
    6: node("CLIPTextEncode", { clip, text: negative }),
    7: node("KSampler", {
      model: [video ? "10" : "1", 0], positive: ["5", 0], negative: ["6", 0], latent_image: ["4", 0],
      seed: seed ?? randomInt(2147483648), steps, cfg, sampler_name: "euler", scheduler: video ? "simple" : "normal", denoise: 1,
    }),
    8: node("VAEDecode", { samples: ["7", 0], vae: video ? ["3", 0] : ["1", 2] }),
  }
}

export async function generateLocal({ kind, model, prompt, negative = "", settings = {}, signal, fetchImpl = fetch }) {
  const options = optionsFor(kind, model, settings)
  if (typeof prompt !== "string" || !prompt.trim() || typeof negative !== "string") throw Error("Invalid generation prompt.")
  if (/embedding:/i.test(prompt) || /embedding:/i.test(negative)) throw Error("Local prompts cannot load embeddings.")
  const video = kind === "video"
  const server = client(fetchImpl, signal, 15 * 60 * 1000)
  await checkModels(server, video, options)
  const prefix = "Clanker_" + randomUUID()
  negative = negative.trim()
  const queued = await server.request("/prompt", { prompt: graph(video, prompt, negative, options, prefix) })
  const id = queued?.prompt_id
  if (typeof id !== "string" || !/^[a-z0-9-]{1,80}$/i.test(id)) throw Error("ComfyUI did not queue the local recipe.")
  // Never send /interrupt. It can stop someone else's work on this instance.
  for (;;) {
    const history = await server.request("/history/" + id)
    const job = history?.[id]
    if (!job) {
      await delay(1000, undefined, { signal: server.signal })
      continue
    }
    if (!job.status?.completed || job.status.status_str !== "success") throw Error("Local generation failed in ComfyUI.")
    const output = job.outputs?.[9]?.images?.[0]
    const extension = video ? "mp4" : "png"
    if (output?.type !== "output" || output.subfolder !== "" || typeof output.filename !== "string" ||
      !new RegExp("^" + prefix + "_[0-9]+_\\." + extension + "$").test(output.filename)) {
      throw Error("Unexpected ComfyUI output reference.")
    }
    const bytes = await server.request("/view?type=output&filename=" + output.filename, undefined, (video ? 128 : 64) * MiB)
    if (video ? bytes.toString("latin1", 4, 8) !== "ftyp" : bytes.toString("hex", 0, 8) !== "89504e470d0a1a0a") {
      throw Error("Unexpected ComfyUI media format.")
    }
    return { bytes, mime: video ? "video/mp4" : "image/png", negativeMode: negative ? "native" : "off" }
  }
}

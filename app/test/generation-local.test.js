import assert from "node:assert/strict"
import { test } from "node:test"
import { generateLocal, listLocalCheckpoints, localChoices } from "../tools/studio/generation-local.mjs"

const image = { kind: "image", model: "sd-sdxl", prompt: "Pines at dusk" }
const video = { ...image, kind: "video", model: "wan2.1-t2v-1.3B" }
const png = Buffer.from("89504e470d0a1a0a0000000d49484452", "hex")
const mp4 = Buffer.from("000000186674797069736f6d", "hex")
const sd = "sd-v1.5.safetensors"
const xl = "XL (base).safetensors"

function fixture({ checkpoints = [sd], diffusion = ["wan2.1_t2v_1.3B_fp16.safetensors"], patch = {}, output } = {}) {
  const calls = []
  let graph
  const models = {
    CheckpointLoaderSimple: { ckpt_name: [checkpoints] },
    UNETLoader: { unet_name: [diffusion] },
    CLIPLoader: { clip_name: ["COMBO", { options: ["umt5_xxl_fp8_e4m3fn_scaled.safetensors"] }] },
    VAELoader: { vae_name: [["wan_2.1_vae.safetensors"]] },
  }
  async function fetchImpl(url, options) {
    const { pathname, searchParams } = new URL(url)
    calls.push({ url, ...options })
    if (pathname.startsWith("/object_info/")) {
      const loader = pathname.split("/").at(-1)
      return Response.json({ [loader]: { input: { required: models[loader] } } })
    }
    if (pathname === "/prompt") {
      graph = JSON.parse(options.body).prompt
      return Response.json({ prompt_id: "job-1" })
    }
    const film = graph[9].class_type === "SaveVideo"
    const filename = graph[9].inputs.filename_prefix + "_00001_." + (film ? "mp4" : "png")
    if (pathname === "/history/job-1") return Response.json({
      "job-1": {
        status: { completed: true, status_str: "success" },
        outputs: { 9: { images: [{ filename, subfolder: "", type: "output", ...patch }] } },
      },
    })
    if (pathname === "/view" && searchParams.get("filename") === filename) return output ?? new Response(film ? mp4 : png)
    throw Error("Unexpected request")
  }
  return { calls, fetchImpl, graph: () => graph, run: job => generateLocal({ ...job, fetchImpl }) }
}

test("local discovery filters file paths and unsafe formats and never queues a graph", async () => {
  const { calls, fetchImpl } = fixture({ checkpoints: [sd, xl, "x.ckpt", "../y.safetensors", "file:x.safetensors", "/a.safetensors"] })
  assert.deepEqual(await listLocalCheckpoints({ fetchImpl }), [sd, xl])
  assert.deepEqual(calls.map(c => c.url), ["http://127.0.0.1:8188/object_info/CheckpointLoaderSimple"])
})

test("image recipe uses the sole checkpoint and separate native negative conditioning", async () => {
  const { calls, run, graph } = fixture()
  assert.deepEqual(await run({ ...image, negative: " fog ", settings: { seed: 0, size: "768x512", steps: 32, cfg: 9 } }),
    { bytes: png, mime: "image/png", negativeMode: "native" })
  const g = graph()
  assert.deepEqual(g[1].inputs, { ckpt_name: sd })
  assert.deepEqual(g[4].inputs, { width: 768, height: 512, batch_size: 1 })
  assert.equal(g[g[7].inputs.positive[0]].inputs.text, image.prompt)
  assert.equal(g[g[7].inputs.negative[0]].inputs.text, "fog")
  assert.equal(g[7].inputs.seed, 0)
  assert.equal(g[7].inputs.steps, 32)
  assert.equal(g[7].inputs.cfg, 9)
  assert.deepEqual(calls.map(c => c.method), ["GET", "POST", "GET", "GET"])
  for (const call of calls) {
    assert.equal(new URL(call.url).origin, "http://127.0.0.1:8188")
    assert.equal(call.redirect, "error")
    assert.equal(call.credentials, "omit")
  }
})

test("ambiguous and unavailable checkpoints require explicit selection before queueing", async () => {
  const { calls, run, graph } = fixture({ checkpoints: [sd, xl] })
  await assert.rejects(run(image), /Advanced/)
  await assert.rejects(run({ ...image, settings: { checkpoint: "unlisted.safetensors" } }), /Advanced/)
  assert.ok(calls.every(c => c.method === "GET"))
  assert.equal((await run({ ...image, settings: { checkpoint: xl } })).negativeMode, "off")
  assert.equal(graph()[1].inputs.ckpt_name, xl)
})

test("native Wan recipe requires local weights and produces one MP4 with no plugins", async () => {
  const missing = fixture({ diffusion: [] })
  await assert.rejects(missing.run(video), /wan2\.1_t2v_1\.3B_fp16/)
  assert.equal(missing.calls.length, 1)
  const { run, graph } = fixture()
  assert.deepEqual(await run({ ...video, negative: "flicker", settings: { frames: 49 } }),
    { bytes: mp4, mime: "video/mp4", negativeMode: "native" })
  const g = graph()
  assert.deepEqual(Object.values(g).map(n => n.class_type), ["UNETLoader", "CLIPLoader", "VAELoader",
    "EmptyHunyuanLatentVideo", "CLIPTextEncode", "CLIPTextEncode", "KSampler", "VAEDecode", "SaveVideo",
    "ModelSamplingSD3", "CreateVideo"])
  assert.equal(g[4].inputs.length, 49)
  assert.equal(g[6].inputs.text, "flicker")
  assert.equal(g[11].inputs.fps, 16)
  assert.equal(g[9].inputs.format, "mp4")
  assert.equal(g[9].inputs["format.codec"], "auto")
  assert.equal(g[7].inputs.steps, localChoices.video.settings.steps[0])
})

test("invalid inputs and cancellation stop before transport", async () => {
  const { run, calls } = fixture()
  for (const settings of [{ port: 80 }, { graph: {} }, { checkpoint: "../a.safetensors" }, { size: "0x0" }, { seed: -1 }]) {
    await assert.rejects(run({ ...image, settings }))
  }
  await assert.rejects(run({ ...image, model: "custom" }))
  await assert.rejects(run({ ...image, negative: "embedding:external" }))
  await assert.rejects(run({ ...video, signal: AbortSignal.abort() }), { name: "AbortError" })
  assert.equal(calls.length, 0)
})

test("unrelated files, invalid data and oversized responses fail closed", async () => {
  for (const patch of [{ subfolder: ".." }, { filename: "other.png" }, { type: "input" }]) {
    const { run, calls } = fixture({ patch })
    await assert.rejects(run(image), /output reference/)
    assert.equal(calls.length, 3)
  }
  await assert.rejects(fixture({ output: new Response("html") }).run(image), /format/)
  const output = new Response(png, { headers: { "content-length": 1000000000 } })
  await assert.rejects(fixture({ output }).run(image), /request failed/)
})

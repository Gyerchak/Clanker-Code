import assert from "node:assert/strict"
import { test } from "node:test"
import { apiMediaChoices, generateViaApi } from "../tools/studio/generation-api.mjs"

const key = "test-credential"
const prompt = "A sailboat at sunset"
const negative = "fog"
const png = Buffer.from("89504e470d0a1a0a0000000d49484452", "hex")
const mp4 = Buffer.from("000000186674797069736f6d", "hex")
const image = { data: [{ b64_json: png.toString("base64") }] }
const openai = "https://api.openai.com/v1/images/generations"
const google = "https://generativelanguage.googleapis.com/v1beta"
const alibaba = "https://dashscope-intl.aliyuncs.com"
const gpt = { kind: "image", source: "gpt", model: "gpt-image-2.5-flare" }
const omni = { kind: "video", source: "gemini", model: "gemini-omni-1.2-flash" }
const wan = { kind: "video", source: "qwen", model: "wan2.7-t2v" }
const job = { output: { task_id: "job-1", task_status: "PENDING" } }

function mock(...responses) {
  const calls = []
  async function fetchImpl(url, options) {
    calls.push({ url, ...options, body: options.body && JSON.parse(options.body) })
    if (!responses.length) throw new Error("Unexpected request")
    const result = responses.shift()
    if (result instanceof Error) throw result
    return result instanceof Response ? result : Response.json(result)
  }
  return { calls, run: options => generateViaApi({ key, prompt, fetchImpl, ...options }) }
}

function interaction(content) {
  return { steps: [{ type: "user_input", content: [] }, { type: "model_output", content: [content] }] }
}

test("GPT Images submits one PNG request and includes exclusions as instructions", async () => {
  const { calls, run } = mock(image)
  const settings = { size: "1024x1536", quality: "high" }
  assert.deepEqual(await run({ ...gpt, negative, settings }), { bytes: png, mime: "image/png", negativeMode: "instruction" })
  assert.equal(calls.length, 1)
  const [call] = calls
  assert.equal(call.url, openai)
  assert.equal(call.method, "POST")
  assert.equal(call.headers.Authorization, "Bearer " + key)
  assert.deepEqual(call.body, {
    model: gpt.model, ...settings, n: 1, prompt: prompt + "\n\nAvoid the following in the result: fog", output_format: "png",
  })
})

test("Qwen requests one inline result with native exclusions and a zero seed", async () => {
  const { calls, run } = mock(image)
  const model = "qwen-image-3.0"
  const result = await run({ source: "qwen", kind: "image", model, negative, settings: { seed: 0, promptExtend: true } })
  assert.equal(result.negativeMode, "native")
  assert.equal(calls.length, 1)
  assert.equal(calls[0].url, alibaba + "/compatible-mode/v1/images/generations")
  assert.deepEqual(calls[0].body, {
    model, prompt, n: 1, size: "1024x1024", response_format: "b64_json", negative_prompt: negative, seed: 0, prompt_extend: true,
  })
})

test("Gemini images are stateless Interactions with inline media", async () => {
  const { calls, run } = mock(interaction({ type: "image", data: png.toString("base64") }))
  const model = "gemini-3.1-flash-image"
  const result = await run({ kind: "image", source: "gemini", model, settings: { imageSize: "2K", aspectRatio: "4:3" } })
  assert.deepEqual(result, { bytes: png, mime: "image/png", negativeMode: "off" })
  assert.equal(calls.length, 1)
  assert.equal(calls[0].url, google + "/interactions")
  assert.equal(calls[0].headers["x-goog-api-key"], key)
  assert.deepEqual(calls[0].body, {
    model, input: prompt, store: false,
    response_format: { type: "image", image_size: "2K", aspect_ratio: "4:3", mime_type: "image/png" },
  })
})

test("Omni retrieves only a Google file with the provider key in the header", async () => {
  const file = google + "/files/file-1"
  const uri = file + ":download?alt=media"
  const { calls, run } = mock(interaction({ type: "video", uri }), { state: "ACTIVE" }, new Response(mp4))
  const result = await run({ ...omni, negative, settings: { duration: 7, resolution: "1080p", aspectRatio: "9:16" } })
  assert.deepEqual(result, { bytes: mp4, mime: "video/mp4", negativeMode: "instruction" })
  assert.deepEqual(calls.map(call => call.url), [google + "/interactions", file, uri])
  assert.deepEqual(calls.map(call => call.method), ["POST", "GET", "GET"])
  assert.deepEqual(calls[0].body.response_format, {
    type: "video", duration: "7s", resolution: "1080p", aspect_ratio: "9:16", delivery: "uri",
  })
  assert.equal(calls[0].body.store, true)
  assert.match(calls[0].body.input, /fog/)
  for (const call of calls) {
    assert.equal(call.headers["x-goog-api-key"], key)
    assert.equal(call.redirect, "error")
  }
})

test("Wan polls the task and downloads the signed result without API credentials", async () => {
  const url = "https://dashscope-result-sh.oss-accelerate.aliyuncs.com/movie.mp4?Signature=signed"
  const { calls, run } = mock(job, { output: { task_status: "SUCCEEDED", video_url: url } }, new Response(mp4))
  const result = await run({ ...wan, negative, settings: { seed: 42 } })
  assert.deepEqual(result, { bytes: mp4, mime: "video/mp4", negativeMode: "native" })
  assert.deepEqual(calls.map(call => call.url), [
    alibaba + "/api/v1/services/aigc/video-generation/video-synthesis", alibaba + "/api/v1/tasks/job-1", url,
  ])
  assert.equal(calls[0].headers["X-DashScope-Async"], "enable")
  assert.deepEqual(calls[0].body, {
    model: wan.model, input: { prompt, negative_prompt: negative },
    parameters: { seed: 42, prompt_extend: false, ratio: "16:9", duration: 5, resolution: "720P" },
  })
  assert.equal(calls[1].headers.Authorization, "Bearer " + key)
  assert.deepEqual(calls[2].headers, {})
  assert.equal(calls[2].redirect, "error")
  assert.equal(calls[2].credentials, "omit")
})

test("unsupported models, keys and malformed options fail before network access", async () => {
  assert.equal(apiMediaChoices.video.gpt, undefined)
  const { calls, run } = mock()
  for (const options of [
    { ...gpt, key: "" }, { ...gpt, key: "bad\nkey" }, { ...gpt, prompt: " " }, { ...gpt, kind: "video" },
    { ...gpt, source: "qwen" }, { ...gpt, source: "__proto__" }, { ...gpt, settings: { n: 3 } },
    { ...gpt, settings: { size: "9000x9000" } }, { ...omni, model: "veo-3.1-generate-preview" },
    { ...omni, settings: { duration: "5" } }, { ...omni, settings: { seed: 1 } }, { ...wan, settings: { duration: 16 } },
    { ...wan, settings: { seed: 2 ** 31 } }, { ...wan, settings: { seed: 1.5 } }, { ...wan, negative: "x".repeat(501) },
    { ...wan, settings: { promptExtend: "false" } }, { ...wan, settings: { baseUrl: "https://example.org" } },
  ]) await assert.rejects(run(options))
  assert.equal(calls.length, 0)
})

test("untrusted URLs, invalid media and oversized responses fail closed", async () => {
  for (const [options, ...responses] of [
    [omni, interaction({ type: "video", uri: "https://example.org/files/abc" })],
    [omni, interaction({ type: "video", uri: "files/" + key })],
    [wan, { output: { task_id: "../jobs" } }],
    [wan, { output: { task_id: key } }],
    [wan, job, { output: { task_status: "SUCCEEDED", video_url: "https://dashscope-result-sh.oss-accelerate.aliyuncs.com.example.org" } }],
    [wan, job, { output: { task_status: "SUCCEEDED", video_url: "https://dashscope-result-other.oss-accelerate.aliyuncs.com/movie.mp4" } }],
    [wan, job, { output: { task_status: "SUCCEEDED", video_url: "https://dashscope-result-sh.oss-accelerate.aliyuncs.com/movie.mp4?token=test%2Dcredential" } }],
    [wan, job, { output: { task_status: "FAILED" } }],
    [gpt, { data: [{ b64_json: mp4.toString("base64") }] }],
    [gpt, new Response("{}", { headers: { "content-length": 2 ** 30 } })],
    [wan, job, new Response(new Uint8Array(1024 ** 2 + 1))],
  ]) {
    const { calls, run } = mock(...responses)
    await assert.rejects(run(options))
    assert.equal(calls.length, responses.length)
  }
})

test("transport errors never expose keys or retry generation", async () => {
  for (const failure of [new Error(key), new Response(key, { status: 401 }), new Response(key, { status: 302 }), new Response(key)]) {
    const { calls, run } = mock(failure)
    await assert.rejects(run(gpt), error => !String(error).includes(key))
    assert.equal(calls.length, 1)
    assert.equal(calls[0].redirect, "error")
  }
})

test("cancellation stops before submission and interrupts polling", async () => {
  const { calls, run } = mock(job, job)
  await assert.rejects(run({ ...wan, signal: AbortSignal.abort(key) }), { name: "AbortError" })
  assert.equal(calls.length, 0)
  const controller = new AbortController()
  const pending = run({ ...wan, signal: controller.signal })
  setImmediate(() => controller.abort(key))
  await assert.rejects(pending, { name: "AbortError" })
  assert.equal(calls.length, 2)
})

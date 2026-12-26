import test from "node:test"
import assert from "node:assert/strict"
import { fileURLToPath } from "node:url"
import { build } from "esbuild"

// Exercise the real transport without loading the user's configuration or credentials.
const bundle = await build({
  entryPoints: [fileURLToPath(new URL("../src/context/proxy.js", import.meta.url))],
  bundle: true, platform: "node", format: "esm", write: false,
  plugins: [{
    name: "offline",
    setup(builder) {
      builder.onLoad({ filter: /[\\/]context[\\/](log|variants)\.js$/ }, () => ({
        contents: `export function log() {}
          export function applyVariant(protocol, request, model) {
            request.variant = [protocol, model]
          }`,
      }))
    },
  }],
})
const { streamProvider } = await import("data:text/javascript;base64," + Buffer.from(bundle.outputFiles[0].contents).toString("base64"))
const body = {
  system: "test", messages: [{ role: "user", content: "test" }], max_tokens: 512, model: "backend", stream: true,
  tools: [{ name: "read", description: "read", input_schema: { type: "object" } }],
}
const provider = protocol => ({ protocol, apiKey: "secret", model: "provider/model#high", baseURL: "https://example.invalid/", headers: { "x-session": "abc" } })
const sse = (...events) => events.map(event => "data: " + JSON.stringify(event) + "\r\n\r\n").join("")

test("chat streams before completion, preserving interleaved calls and trailing usage", async t => {
  const delta = delta => ({ choices: [{ delta }] })
  const call = (index, args, id) => ({ index, id, function: { name: id && "read", arguments: args } })
  let controller
  const stream = new ReadableStream({ start(c) { controller = c } })
  const mock = t.mock.method(globalThis, "fetch", async () => new Response(stream))
  const thoughts = []
  const text = []
  const received = Promise.withResolvers()
  const pending = streamProvider(provider("chat"), body, {
    onThought: value => thoughts.push(value),
    onText: value => { text.push(value); received.resolve() },
  })
  const bytes = new TextEncoder().encode(sse(delta({ reasoning_content: "think" }), delta({ content: "🌊" })))
  for (const byte of bytes) controller.enqueue(Uint8Array.of(byte))
  await Promise.race([received.promise, pending])
  assert.deepEqual(text, ["🌊"])
  assert.deepEqual(thoughts, ["think"])
  controller.enqueue(new TextEncoder().encode(sse(
    delta({ tool_calls: [call(0, '{"x":', "a"), call(1, '{"x":', "b")] }),
    delta({ tool_calls: [call(1, "2}"), call(0, "1}")] }),
    { choices: [{ finish_reason: "tool_calls" }] },
    { choices: [], usage: { prompt_tokens: 42, completion_tokens: 9 } },
  ) + "data: [DONE]\n\n"))
  const result = await pending
  assert.deepEqual(result.content.slice(2), [
    { type: "tool_use", id: "a", name: "read", input: { x: 1 } },
    { type: "tool_use", id: "b", name: "read", input: { x: 2 } },
  ])
  assert.equal(result.stop_reason, "tool_use")
  assert.deepEqual(result.usage, { input_tokens: 42, output_tokens: 9 })
  const [url, options] = mock.mock.calls[0].arguments
  assert.equal(url, "https://example.invalid/v1/chat/completions")
  assert.equal(options.headers.authorization, "Bearer secret")
  assert.equal(options.headers["x-session"], "abc")
  const request = JSON.parse(options.body)
  assert.deepEqual(request.variant, ["chat", "provider/model#high"])
  assert.equal(request.model, "backend")
  assert.equal(request.tools[0].function.name, "read")
})

test("Anthropic preserves signed thoughts, cache usage, text and structured tool input", async t => {
  const start = (index, content_block) => ({ type: "content_block_start", index, content_block })
  const delta = (index, delta) => ({ type: "content_block_delta", index, delta })
  const mock = t.mock.method(globalThis, "fetch", async () => new Response(sse(
    { type: "message_start", message: { content: [], usage: { input_tokens: 3, cache_read_input_tokens: 2 } } },
    start(0, { type: "thinking", thinking: "" }),
    delta(0, { type: "thinking_delta", thinking: "think" }),
    delta(0, { type: "signature_delta", signature: "signed" }),
    start(1, { type: "text", text: "" }),
    delta(1, { type: "text_delta", text: "hi" }),
    start(2, { type: "tool_use", id: "a", name: "read", input: {} }),
    delta(2, { type: "input_json_delta", partial_json: '{"path":"file"}' }),
    { type: "message_delta", delta: { stop_reason: "tool_use" }, usage: { output_tokens: 12 } },
    { type: "message_stop" },
  )))
  const values = []
  const result = await streamProvider(provider("anthropic"), body, { onText: s => values.push(s), onThought: s => values.push(s) })
  assert.deepEqual(values, ["think", "hi"])
  assert.deepEqual(result.content[0], { type: "thinking", thinking: "think", signature: "signed" })
  assert.deepEqual(result.content[2].input, { path: "file" })
  assert.deepEqual(result.usage, { input_tokens: 3, cache_read_input_tokens: 2, output_tokens: 12 })
  const [url, options] = mock.mock.calls[0].arguments
  assert.equal(url, "https://example.invalid/v1/messages")
  assert.equal(options.headers["x-api-key"], "secret")
})

test("Responses joins deltas once and replays call_id with the tool result", async t => {
  const item = { type: "function_call", id: "fc", call_id: "call", name: "read" }
  const output = [{ ...item, arguments: '{"x":1}' }]
  const mock = t.mock.method(globalThis, "fetch", async () => new Response(sse(
    { type: "response.output_item.added", item },
    { type: "response.function_call_arguments.delta", item_id: "fc", delta: '{"x":1}' },
    { type: "response.output_item.done", item: output[0] },
    { type: "response.completed", response: { output, usage: { input_tokens: 4, output_tokens: 2 } } },
  )))
  const result = await streamProvider(provider("responses"), body)
  assert.deepEqual(result.content, [{ type: "tool_use", name: "read", id: "call", input: { x: 1 } }])
  await streamProvider(provider("responses"), { ...body, messages: [
    { role: "assistant", content: result.content },
    { role: "user", content: [{ type: "tool_result", tool_use_id: "call", content: "ok" }] },
  ] })
  const [url, options] = mock.mock.calls[1].arguments
  assert.equal(url, "https://example.invalid/v1/responses")
  assert.deepEqual(JSON.parse(options.body).input.at(-1), { type: "function_call_output", call_id: "call", output: "ok" })
})

test("servers may answer stream requests with a complete JSON message", async t => {
  const responses = {
    anthropic: { type: "message", content: [{ type: "text", text: "ok" }], stop_reason: "end_turn" },
    chat: { choices: [{ message: { content: "ok" }, finish_reason: "stop" }] },
    responses: { output: [{ type: "message", content: [{ type: "output_text", text: "ok" }] }] },
  }
  const mock = t.mock.method(globalThis, "fetch")
  for (const [protocol, response] of Object.entries(responses)) {
    mock.mock.mockImplementation(async () => Response.json(response))
    const text = []
    const result = await streamProvider(provider(protocol), body, { onText: s => text.push(s) })
    assert.deepEqual(text, ["ok"])
    assert.equal(result.stop_reason, "end_turn")
  }
})

test("rejects HTTP errors, failed streams and incomplete tool calls without leaking secrets", async t => {
  const mock = t.mock.method(globalThis, "fetch")
  for (const reply of [
    () => new Response("secret", { status: 401 }),
    () => { throw new Error("secret") },
    () => new Response(sse({ type: "error", error: { message: "secret" } })),
    () => new Response(sse({ choices: [{ delta: { content: "partial" } }] })),
    () => Response.json({ choices: [{ message: { tool_calls: [{ function: { name: "read", arguments: '{"secret":' } }] } }] }),
  ]) {
    mock.mock.mockImplementation(reply)
    await assert.rejects(streamProvider(provider("chat"), body), error => !String(error).includes("secret"))
  }
})

test("propagates cancellation through fetch", async t => {
  const controller = new AbortController()
  t.mock.method(globalThis, "fetch", async (_, { signal }) => {
    controller.abort()
    signal.throwIfAborted()
  })
  await assert.rejects(streamProvider(provider("chat"), body, { signal: controller.signal }), { name: "AbortError" })
})

test("Responses submits encrypted reasoning and emits each text fragment only once", async t => {
  const reasoning = { id: "rs", type: "reasoning", summary: [{ text: "thinking" }], encrypted_content: "opaque" }
  const message = { id: "msg", type: "message", content: [{ type: "output_text", text: "hi" }] }
  const mock = t.mock.method(globalThis, "fetch", async () => new Response(sse(
    { type: "response.reasoning_summary_text.delta", item_id: "rs", delta: "thinking" },
    { type: "response.output_item.done", item: reasoning },
    { type: "response.output_text.delta", item_id: "msg", delta: "hi" },
    { type: "response.completed", response: { output: [reasoning, message] } },
  )))
  const values = []
  const upstream = { ...provider("responses"), baseURL: "https://api.openai.com" }
  const reply = await streamProvider(upstream, body, { onText: s => values.push(s), onThought: s => values.push(s) })
  assert.deepEqual(values, ["thinking", "hi"])
  await streamProvider(upstream, { ...body, messages: [{ role: "assistant", content: reply.content }] })
  const payload = JSON.parse(mock.mock.calls[1].arguments[1].body)
  assert.deepEqual(payload.include, ["reasoning.encrypted_content"])
  assert.deepEqual(payload.input[0], reasoning)
})

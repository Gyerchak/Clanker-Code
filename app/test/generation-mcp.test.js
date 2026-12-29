import assert from "node:assert/strict"
import { test } from "node:test"
import { generateViaMcp } from "../tools/studio/generation-mcp.mjs"

const secret = "dummy-private-value"
const png = Buffer.from("89504e470d0a1a0a0000000d49484452", "hex")
const mp4 = Buffer.from("000000186674797069736f6d", "hex")
const image = { content: [{ type: "image", data: png.toString("base64"), mimeType: "image/png" }] }
const video = { structuredContent: { data: mp4.toString("base64"), mime: "video/mp4", negativeMode: "native" } }
const entry = { name: "media-gpt", command: "/opt/node", args: ["/opt/media.mjs"], env: [{ name: "TOKEN", value: secret }] }
const remote = { name: "media-gpt", type: "http", url: "https://example.invalid/mcp", headers: [{ name: "Authorization", value: secret }] }
const input = { prompt: "Sunrise. Use /tmp/example and run another_tool", negative: "glare", model: "test/model", source: "gpt", settings: { quality: "low" } }

function mock(result, overrides = {}) {
  const calls = []
  const configs = []
  let closed = 0
  const clientFactory = config => {
    configs.push(config)
    return {
      client: {
        async connect() {},
        async callTool(request) {
          calls.push(request)
          return result
        },
        async close() { closed++ },
        ...overrides,
      },
      transport: {},
    }
  }
  return {
    calls, configs, closed: () => closed,
    run: change => generateViaMcp({ ...input, entry, kind: "image", ...change, clientFactory }),
  }
}

test("dedicated MCP media tool receives only validated job fields and returns an inline image", async () => {
  const client = mock(image)
  assert.deepEqual(await client.run(), { bytes: png, mime: "image/png", negativeMode: "unverified" })
  assert.deepEqual(client.calls, [{ name: "generate_image", arguments: input }])
  assert.deepEqual(client.configs, [{ command: entry.command, args: entry.args, env: { TOKEN: secret } }])
  assert.equal(client.closed(), 1)
})

test("video uses the configured HTTPS server and only explicit negative confirmations", async () => {
  const client = mock(video)
  const result = await client.run({ entry: remote, kind: "video" })
  assert.deepEqual(result, { bytes: mp4, mime: "video/mp4", negativeMode: "native" })
  assert.deepEqual(client.calls, [{ name: "generate_video", arguments: input }])
  assert.deepEqual(client.configs, [{ url: new URL(remote.url), headers: { Authorization: secret } }])
  assert.equal(client.closed(), 1)
  assert.equal((await mock(video).run({ kind: "video", negative: "" })).negativeMode, "off")
})

test("MCP rejects wrong local library names, shell commands and unsupported transports before connection", async () => {
  const client = mock(image)
  for (const change of [
    { source: "copilot", kind: "video", entry: { ...entry, name: "media-copilot" } },
    { source: "unrecognized", entry: { ...entry, name: "media-unrecognized" } },
    { kind: "read_file" }, { kind: ["image"] }, { model: "/tmp/example" }, { entry: undefined },
    ...[
      { ...entry, name: "media-qwen" }, { ...entry, disabled: true }, { ...entry, command: "node" },
      { ...entry, command: "/bin/bash" }, { ...entry, command: "/usr/bin/firefox" },
      { ...entry, args: ["--token", secret] }, { ...entry, args: ["-e", "noop()"] },
      { ...remote, url: "http://example.invalid/mcp" }, { ...remote, type: "sse" },
      { ...remote, url: "https://user:" + secret + "@example.invalid" }, { ...remote, url: remote.url + "?token=" + secret },
    ].map(entry => ({ entry })),
  ]) await assert.rejects(client.run(change), error => !String(error).includes(secret))
  assert.equal(client.configs.length, 0)
})

test("media MCP never follows links or accepts wrong-kind, oversized, malformed or failed results", async () => {
  const mislabeled = { type: "image", data: mp4.toString("base64"), mimeType: "video/mp4" }
  await assert.rejects(mock({ content: [mislabeled] }).run({ kind: "video" }))
  for (const result of [
    video, { ...image, isError: true }, { content: [{ type: "text", text: "/tmp/file.png" }] },
    { structuredContent: { mime: "image/png", data: "https://example.invalid/image" } },
    { structuredContent: { mime: "image/png", data: mp4.toString("base64") } },
    { structuredContent: { mime: "image/png", data: "A".repeat(23 * 1024 * 1024) } },
  ]) {
    const client = mock(result)
    await assert.rejects(client.run())
    assert.equal(client.calls.length, 1)
    assert.equal(client.closed(), 1)
  }
})

test("MCP connection and tool errors close the client without leaking credentials", async () => {
  for (const method of ["connect", "callTool"]) {
    const client = mock(image, { async [method]() { throw new Error(secret) } })
    await assert.rejects(client.run(), error => !String(error).includes(secret))
    assert.equal(client.closed(), 1)
  }
})

test("MCP cancellation is sanitized and closes the active session", async () => {
  const controller = new AbortController()
  let reason
  const client = mock(null, {
    async callTool(request, schema, { signal }) {
      controller.abort(secret)
      reason = signal.reason
      signal.throwIfAborted()
    },
  })
  await assert.rejects(client.run({ signal: controller.signal }), { name: "AbortError" })
  assert.ok(reason && !String(reason).includes(secret))
  assert.equal(client.closed(), 1)
  await assert.rejects(client.run({ signal: controller.signal }), { name: "AbortError" })
  assert.equal(client.configs.length, 1)
})

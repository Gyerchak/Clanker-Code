// Optional adapter test. No credentials, account, gateway or microphone.
import test from "node:test"
import assert from "node:assert/strict"
import OpusScript from "opusscript"
import { messageOptions, wav, serve } from "./discord.mjs"

import { EventEmitter } from "node:events"
import { Events } from "discord.js"
import { validate, createSession } from "./core.mjs"

test("Discord replies suppress mass mentions and embeds and fit one message", () => {
  const options = messageOptions("@everyone " + "x".repeat(3000))
  assert.deepEqual(options.allowedMentions, { parse: [], repliedUser: false })
  assert.deepEqual(options.flags, ["SuppressEmbeds"])
  assert.equal(options.content.length, 1800)
})

test("one synthetic stereo Opus frame becomes a 48 kHz PCM WAV", () => {
  const codec = new OpusScript(48000, 2, OpusScript.Application.VOIP)
  try {
    const pcm = Buffer.alloc(960 * 2 * 2)
    const result = wav(codec.decode(codec.encode(pcm, 960)))
    assert.equal(result.subarray(0, 4).toString(), "RIFF")
    assert.equal(result.readUInt32LE(24), 48000)
    assert.equal(result.readUInt32LE(40), pcm.length)
    assert.equal(result.length, 44 + pcm.length)
  } finally { codec.delete() }
})

test("gateway events pass through the allowlist and trigger before the chat model", async () => {
  const id = "12345678901234567"
  const controller = new AbortController()
  const s = validate({ guilds: [id], channels: [id], users: [id] }, "discord")
  const calls = [], output = []
  const session = createSession(s, undefined, async (role, instructions, input) => {
    calls.push({ role, input })
    return "Hello"
  })
  const client = new EventEmitter()
  client.user = { id: "123" }
  const channel = { guildId: id, isSendable: () => true, send: options => output.push(options) }
  client.channels = { cache: new Map([[id, channel]]) }
  await serve(client, s, session, { signal: controller.signal, appActive: () => false, status() {} })
  const msg = { guildId: id, channelId: id, author: { id }, content: "<@123> hi" }
  for (const patch of [{ guildId: null }, { content: "hi" }, { author: { id, bot: true } }, { channelId: "other" },
    { webhookId: "hook" }, { author: { id: "other" } }, {}]) client.emit(Events.MessageCreate, { ...msg, ...patch })
  await new Promise(resolve => setImmediate(resolve))
  assert.deepEqual(calls, [{ role: s.chat, input: "hi" }])
  assert.deepEqual(output, [messageOptions("Hello")])
  controller.abort()
})

import { Client, Events, Options, GatewayIntentBits as Intent, ChannelType } from "discord.js"
import { AudioPlayerStatus, createAudioPlayer, createAudioResource, EndBehaviorType, entersState,
  joinVoiceChannel, VoiceConnectionStatus } from "@discordjs/voice"
import OpusScript from "opusscript"
import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { once } from "node:events"
import { accepts, command, secret } from "./core.mjs"

export function messageOptions(content) {
  return { content: content.slice(0, 1800), allowedMentions: { parse: [], repliedUser: false }, flags: ["SuppressEmbeds"] }
}

// Discord Opus is 48 kHz. Keep only a single short utterance at a time.
export function wav(pcm) {
  const head = Buffer.alloc(44)
  head.write("RIFF")
  head.writeUInt32LE(36 + pcm.length, 4)
  head.write("WAVEfmt ", 8)
  head.writeUInt32LE(16, 16)
  head.writeUInt16LE(1, 20)
  head.writeUInt16LE(2, 22)
  head.writeUInt32LE(48000, 24)
  head.writeUInt32LE(192000, 28)
  head.writeUInt16LE(4, 32)
  head.writeUInt16LE(16, 34)
  head.write("data", 36)
  head.writeUInt32LE(pcm.length, 40)
  return Buffer.concat([head, pcm])
}

async function hear(receiver, user, transcribe, signal) {
  const stream = receiver.subscribe(user, { end: { behavior: EndBehaviorType.AfterSilence, duration: 900 } })
  const decoder = new OpusScript(48000, 2, OpusScript.Application.VOIP)
  const chunks = []
  const stop = () => stream.destroy()
  const timer = setTimeout(stop, 16000)
  signal.addEventListener("abort", stop, { once: true })
  try {
    let length = 0
    for await (const packet of stream) {
      const pcm = decoder.decode(packet)
      length += pcm.length
      if (length > 15 * 192000) break
      chunks.push(Buffer.from(pcm))
    }
    signal.throwIfAborted()
    if (!chunks.length) return ""
    const dir = mkdtempSync(join(tmpdir(), "clanker-listen-"))
    try {
      const file = join(dir, "speech.wav")
      writeFileSync(file, wav(Buffer.concat(chunks)), { mode: 0o600 })
      return await transcribe(file)
    } finally { rmSync(dir, { recursive: true, force: true }) }
  } finally {
    clearTimeout(timer)
    signal.removeEventListener("abort", stop)
    stream.destroy()
    decoder.delete()
  }
}

export async function connectDiscord(s, session, { signal, fail, status, appActive, synthesize, transcribe }) {
  signal.throwIfAborted()
  const token = secret("discord.token")
  const voice = s.speak || s.listen
  const intents = [Intent.Guilds, Intent.GuildMessages]
  if (s.trigger !== "mention") intents.push(Intent.MessageContent)
  if (voice) intents.push(Intent.GuildVoiceStates)
  const client = new Client({ intents, makeCache: Options.cacheWithLimits({ ...Options.DefaultMakeCacheSettings, MessageManager: 0 }) })
  signal.addEventListener("abort", () => { void client.destroy().catch(() => {}) }, { once: true })
  client.on(Events.Error, () => fail("Discord connection error"))
  client.on(Events.Invalidated, () => fail("Discord session expired"))
  const ready = once(client, Events.ClientReady, { signal: AbortSignal.any([signal, AbortSignal.timeout(30000)]) })
  await Promise.all([ready, client.login(token)])
  return serve(client, s, session, { signal, fail, status, appActive, synthesize, transcribe })
}

export async function serve(client, s, session, { signal, fail, status, appActive, synthesize, transcribe }) {
  signal.throwIfAborted()
  let connection, player, detach
  signal.addEventListener("abort", () => {
    detach?.()
    player?.stop(true)
    if (connection && connection.state.status !== VoiceConnectionStatus.Destroyed) connection.destroy()
  }, { once: true })
  const channel = channelId => {
    const target = client.channels.cache.get(channelId)
    if (!target?.isSendable() || !s.guilds.includes(target.guildId)) throw Error("Unavailable channel")
    return target
  }
  for (const id of s.channels) channel(id)
  let busy = false
  let next = 0
  async function handle(event, read) {
    if (!accepts(s, event) || busy || signal.aborted || Date.now() < next) return
    busy = true
    next = Date.now() + 2000
    try {
      if (read) event.text = await read()
      signal.throwIfAborted()
      const reply = await session.reply(event, appActive(), signal)
      signal.throwIfAborted()
      if (!reply) return
      const speak = s.speak && event.channel === s.voiceChannel
      if (!event.voice || !speak) await channel(event.channel).send(messageOptions(reply))
      signal.throwIfAborted()
      if (speak) {
        const path = await synthesize(reply.slice(0, 360))
        try {
          signal.throwIfAborted()
          player.play(createAudioResource(path))
          await entersState(player, AudioPlayerStatus.Idle, 90000)
        } finally { rmSync(path, { force: true }) }
      }
      status("Ready · replied")
    } catch { if (!signal.aborted) status("Turn failed · check model, permissions and voice") }
    finally { busy = false }
  }
  if (s.speak || s.listen) {
    const target = channel(s.voiceChannel)
    if (target.type !== ChannelType.GuildVoice) throw Error("Select an ordinary voice channel")
    connection = joinVoiceChannel({ channelId: target.id, guildId: target.guildId, adapterCreator: target.guild.voiceAdapterCreator,
      selfDeaf: !s.listen, selfMute: !s.speak })
    connection.on("error", () => fail("Discord voice error"))
    connection.on(VoiceConnectionStatus.Disconnected, () => fail("Voice disconnected"))
    client.on(Events.VoiceStateUpdate, (_, state) => {
      if (state.id === client.user?.id && state.channelId !== target.id) fail("Bot moved out of the selected voice channel")
    })
    await entersState(connection, VoiceConnectionStatus.Ready, 30000)
    signal.throwIfAborted()
    if (s.speak) {
      player = createAudioPlayer()
      player.on("error", () => fail("Voice playback failed"))
      connection.subscribe(player)
    }
    if (s.listen) connection.receiver.speaking.on("start", user => {
      if (user === client.user?.id || !s.users.includes(user) || target.guild.voiceStates.cache.get(user)?.channelId !== target.id) return
      void handle({ guild: target.guildId, channel: target.id, user, voice: true },
        () => hear(connection.receiver, user, transcribe, signal))
    })
  }
  detach = session.attach((text, id) => {
    if (!signal.aborted && s.channels.includes(id)) return channel(id).send(messageOptions(text))
  })
  client.on(Events.MessageCreate, message => {
    if (signal.aborted || !message.guildId || message.author.bot || message.webhookId || message.system) return
    const text = command(s, message.content, client.user.id)
    if (text) void handle({ guild: message.guildId, channel: message.channelId, user: message.author.id, text })
  })
  status("Ready")
}

// Native slash commands always have their own queue boundaries. This policy
// applies only to messages a person submits from a composer or dictation.
export const followupModes = [
  { value: "queue", title: "Queue in order", description: "Send waiting prompts after this turn, in order." },
  { value: "steer", title: "Steer mid-turn", description: "Add text to ongoing work. Queue if unavailable." },
  { value: "hold", title: "Hold for later", description: "Keep locally until your next idle send or explicit release." },
]

export function followupMode(value) {
  return followupModes.find((mode) => mode.value === value) ?? followupModes[0]
}

// This is a local delivery choice, independent of steering and holding.
export function batchTogether(engine, policy) {
  return policy === "organized" || policy === "all" || (policy !== "one" && !!engine && engine !== "codex" && engine !== "claude")
}

// Number only actual groups. Single prompts and commands stay byte-for-byte intact.
export function queuedText(items, policy) {
  const number = policy === "organized" && items.length > 1
  return items.map(({text}, i) => number ? `${i + 1}. ${text}` : text).join("\n\n")
}

// Local timers and the Claude SDK enter send() with a single payload.
export function combineQueued(items, policy) {
  const voiceNotes = items.flatMap(item => item.voiceNotes ?? [])
  return {
    ...(voiceNotes.length ? {voiceNotes} : {}),
    text: queuedText(items, policy),
    images: items.flatMap(item => item.images ?? []),
    attachments: items.flatMap(item => item.attachments ?? []),
    pastes: items.flatMap(item => item.pastes ?? []),
  }
}

export const sdkCommand = text => /^\/[\w-]+(?:\s|$)/.test(text)

// A held note can join the next manual send. A slash command, including
// /compact, must run alone. Other ACP adapters retain their batching policy.
export function nextPromptBatch(queue, engine, isCommand, batch) {
  if (!queue.length) return { native: false, count: 0 }
  const command = item => !item.merged && isCommand(item.text)
  if (command(queue[0])) return { native: true, count: 1 }
  // An explicit Send now stays separate, even after a subsequent reorder.
  // A voice clip needs an identifiable turn when the provider replays text.
  const separate = item => item.solo || (item.extra ?? item).voiceNotes?.length
  if (separate(queue[0])) return { native: false, count: 1 }
  const boundary = item => separate(item) || command(item)
  if (!batchTogether(engine, batch)) {
    const manual = queue.findIndex(item => !item.merged || separate(item))
    if (manual < 0) return { native: false, count: queue.length }
    return { native: false, count: boundary(queue[manual]) ? manual : manual + 1 }
  }
  const end = queue.findIndex(boundary)
  return { native: false, count: end < 0 ? queue.length : end }
}

export function supportsSteering(hello) {
  // Older extensions can silently start another turn when the original
  // ends. Only enable the verified no-fallback protocol on Codex ACP 2.x.
  const info = hello?.agentInfo
  const version = /^2\.(\d+)\.(\d+)$/.exec(info?.version ?? "")
  return info?.name === "@agentclientprotocol/codex-acp" && hello?._meta?.steering?.supported === true &&
    !!version && (+version[1] > 16 || (+version[1] === 16 && +version[2] >= 1))
}

export function waitingSteerReason({engine, supported, active, admitting, pending, busy, text, images, attachments}) {
  if (engine !== "codex" || !supported) return "This adapter cannot insert prompts into a running turn."
  if (images?.length || attachments?.length) return "This prompt has files. Mid-turn steering accepts text only."
  if (!text?.trim() || text.trimStart().startsWith("/")) return "Commands need a separate turn."
  if (pending) return "Waiting for Codex to confirm another steering request."
  if (!active || admitting) return "Codex has no active turn accepting prompts."
  if (busy) return "Wait for the current command or session change to finish."
}

export async function steerText(session, text) {
  if (!session?.steering || session.harness !== "codex") return "queue"
  try {
    const result = await session.client.request("_session/steering", {
      sessionId: session.id,
      prompt: [{ type: "text", text }],
      _meta: { steering: { idleBehavior: "promptRequired" } },
    }, 30_000)
    if (result?.outcome === "injected") return "steered"
    if (result?.outcome === "promptRequired") return "queue"
  } catch (error) {
    // Unknown method / invalid parameters are refusals before delivery.
    if (error?.notSent || [-32601, -32602].includes(error?.code)) return "queue"
  }
  // Losing an acknowledgement must never cause automatic replay.
  return "unknown"
}

export const followupNotes = {
  paused: "Paused · waiting for Resume",
  scheduled: "SCHEDULED",
  hold: "HELD · joins your next idle Codex message",
  steering: "STEERING · awaiting Codex",
  steered: "STEERED · current turn",
  unknown: "DELIVERY UNCERTAIN · copy to resend",
  incomplete: "NOT SENT · copy and reattach missing files",
}

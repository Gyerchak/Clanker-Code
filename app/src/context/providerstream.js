import { randomUUID } from "node:crypto"

// Some compatible servers ignore stream:true or send the wrong content type.
export async function* events(response, stream = true) {
  if (!stream) {
    yield await response.json()
    return
  }
  let buffer = ""
  let json = false
  let data = []
  for await (const chunk of response.body.pipeThrough(new TextDecoderStream())) {
    buffer += chunk
    if (!json && buffer.trimStart().startsWith("{")) json = true
    if (json) continue
    let index
    while ((index = buffer.indexOf("\n")) >= 0) {
      const line = buffer.slice(0, index).trimEnd()
      buffer = buffer.slice(index + 1)
      if (line.startsWith("data:")) data.push(line.slice(5).trimStart())
      if (line || !data.length) continue
      const value = data.join("\n")
      data = []
      if (value === "[DONE]") return
      if (value) yield JSON.parse(value)
    }
  }
  if (json) yield JSON.parse(buffer)
  else {
    if (buffer.startsWith("data:")) data.push(buffer.slice(5).trim())
    const value = data.join("\n")
    if (value && value !== "[DONE]") yield JSON.parse(value)
  }
}

const FINISH = { stop: "end_turn", length: "max_tokens", tool_calls: "tool_use", function_call: "tool_use", content_filter: "refusal" }
const GEMINI_FINISH = {
  STOP: "end_turn",
  MAX_TOKENS: "max_tokens",
  SAFETY: "refusal",
  RECITATION: "refusal",
  BLOCKLIST: "refusal",
  PROHIBITED_CONTENT: "refusal",
  SPII: "refusal",
  IMAGE_SAFETY: "refusal",
  MALFORMED_FUNCTION_CALL: "end_turn",
}

export function chatChunk(chunk, out) {
  if (chunk.usage) {
    out.usage.input_tokens = chunk.usage.prompt_tokens ?? out.usage.input_tokens
    out.usage.output_tokens = chunk.usage.completion_tokens ?? out.usage.output_tokens
    const cached = chunk.usage.prompt_tokens_details?.cached_tokens
    if (typeof cached === "number" && cached > 0) out.usage.cache_read_input_tokens = cached
  }
  const choice = chunk.choices?.[0]
  if (!choice) return
  const delta = choice.delta ?? choice.message ?? {}
  const deltaSig = delta.extra_content?.google?.thought_signature
  const thought = delta.reasoning_content ?? delta.reasoning ?? ""
  out.thinking(thought, thought && deltaSig ? { signature: deltaSig } : undefined)
  out.text(delta.content ?? delta.refusal ?? "", undefined, !thought ? deltaSig : undefined)
  for (const [i, call] of (delta.tool_calls ?? []).entries()) {
    const key = String(call.index ?? i)
    const sig = call.extra_content?.google?.thought_signature
    if (call.id || call.function?.name || sig) out.tool(key, call.id, call.function?.name ?? "", sig)
    out.toolArguments(key, call.function?.arguments ?? "")
  }
  if (choice.finish_reason || choice.message) out.stopReason = FINISH[choice.finish_reason] ?? "end_turn"
}

export function geminiChunk(chunk, out) {
  if (chunk.usageMetadata) {
    const usage = chunk.usageMetadata
    if (typeof usage.promptTokenCount === "number") out.usage.input_tokens = usage.promptTokenCount
    if (typeof usage.candidatesTokenCount === "number" || typeof usage.thoughtsTokenCount === "number") {
      out.usage.output_tokens = (usage.candidatesTokenCount ?? 0) + (usage.thoughtsTokenCount ?? 0)
    }
    if (typeof usage.cachedContentTokenCount === "number" && usage.cachedContentTokenCount > 0) {
      out.usage.cache_read_input_tokens = usage.cachedContentTokenCount
    }
  }
  const candidate = chunk.candidates?.[0]
  if (!candidate) {
    if (chunk.promptFeedback?.blockReason) out.stopReason = "refusal"
    return
  }
  for (const part of candidate.content?.parts ?? []) {
    if (!part || typeof part !== "object") continue
    const sig = part.thoughtSignature
    if (part.thought) {
      out.thinking(part.text ?? "", sig ? { signature: sig } : undefined)
    } else if (part.functionCall) {
      const id = part.functionCall.id || `toolu_${randomUUID().replace(/-/g, "")}`
      const key = part.functionCall.id || `gfc_${randomUUID()}`
      out.tool(key, id, part.functionCall.name ?? "", sig)
      out.toolArguments(key, part.functionCall.args ?? {})
    } else if (part.text !== undefined || sig) {
      out.text(part.text ?? "", undefined, sig)
    }
  }
  if (candidate.finishReason) out.stopReason = GEMINI_FINISH[candidate.finishReason] ?? "end_turn"
}

function responseItem(item, out) {
  if (item.type === "reasoning") out.thinking((item.summary ?? []).map(part => part.text).join("\n"), item)
  else if (item.type === "message") out.text((item.content ?? []).map(part => part.text ?? part.refusal ?? "").join(""), item.id)
  else if (item.type === "function_call") {
    const key = item.id ?? item.call_id
    out.tool(key, item.call_id, item.name)
    out.toolArguments(key, item.arguments ?? "")
  }
}

export function responsesChunk(event, out) {
  switch (event.type) {
    case "response.output_text.delta":
    case "response.refusal.delta":
      out.text(event.delta, event.item_id)
      break
    case "response.reasoning_summary_text.delta":
    case "response.reasoning_text.delta":
      out.thinking(event.delta, undefined, event.item_id)
      break
    case "response.output_item.added":
      if (event.item?.type === "function_call") responseItem(event.item, out)
      break
    case "response.function_call_arguments.delta":
      out.toolArguments(event.item_id, event.delta)
      break
    case "response.function_call_arguments.done":
      out.completeArguments?.(event.item_id, event.arguments)
      break
    case "response.output_item.done":
      out.completeItem?.(event.item)
      break
    case "response.completed":
    case "response.incomplete":
    case undefined: {
      const result = event.response ?? event
      if (!event.type && !result.output) return
      for (const item of result.output ?? []) {
        if (!event.type) responseItem(item, out)
        else out.completeItem?.(item)
      }
      Object.assign(out.usage, result.usage)
      out.stopReason = "end_turn"
      if (result.status === "incomplete" || event.type === "response.incomplete")
        out.stopReason = result.incomplete_details?.reason === "content_filter" ? "refusal" : "max_tokens"
    }
  }
}

function anthropicChunk(event, out) {
  switch (event.type) {
    case "message":
    case "message_start": {
      const message = event.message ?? event
      Object.assign(out.usage, message.usage)
      for (const block of message.content ?? []) out.add(block)
      out.stopReason = message.stop_reason
      break
    }
    case "content_block_start":
      out.add(event.content_block)
      break
    case "content_block_delta": {
      const block = out.content[event.index]
      const delta = event.delta
      if (delta.type === "text_delta") {
        block.text += delta.text
        out.onText?.(delta.text)
      } else if (delta.type === "thinking_delta") {
        block.thinking += delta.thinking
        out.onThought?.(delta.thinking)
      } else if (delta.type === "signature_delta") block.signature = (block.signature ?? "") + delta.signature
      else if (delta.type === "input_json_delta") out.toolArguments(block.id, delta.partial_json)
      break
    }
    case "message_delta":
      Object.assign(out.usage, event.usage)
      out.stopReason = event.delta.stop_reason
      break
  }
}

// The proxy writes sequential SSE blocks. Native turns can retain all calls by
// their wire ID or index, since providers may interleave argument fragments.
class Turn {
  content = []
  usage = { input_tokens: 0, output_tokens: 0 }
  calls = new Map()
  items = new Map()
  unkeyed = new Map()

  add(block) {
    this.content.push(block)
    if (block.type === "tool_use") this.calls.set(block.id, block)
    if (block.text) this.onText?.(block.text)
    if (block.thinking) this.onThought?.(block.thinking)
  }

  part(type, id) {
    if (id && this.items.has(id)) return this.items.get(id)
    if (!id && this.content.at(-1)?.type === type) return this.content.at(-1)
    const block = { type, [type]: "" }
    this.content.push(block)
    if (id) this.items.set(id, block)
    else this.unkeyed.set(type, block)
    return block
  }

  text(text, id, signature) {
    if (!text && !signature) return
    const block = this.part("text", id)
    if (text) {
      block.text += text
      this.onText?.(text)
    }
    if (signature) block.thoughtSignature = signature
  }

  thinking(text, item, id = item?.id) {
    if (!text && !item?.encrypted_content && !item?.signature) return
    const block = this.part("thinking", id)
    block.thinking += text
    if (item?.encrypted_content) block.reasoning = item
    if (item?.signature) block.signature = item.signature
    if (text) this.onThought?.(text)
  }

  tool(key, id, name, signature) {
    let block = this.calls.get(key)
    if (!block) {
      block = { type: "tool_use", id: id || `toolu_${randomUUID()}`, name, input: {} }
      this.content.push(block)
      this.calls.set(key, block)
    } else {
      if (id) block.id = id
      if (name && name !== block.name) block.name += name
    }
    if (signature) block.thoughtSignature = signature
  }

  toolArguments(key, json) {
    if (!json) return
    const block = this.calls.get(key)
    if (typeof json === "object") block.input = json
    else block.partial = (block.partial ?? "") + json
  }

  completeArguments(key, json) {
    if (json) this.calls.get(key).partial = json
  }

  completeItem(item) {
    if (item.type === "function_call") {
      const key = item.id ?? item.call_id
      this.tool(key, item.call_id, item.name)
      this.completeArguments(key, item.arguments)
    } else if (item.type === "reasoning" || item.type === "message") {
      const type = item.type === "reasoning" ? "thinking" : "text"
      const block = this.items.get(item.id) ?? this.unkeyed.get(type)
      if (!block) responseItem(item, this)
      else if (item.encrypted_content) block.reasoning = item
    }
  }

  result() {
    if (!this.stopReason || (this.stopReason === "tool_use" && !this.calls.size)) throw new Error("Incomplete turn")
    for (const block of this.calls.values()) {
      if (block.partial) block.input = JSON.parse(block.partial)
      delete block.partial
      if (!block.name || !block.input || typeof block.input !== "object" || Array.isArray(block.input))
        throw new Error("Invalid tool call")
    }
    if (this.calls.size && this.stopReason === "end_turn") this.stopReason = "tool_use"
    return { content: this.content, usage: this.usage, stop_reason: this.stopReason }
  }
}

export async function readProvider(response, protocol, { signal, onText, onThought }) {
  const consume = protocol === "anthropic" ? anthropicChunk : protocol === "gemini" ? geminiChunk : protocol === "chat" ? chatChunk : responsesChunk
  const out = new Turn()
  out.onText = onText
  out.onThought = onThought
  try {
    for await (const event of events(response)) {
      signal?.throwIfAborted()
      if (event.error || event.response?.error || event.type === "error" || event.type === "response.failed" || event.status === "failed")
        throw new Error("Provider failed")
      consume(event, out)
      if (["message_stop", "response.completed", "response.incomplete"].includes(event.type)) break
    }
    signal?.throwIfAborted()
    return out.result()
  } catch {
    // Network exceptions and malformed JSON can include a URL, credentials or prompt fragments.
    signal?.throwIfAborted()
    throw new Error("Provider returned an invalid or incomplete response")
  }
}

// Clanker-Code owns the turn loop. Its in-process adapter uses the same session
// events as external harnesses without spawning a CLI or a local API server.
import { randomUUID } from "node:crypto"
import { realpath } from "node:fs/promises"
import { z } from "zod"
import { isReaVideo } from "../../tools/rea-animation/formats.js"
import { reaAfterRead } from "./rea-policy.js"
import { resolveFile, workspaceTools } from "./clankerworkspace.js"
import { ClankerMcp } from "./clankermcp.js"
import { config } from "./config"
import { geminiMaxOutputTokens } from "./geminidefaults.js"
import { directProvider } from "./providers"
import { streamProvider } from "./proxy"
import { appVersion } from "./version"
import { openAIRecordedInput } from "./voiceprompt.js"
import { readConversation } from "./conversations"

function previousTurns(rows) {
  const messages = []
  let pending = []
  for (const row of rows ?? []) {
    if (row.unsent || row.queued || row.repeat || row.fromChain) continue
    if (row.type === "user" && row.text?.trim()) pending.push(row.text)
    if (row.type !== "assistant") continue
    const text = row.parts.filter(p => p.type === "text").map(p => p.text).join("\n\n")
    if (!row.interrupted && !row.error && text.trim() && pending.length)
      messages.push({ role: "user", content: pending.join("\n\n") }, { role: "assistant", content: text })
    pending = []
  }
  return messages
}

function promptBlocks(prompt) {
  return prompt.flatMap(block => {
    if (block.type === "text") return [{ type: "text", text: block.text }]
    if (block.type === "image") return [{ type: "image", source: { type: "base64", media_type: block.mimeType, data: block.data } }]
    if (block.type === "audio" && block.mimeType === "audio/wav")
      return [{ type:"audio", source:{type:"base64",media_type:"audio/wav",data:block.data} }]
    if (block.type === "resource_link") return [{ type: "text", text: "[" + block.name + "] " + block.uri }]
    return []
  })
}

function localTool(tool) {
  const schema = z.object(tool.schema)
  const { $schema, ...input_schema } = z.toJSONSchema(schema, { io: "input" })
  return {
    name: tool.name, kind: "other", description: tool.description, input_schema,
    async run(input, extra) {
      const result = await tool.run(schema.parse(input), extra)
      const text = result.content?.map(b => b.text).filter(Boolean).join("\n") ?? ""
      if (result.isError) throw new Error(text)
      return text
    },
  }
}

export class ClankerClient {
  constructor(cwd, handlers, options) {
    this.cwd = cwd
    this.handlers = handlers
    this.options = options
    this.model = options.model
    this.workspace = workspaceTools(cwd)
    this.tools = options.tools.map(localTool)
    this.mcp = new ClankerMcp()
    this.messages = []
  }

  mcpStatus() {
    return this.mcp.statuses()
  }

  async request(method, params) {
    switch (method) {
      case "initialize":
        return { agentInfo: { name: "Clanker-Code", version: appVersion() },
          agentCapabilities: { sessionCapabilities: { resume: {} }, promptCapabilities: { image: true }, mcpCapabilities: { http: true, sse: true } } }
      case "session/new":
      case "session/resume":
        this.id = params.sessionId ?? randomUUID()
        if (params.sessionId) this.messages = previousTurns(readConversation(this.id, this.cwd))
        if (Array.isArray(params.mcpServers)) await this.mcp.connect(params.mcpServers, { cwd: this.cwd })
        if (this.closed) throw Error("Session closed.")
        return { sessionId: this.id }
      case "session/set_config_option":
        if (this.active) throw new Error("Wait for this reply to finish before changing models.")
        if (params.configId !== "model") throw new Error("Unknown Clanker-Code setting")
        this.model = params.value
        return {}
      case "session/prompt":
        if (this.active || this.closed || params.sessionId !== this.id) throw new Error("Clanker-Code session is unavailable.")
        return this.reply(params.prompt)
      default: throw new Error("Unsupported Clanker-Code operation")
    }
  }

  notify(method) {
    if (method === "session/cancel") this.active?.abort()
  }

  close() {
    this.closed = true
    this.active?.abort()
    void this.mcp.close()
  }

  update(sessionUpdate, fields) {
    if (!this.closed) this.handlers.update(this.id, { sessionUpdate, ...fields })
  }

  availableTools() {
    const mode = this.options.mode()
    if (mode === "chat") return []
    const workspace = this.workspace.filter(tool => mode !== "plan" || ["read", "search"].includes(tool.kind))
    const mcpTools = this.mcp.tools().filter(tool => mode !== "plan" || tool.readOnly)
    return [...workspace, ...this.tools.filter(t => this.options.enabled(t.name) && (mode !== "plan" || t.name !== "memory_save")), ...mcpTools]
  }

  async execute(block, tools, signal, afterRead) {
    signal.throwIfAborted()
    // Read is text-only. Route video reads through the enabled tool's own
    // permission check and retain the original call ID for the provider.
    if (block.name === "Read" && isReaVideo(block.input?.file_path) && tools.some(t => t.name === "rea_animation_inspect"))
      block = { id:block.id, name:"rea_animation_inspect", input:{file:block.input.file_path} }
    const tool = tools.find(t => t.name === block.name)
    const toolCallId = randomUUID() // provider IDs can be reused on the next turn
    const call = { toolCallId, kind: tool?.kind ?? "other", name: block.name, title: block.name, rawInput: block.input }
    this.update("tool_call", { ...call, status: "pending" })
    let output, failed = false
    try {
      if (!tool || !this.availableTools().includes(tool)) throw new Error("Tool unavailable in the current mode.")
      // The local preview tool checks its plan and requests Bash approval itself,
      // just as it does through the ACP and Claude bridges.
      const inlineApproval = tool.name === "server_start" && this.tools.includes(tool)
      const decision = inlineApproval ? undefined : await this.options.permission(tool, block.input, toolCallId, signal)
      signal.throwIfAborted()
      if (!inlineApproval && decision?.behavior !== "allow") throw new Error(decision?.message || "Permission denied")
      if (!this.availableTools().includes(tool)) throw new Error("The tool was disabled while waiting for permission.")
      this.update("tool_call_update", { toolCallId, status: "in_progress" })
      const input = decision?.updatedInput ?? block.input
      if (block.name === "rea_animation_inspect" || block.name === "rea_inspect")
        await resolveFile(await realpath(this.cwd), input.file, signal)
      output = await tool.run(input, { signal })
      if (afterRead && tools.some(t => t.name === "rea_inspect")) {
        const report = await afterRead(block.name, input, args =>
          this.execute({ id: randomUUID(), name: "rea_inspect", input: args }, tools, signal))
        if (report) output = report + "\n\n" + output
      }
    } catch (error) {
      failed = true
      output = signal.aborted ? "Interrupted" : String(error.message || "Tool failed").slice(0, 2048)
      if (block.name === "rea_inspect" && afterRead && !signal.aborted)
        await afterRead(block.name, block.input, undefined, output)
    }
    this.update("tool_call_update", { toolCallId, status: failed ? "failed" : "completed",
      content: [{ type: "content", content: { type: "text", text: output } }] })
    signal.throwIfAborted()
    return { type: "tool_result", tool_use_id: block.id, content: output, is_error: failed }
  }

  async reply(prompt) {
    this.active = new AbortController()
    const { signal } = this.active
    try {
      const { model, upstream } = await directProvider(this.model, this.id, this.options.effort(), signal)
      signal.throwIfAborted()
      const current = promptBlocks(prompt)
      if (upstream.protocol === "responses" && openAIRecordedInput(model)) upstream.protocol = "chat"
      if (current.some(block=>block.type==="audio") && !["chat","gemini"].includes(upstream.protocol))
        throw Error("The selected provider does not accept WAV prompts.")
      const messages = [...this.messages, { role: "user", content: current }]
      const answers = []
      const usage = { inputTokens: 0, outputTokens: 0 }
      const system = this.options.instructions()
      const seen = new Set()
      const afterRead = reaAfterRead(this.cwd, this.options.reaSettings)
      // Only a tool request can trigger another inference. Bound runaway
      // local models and never repeat a tool call on transport failure.
      for (let round = 0; round < 20; round++) {
        const tools = this.availableTools()
        const body = { model, system, messages, max_tokens: geminiMaxOutputTokens(this.model, 8192, config.geminiDefaults),
          ...(tools.length && { tools: tools.map(({ name, description, input_schema }) => ({ name, description, input_schema })) }) }
        const messageId = randomUUID()
        const chunk = (event, text) => this.update(event, { messageId, content: { type: "text", text } })
        const result = await streamProvider({ ...upstream, webAccess: this.options.web?.() === true }, body, {
          signal, onText: text => chunk("agent_message_chunk", text), onThought: text => chunk("agent_thought_chunk", text),
        })
        signal.throwIfAborted()
        const input = result.usage.input_tokens ?? 0, output = result.usage.output_tokens ?? 0
        usage.inputTokens += input
        usage.outputTokens += output
        if (input + output > 0) this.options.recordUsage(this.model, result.usage)
        answers.push(...result.content.filter(b => b.type === "text").map(b => b.text))
        const calls = result.content.filter(b => b.type === "tool_use")
        if (result.stop_reason !== "tool_use" || !calls.length) {
          const answer = answers.join("\n\n")
          if (result.stop_reason === "end_turn") {
            if (!answer.trim()) throw new Error("The provider returned no reply.")
            // A reviewed recording belongs to this turn. Never bill it again on a later prompt.
            this.messages.push({ role: "user", content: current.filter(block=>block.type!=="audio") }, { role: "assistant", content: answer })
          }
          return { stopReason: result.stop_reason, usage }
        }
        if (!tools.length) throw new Error("This model requested a tool. Switch to Build or Plan to use tools.")
        if (calls.length > 16) throw new Error("Too many tool calls in a single response.")
        for (const call of calls) {
          if (!call.id || seen.has(call.id)) throw new Error("Missing or repeated tool call ID.")
          seen.add(call.id)
        }
        messages.push({ role: "assistant", content: result.content })
        const results = []
        for (const call of calls) results.push(await this.execute(call, tools, signal, afterRead))
        messages.push({ role: "user", content: results })
      }
      throw new Error("Clanker-Code stopped after 20 tool rounds. Review the steps before continuing.")
    } catch (error) {
      if (signal.aborted) return { stopReason: "cancelled" }
      throw error
    } finally { this.active = undefined }
  }
}

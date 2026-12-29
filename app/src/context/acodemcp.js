import { createHash } from "node:crypto"
import { log } from "./log.js"
import { appVersion } from "./version.js"

// Built-in MCP client for Clanker-Code's native harness (acode), so models
// connected via /connect (including Google Gemini) can use the same managed
// stdio and HTTP MCP servers as external harnesses.

const safe = value => String(value ?? "").replace(/[^a-zA-Z0-9_-]+/g, "_").replace(/^_+|_+$/g, "") || "tool"

export function mcpToolName(serverName, toolName) {
  const full = `mcp__${safe(serverName)}__${safe(toolName)}`
  if (full.length <= 64) return full
  const suffix = createHash("sha256").update(`${serverName}:${toolName}`).digest("hex").slice(0, 8)
  return full.slice(0, 55) + "_" + suffix
}

export function formatMcpResult(result) {
  if (!result || typeof result !== "object") return ""
  const parts = []
  for (const block of result.content ?? []) {
    if (!block || typeof block !== "object") continue
    if (block.type === "text" && typeof block.text === "string") parts.push(block.text)
    else if (block.type === "resource" && typeof block.resource?.text === "string") parts.push(block.resource.text)
    else if (block.type === "resource_link" && block.uri) parts.push(`[${block.name ?? "resource"}] ${block.uri}`)
    else if (block.type === "image") parts.push(`[image: ${block.mimeType ?? "binary"}]`)
  }
  if (!parts.length && result.structuredContent !== undefined) {
    try { parts.push(JSON.stringify(result.structuredContent, null, 2)) } catch {}
  }
  return parts.join("\n")
}

function pairsToObject(pairs) {
  const out = {}
  for (const pair of pairs ?? []) {
    if (pair && typeof pair.name === "string" && pair.name) out[pair.name] = String(pair.value ?? "")
  }
  return out
}

const withTimeout = (promise, ms, label) =>
  Promise.race([
    promise,
    new Promise((_, reject) => setTimeout(() => reject(new Error(`${label} timed out`)), ms).unref?.()),
  ])

export class AcodeMcp {
  connections = []
  toolList = []
  statusList = []

  tools() {
    return this.toolList
  }

  statuses() {
    return this.statusList.map(row => ({ ...row }))
  }

  async connect(servers, { cwd } = {}) {
    await this.close()
    const list = (servers ?? []).filter(server => server && server.name && server.name !== "acode")
    if (!list.length) return this.statuses()
    const [{ Client }, { StdioClientTransport }, { StreamableHTTPClientTransport }] = await Promise.all([
      import("@modelcontextprotocol/sdk/client/index.js"),
      import("@modelcontextprotocol/sdk/client/stdio.js"),
      import("@modelcontextprotocol/sdk/client/streamableHttp.js"),
    ])
    const version = appVersion()
    await Promise.all(list.map(async server => {
      const client = new Client({ name: "clanker-code", version }, { capabilities: {} })
      let transport
      try {
        if (server.type === "http" && typeof server.url === "string") {
          const headers = pairsToObject(server.headers)
          transport = new StreamableHTTPClientTransport(new URL(server.url), {
            requestInit: Object.keys(headers).length ? { headers } : undefined,
          })
        } else if (typeof server.command === "string" && server.command) {
          const env = { ...process.env, ...pairsToObject(server.env) }
          transport = new StdioClientTransport({
            command: server.command,
            args: Array.isArray(server.args) ? server.args : [],
            env,
            cwd,
            stderr: "pipe",
          })
        } else {
          this.statusList.push({ name: server.name, status: "unsupported" })
          return
        }
        await withTimeout(client.connect(transport), 15_000, `MCP ${server.name}`)
        const listed = await withTimeout(client.listTools(), 15_000, `MCP ${server.name} tools`)
        this.connections.push({ name: server.name, client, transport })
        this.statusList.push({ name: server.name, status: "connected" })
        for (const tool of listed?.tools ?? []) {
          if (!tool?.name) continue
          const readOnly = tool.annotations?.readOnlyHint === true
          this.toolList.push({
            name: mcpToolName(server.name, tool.name),
            kind: readOnly ? "read" : "other",
            mcpServer: server.name,
            readOnly,
            description: `[MCP: ${server.name}] ${tool.description ?? tool.name}`.trim(),
            input_schema: tool.inputSchema && typeof tool.inputSchema === "object"
              ? tool.inputSchema
              : { type: "object", properties: {} },
            async run(input, extra) {
              const result = await client.callTool(
                { name: tool.name, arguments: input ?? {} },
                undefined,
                extra?.signal ? { signal: extra.signal } : undefined,
              )
              const text = formatMcpResult(result)
              if (result?.isError) throw new Error(text || `MCP tool ${tool.name} failed`)
              return text
            },
          })
        }
      } catch (error) {
        log("acode mcp connect failed", server.name, String(error?.message ?? error))
        this.statusList.push({ name: server.name, status: "failed" })
        await client.close().catch(() => {})
        await transport?.close?.().catch(() => {})
      }
    }))
    return this.statuses()
  }

  async close() {
    const existing = this.connections
    this.connections = []
    this.toolList = []
    this.statusList = []
    await Promise.allSettled(existing.map(async ({ client, transport }) => {
      await client.close().catch(() => {})
      await transport?.close?.().catch(() => {})
    }))
  }
}

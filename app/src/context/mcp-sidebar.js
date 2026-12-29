import { activeMcp, mcpLabel, mcpStatus, mcpSummary, validMcpName } from "./mcp-routing.js"

// Only local clients can see individual servers. Never forward a provider's
// raw status, diagnostics, configuration, or an endpoint used as a name.
export function mcpSidebar(servers = [], local = false) {
  if (!local) return undefined
  const { active, failed, total } = mcpSummary(servers)
  const rows = servers.map(server => {
    const status = typeof server.status === "string" && Object.hasOwn(mcpStatus, server.status)
      ? mcpStatus[server.status] : "Unknown"
    return {
      name: validMcpName(server.name) ? mcpLabel(server.name) : "MCP server",
      status,
      tone: activeMcp(server) ? "success" : ["failed", "needs-auth", "missing"].includes(server.status) ? "error" : "muted",
    }
  })
  return { active, failed, total, rows }
}

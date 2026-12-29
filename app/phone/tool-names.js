// Saved calls and older adapters can still use the original server name.
const clankerTool = /^(?:mcp__(?:clanker|acode)__|(?:clanker|acode)(?:\s*[:·]\s*|\.))([\w-]+)(?=\s|$|\()/

export const isClankerToolLabel = (label) => typeof label === "string" && clankerTool.test(label)
export const formatClankerTool = (id) => `Clanker-Code · ${id}`

export function formatToolName(label) {
  return isClankerToolLabel(label) ? label.replace(clankerTool, (_, id) => formatClankerTool(id)) : label
}

export function clankerToolId(part) {
  const name = part.name?.match(clankerTool)?.[1]
  if (name) return name
  // Some ACP adapters report an MCP call as a shell tool with a title and no command.
  if ((part.name === "Bash" || part.shell) && !part.input?.command && !part.input?.cmd)
    return part.title?.match(clankerTool)?.[1]
}

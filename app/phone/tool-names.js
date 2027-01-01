// ACP clients present MCP identifiers with different separators. Match
// compact forms only for known memory actions, never arbitrary substrings.
const clankerTool = /^(?:mcp__(?:clanker|acode)__|(?:clanker|acode)(?:\s*[:·]\s*|\.))([\w-]+)(?=\s|$|\()/i
const compactMemory = /^(?:clanker|acode)(?:__?|\s+)?(memory(?:_(?:list|search|open|close|save))?)(?=\s|$|\()/i

export function clankerLabelId(label) {
  if (typeof label !== "string") return
  return label.match(clankerTool)?.[1] ?? label.match(compactMemory)?.[1]?.toLowerCase()
}

export const isClankerToolLabel = (label) => !!clankerLabelId(label)
export const formatClankerTool = (id) => `Clanker-Code · ${id}`

export function formatToolName(label) {
  const id = clankerLabelId(label)
  return id ? label.replace(clankerTool.test(label) ? clankerTool : compactMemory, () => formatClankerTool(id)) : label
}

export function clankerToolId(part) {
  const name = clankerLabelId(part.name)
  if (name) return name
  // Some ACP adapters report an MCP call as a shell tool with a title and no command.
  if ((part.name === "Bash" || part.shell) && !part.input?.command && !part.input?.cmd)
    return clankerLabelId(part.title)
}

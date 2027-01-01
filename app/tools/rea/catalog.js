import { constants } from "node:fs"
import { open, realpath } from "node:fs/promises"
import { join, resolve } from "node:path"

// The installed inventory is informational. The upstream REA MCP server owns
// the tool definitions and advertises them directly to the connected harness.
export async function installedCatalog(runtime, signal, descriptions = false) {
  const file = join(resolve(runtime.cliPath, "../.."), "dist", "mcp-catalog.json")
  try {
    if (await realpath(file) !== file) return
    const handle = await open(file, constants.O_RDONLY | constants.O_NONBLOCK | (constants.O_NOFOLLOW ?? 0))
    let catalog
    try {
      const info = await handle.stat()
      if (!info.isFile() || info.size > 2 * 1024 * 1024) return
      catalog = JSON.parse(await handle.readFile({encoding:"utf8",signal}))
    } finally { await handle.close() }
    const counts = catalog?.identity?.counts
    if (catalog?.info?.name !== "rea" || catalog.info.version !== runtime.version ||
        !Array.isArray(catalog.tools) || catalog.tools.length !== counts?.mcp_tools || catalog.tools.length > 1000 ||
        !Number.isSafeInteger(counts.cli_commands) || counts.cli_commands < 0 ||
        !Array.isArray(catalog.prompts) || catalog.prompts.length !== counts.mcp_prompts) return
    const families = new Map(), seen = new Set(), entries = []
    for (const tool of catalog.tools) {
      const name = tool?.name, family = catalog.toolFamilies?.[name]
      if (typeof name !== "string" || !/^[a-z][a-z0-9_]{0,99}$/.test(name) ||
          typeof family !== "string" || !/^[a-z][a-z0-9-]{0,47}$/.test(family) || seen.has(name)) return
      families.set(family,(families.get(family) ?? 0)+1)
      seen.add(name)
      const entry = {name, family}
      if (descriptions && typeof tool.description === "string")
        entry.description = tool.description.replace(/[\p{Cc}\p{Cf}]+/gu, " ").trim().slice(0, 1000)
      entries.push(entry)
    }
    const promptList = []
    for (const prompt of catalog.prompts) {
      const name = prompt?.name
      if (typeof name !== "string" || !/^[a-z][a-z0-9_]{0,99}$/.test(name) || promptList.some(row=>row.name===name)) return
      const args = []
      for (const arg of prompt.arguments ?? []) {
        if (typeof arg?.name !== "string" || !/^[a-z][a-z0-9_]{0,99}$/.test(arg.name) ||
            args.some(a => a.name === arg.name) || args.length >= 32) return
        args.push({ name:arg.name, required:arg.required === true, description: typeof arg.description === "string"
          ? arg.description.replace(/[\p{Cc}\p{Cf}]+/gu, " ").trim().slice(0, 500) : "" })
      }
      promptList.push({
        name, arguments:args,
        title: typeof prompt.title === "string" && prompt.title.trim() ? prompt.title.trim().slice(0, 120) : name,
        description: typeof prompt.description === "string"
          ? prompt.description.replace(/[\p{Cc}\p{Cf}]+/gu, " ").trim().slice(0, 300) : "",
      })
    }
    entries.sort((a,b)=>a.family.localeCompare(b.family) || a.name.localeCompare(b.name))
    return {
      tools:entries.length,
      commands:counts.cli_commands,
      prompts:catalog.prompts.length,
      instructions:typeof catalog.instructions === "string" ? catalog.instructions : "",
      families:[...families].map(([name,count])=>({name,count})),
      entries,
      promptList,
    }
  } catch {
    signal?.throwIfAborted()
    // Older, repackaged or minimal installations can still run known checks.
  }
}

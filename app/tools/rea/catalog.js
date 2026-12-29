import { constants } from "node:fs"
import { open, realpath } from "node:fs/promises"
import { join, resolve } from "node:path"
import { checkFor, reaCapabilities } from "./formats.js"

// The installed inventory is a reference. Its contents cannot register tools,
// add commands, change an argument or promote an upstream-only feature.
export async function installedCatalog(runtime, signal) {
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
    const readers = new Set(reaCapabilities().map(({id})=>checkFor(id).command.replaceAll("-","_")))
    const families = new Map(), seen = new Set(), entries = []
    for (const tool of catalog.tools) {
      const name = tool?.name, family = catalog.toolFamilies?.[name]
      if (typeof name !== "string" || !/^[a-z][a-z0-9_]{0,99}$/.test(name) ||
          typeof family !== "string" || !/^[a-z][a-z0-9-]{0,47}$/.test(family) || seen.has(name)) return
      families.set(family,(families.get(family) ?? 0)+1)
      seen.add(name)
      entries.push({name, family, integrated:readers.has(name)})
    }
    entries.sort((a,b)=>a.family.localeCompare(b.family) || a.name.localeCompare(b.name))
    return {tools:entries.length,commands:counts.cli_commands,prompts:catalog.prompts.length,
      families:[...families].map(([name,count])=>({name,count})),entries}
  } catch {
    signal?.throwIfAborted()
    // Older, repackaged or minimal installations can still run known checks.
  }
}

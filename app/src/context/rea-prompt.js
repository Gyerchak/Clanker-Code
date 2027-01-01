import { installedCatalog } from "../../tools/rea/catalog.js"
import { reaMcpServer, reaRuntime } from "../../tools/rea/server.js"
import { appVersion } from "./version.js"

// Preview only. Do not disturb the active harness's REA session or send the draft.
export async function requestReaPrompt({settings, cwd, name, args = {}, signal}) {
  signal?.throwIfAborted()
  if (settings?.enabled !== true || settings.needsCheck) throw Error("Enable and verify REA in /rea first.")
  const runtime = reaRuntime(settings)
  const catalog = runtime && await installedCatalog(runtime, signal)
  if (!catalog) throw Error("REA prompt catalog unavailable. Check the installation in /rea.")
  const prompt = catalog.promptList.find(entry => entry.name === name)
  if (!prompt) throw Error("Unknown REA prompt.")
  if (!args || typeof args !== "object" || Array.isArray(args)) throw Error("Invalid REA prompt arguments.")
  const values = {}
  for (const [key, value] of Object.entries(args)) {
    if (!prompt.arguments.some(arg => arg.name === key) || typeof value !== "string")
      throw Error("Unexpected REA prompt argument or value.")
    if (value.trim()) values[key] = value
  }
  for (const arg of prompt.arguments) {
    if (arg.required && !Object.hasOwn(values, arg.name)) throw Error(`Enter a value for ${arg.name}.`)
  }

  const [{ Client }, { StdioClientTransport }] = await Promise.all([
    import("@modelcontextprotocol/sdk/client/index.js"),
    import("@modelcontextprotocol/sdk/client/stdio.js"),
  ])
  signal?.throwIfAborted()
  const server = reaMcpServer(runtime)
  if (!server) throw Error("REA is unavailable. Check the installation in /rea.")
  const client = new Client({name:"clanker-code", version:appVersion()})
  const transport = new StdioClientTransport({...server, cwd, stderr:"ignore"})
  const deadline = AbortSignal.timeout(15_000)
  const options = {signal:signal ? AbortSignal.any([signal, deadline]) : deadline}
  let result
  try {
    await client.connect(transport, options)
    result = await client.getPrompt({name, arguments:values}, options)
  } catch {
    signal?.throwIfAborted()
    if (deadline.aborted) throw Error("REA prompt preview timed out.")
    throw Error("REA could not render this prompt. Check the arguments and installation.")
  } finally {
    await client.close().catch(() => {})
    await transport.close().catch(() => {})
  }
  signal?.throwIfAborted()
  const [message] = result.messages
  if (result.messages.length !== 1 || message.role !== "user" || message.content.type !== "text" || !message.content.text.trim())
    throw Error("REA returned an unsupported prompt format.")
  return message.content.text
}

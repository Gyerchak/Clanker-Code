import { serverMode } from "./server-preference.js"
import { managedServers, serverPlan } from "./servers.js"

export function availableServerMode(config, session, access) {
  const store = session?.store
  if (!store || !access?.runTests || store.mode === "plan" || store.mode === "chat" ||
      session.currentAgent?.().id === "chat" || store.approvalOption?.currentValue === "read-only" ||
      store.permissionBlocked) return "off"
  return serverMode(config, store.sessionID)
}

// Omit session data, raw arguments and terminal output from model results.
function result(row) {
  return { label:row.label, status:row.status, port:row.port, url:row.url || undefined,
    mode:row.mode, detail:row.detail }
}

export function previewGuidance(mode) {
  if (mode === "off") return
  return "For local previews (" + mode + "), check server_status. Use server_start with a foreground command on 127.0.0.1. Verify the URL and leave it running. After a stop or refusal, never retry or switch ports unless asked."
}

export function previewTools(session, {tool,z}, modeFor, registry = managedServers) {
  const response = (value, failed = false) => ({
    content:[{type:"text",text:typeof value === "string" ? value : JSON.stringify(value)}],
    ...(failed ? {isError:true} : {}),
  })
  const disabled = () => response("Managed previews unavailable. Check Permissions and Preferences.", true)
  return [
    tool("server_status","List this chat’s managed local previews, including user stops. No logs.",{}, async () => {
      if (modeFor() === "off") return disabled()
      return response(registry.rows().filter(row=>row.sessionId === session.store.sessionID).map(result))
    }),
    tool("server_start","Request one foreground preview server for this Clanker window. Use an executable with separate args and an explicit loopback port. No shell, detaching or automatic retries.", {
      command:z.string().min(1).max(1024), args:z.array(z.string()).max(128).optional(),
      cwd:z.string().max(4096).optional().describe("Workspace-relative directory"),
      port:z.number().int().min(1).max(65535), label:z.string().max(60).optional(),
    }, async (input, extra) => {
      const mode = modeFor()
      if (mode === "off") return disabled()
      const id = session.store.sessionID
      const signal = extra?.signal ?? new AbortController().signal
      try {
        signal.throwIfAborted()
        const plan = serverPlan(input,session.store.cwd)
        const row = await registry.start(plan,mode,id,async () => {
          const allowed = await session.approveServer(plan,signal)
          return allowed && !signal.aborted && modeFor() === mode && id === session.store.sessionID
        })
        return response(result(row), !["running","starting"].includes(row.status))
      } catch (error) {
        return response(error.code ? "Could not start this local server. Check the directory and permissions." : error.message, true)
      }
    }),
  ]
}

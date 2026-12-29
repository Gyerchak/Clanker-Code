import { managedServers } from "./servers.js"

// Only the authenticated local web client receives these rows. Background
// command output is withheld until the user explicitly opens the terminal.
export function serverSnapshot(registry = managedServers) {
  return registry.rows().map(({id,label,port,url,status,pid,mode,detail,startedAt,output}) => ({
    id,label,port,url,status,pid,mode,detail,startedAt,
    output:mode === "terminal" ? output : undefined,
  }))
}

export async function serverAction(body, registry = managedServers) {
  if (!body || Object.keys(body).some(key=>!["key","id","action"].includes(key))) return false
  const {id,action} = body
  if (typeof id !== "string" || !registry.rows().some(row=>row.id === id)) return false
  switch (action) {
    case "stop": return registry.stop(id)
    case "restart": return registry.restart(id)
    case "background": case "terminal": return registry.setMode(id,action)
    case "clear": return registry.clear(id)
    default: return false
  }
}

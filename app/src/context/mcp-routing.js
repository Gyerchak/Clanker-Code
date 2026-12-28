// Runtime reports are distinct from configured servers. In particular ACP's
// session/new accepts a list, but doesn't confirm individual connections.
export const isGithub = name => /^(?:github(?:[-_]mcp(?:[-_]server)?)?|mcp[-_]github)$/i.test(name)
export const activeMcp = row => row.status === "connected" || row.status === "shared"
export const mcpLabel = name => name === "acode" ? "Clanker-Code" : /^github$/i.test(name) ? "GitHub" : name
export const mcpStatus = {
  connected:"Connected", shared:"Shared", pending:"Connecting", failed:"Failed", "needs-auth":"Needs auth",
  disabled:"Off", unshared:"Not shared", unsupported:"Unsupported", missing:"Command missing",
  request:"On request", configured:"Configured", unavailable:"Unavailable",
}

// Only direct instructions count. A repository URL, generated context, a
// question about a switch or a passing mention must not start this server.
export function githubRequest(text) {
  const first = String(text).trimStart().split(/\r?\n/,1)[0].slice(0,512)
  if (/^@github(?:\s|$)/i.test(first)) return true
  if (/\b(?:never|without|avoid|don['’]?t|do not|disable|stop)\b/i.test(first)) return false
  const instruction = first.replace(/https?:\/\/\S+|\bgithub\.(?:com|io)\S*/gi,"")
    .replace(/^(?:(?:please|can you|could you|would you)\s+)+/i,"")
  return /^(?:use|using|via|through|with|connect to)\s+(?:the\s+)?github\b/i.test(instruction) ||
    /^(?:create|open|list|check|find|publish|push|update|search|read|review|merge|close|comment)\b.{0,90}\bgithub\b/i.test(instruction)
}

export function mcpAccess(config, engine, name, disabled) {
  if (engine === "acode") return "unsupported"
  if (disabled) return "disabled"
  const overrides = config.mcpAccess?.[engine]
  if (overrides && Object.hasOwn(overrides, name)) return overrides[name] ? "enabled" : "disabled"
  return engine === "claude" || engine === "dsh" || config[engine+"Mcp"] === true ? "enabled" : "unshared"
}

// Never put command lines, environment, URLs, credentials or raw server
// responses in the store, a web projection, or the selectable rows.
export function mcpRows(configured, reported = []) {
  const rows = new Map(configured.map(row => [row.name, row]))
  for (const {name,status,scope} of reported) {
    if (!name || name === "acode") continue
    const saved = rows.get(name)
    rows.set(name, { ...saved, name, status:status || "pending", scope:saved?.scope || scope })
  }
  const rank = row => activeMcp(row) ? 0 : 1
  return [...rows.values()].sort((a,b) => rank(a)-rank(b) ||
    Number(isGithub(b.name))-Number(isGithub(a.name)) || a.name.localeCompare(b.name))
}

export function mcpSummary(servers = []) {
  const active = servers.filter(activeMcp).length
  const failed = servers.filter(s => ["failed","needs-auth","missing"].includes(s.status)).length
  return {active,failed,total:servers.length, label:active+"/"+servers.length+(failed ? " · "+failed+(failed===1 ? " needs attention" : " need attention") : "")}
}

// Nothing about the current Git checkout determines which servers are
// available. Only the authenticated, explicitly shared route reaches ACP.
export function mcpPlan(servers, config, engine, github, resolveCommand) {
  const rows = [], entries = Object.create(null)
  for (const [name,{disabled,...server}] of Object.entries(servers)) {
    if (!name || name === "acode") continue
    const access = mcpAccess(config,engine,name,disabled)
    const row = {name, managed:true, scope:"Clanker-Code", locked:!!disabled, access, status:access}
    rows.push(row)
    if (access !== "enabled") continue
    if (isGithub(name) && !github) { row.status="request"; continue }
    row.status = "configured"
    if (engine === "claude") {
      entries[name] = server
      continue
    }
    const pairs = obj => Object.entries(obj ?? {}).map(([name,value])=>({name,value:String(value)}))
    let entry
    if ((server.type ?? "stdio") === "stdio" && typeof server.command === "string" && server.command) {
      const command = resolveCommand(server.command)
      if (!command) {row.status="missing";continue}
      entry = {name,command,args:server.args ?? [],env:pairs(server.env)}
    } else if (server.type === "http" && typeof server.url === "string" && server.url) {
      entry = {type:"http",name,url:server.url,headers:pairs(server.headers)}
    } else {row.status="unsupported";continue}
    entries[name] = entry
  }
  return {rows:mcpRows(rows),entries}
}

export function acpMcpRows(rows, offered, accepted = false) {
  const names = new Set(offered.map(server => server.name))
  return mcpRows(rows.map(row => row.status !== "configured" ? row :
    {...row, status:!names.has(row.name) ? "unsupported" : accepted ? "shared" : "pending"}))
}

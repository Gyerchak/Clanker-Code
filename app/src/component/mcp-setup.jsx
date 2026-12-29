import { dialog, DialogPrompt, DialogSelect } from "../ui/dialog"
import { toast } from "../ui/toast"
import { theme } from "../context/theme"
import { CLANKER_ENGINE } from "../context/identity.js"
import { saveMcpServer, validMcpName } from "../context/mcp.js"
import { remoteMcpServer } from "../context/mcp-catalog.js"

// Keep the connection draft in the local dialog closure. Only names and public
// preset endpoints may enter labels, summaries or status notifications.
export function openManagedMcpSetup(service, {engine, local, onSaved, edit, openGuide}) {
  if (!local()) return
  if (!service) {
    return dialog.push(() => <DialogPrompt localOnly title="New MCP server" placeholder="Server name"
      onConfirm={raw => {
        if (!local()) return
        const name = raw.trim()
        if (!validMcpName(name)) return toast.error("Choose a short name using letters, digits, dots, underscores or dashes.")
        dialog.pop()
        openManagedMcpSetup({value:name,title:name}, {engine,local,onSaved,edit,openGuide})
      }}/>)
  }

  const {value:name,title,url,guide,auth,env} = service
  function confirm(server) {
    if (!local()) return
    const target = server.url ? new URL(server.url).host : "Local command"
    dialog.replace(() => <DialogSelect localOnly title={"Save " + title + "?"}
      options={[
        {title:"Cancel",value:"no"},
        {title:"Save server",value:"yes",description:target+" · apply to this tab"},
      ]}
      onSelect={({value})=>{
        if (!local()) return
        if (value==="yes") {
          try { saveMcpServer(name,server) }
          catch (error) { return toast.error(error.code ? "Could not save the local MCP file." : error) }
        }
        dialog.pop()
        if (value==="yes") onSaved(name)
      }}
      footer={<text fg={theme.textMuted}>Enabled harnesses receive this configuration, including credentials. Local commands can run at startup.</text>}/>)
  }

  function tokenPrompt(endpoint, label, optional=false) {
    dialog.replace(() => <DialogPrompt localOnly secret title={label}
      placeholder={optional ? "Blank for no header or harness sign-in" : "Stored in local auth.json"}
      onConfirm={raw=>{
        if (!local()) return
        if (!optional && !raw.trim()) return toast.error("Enter a credential or press Esc.")
        try { confirm(remoteMcpServer(endpoint,raw)) }
        catch (error) { toast.error(error.message) }
      }}/>)
  }
  function customRemote(type) {
    dialog.replace(() => <DialogPrompt localOnly title={title+" MCP URL"}
      placeholder={type==="sse" ? "https://example.com/sse" : "https://example.com/mcp"}
      onConfirm={raw=>{
        if (!local()) return
        try { tokenPrompt(remoteMcpServer({url:raw.trim(),type}),"Bearer token (optional)",true) }
        catch (error) { toast.error(error.message) }
      }}/>)
  }
  function localCommand() {
    dialog.replace(() => <DialogPrompt localOnly title={title+" command"}
      placeholder="Installed command and arguments"
      onConfirm={raw=>{
        if (!local()) return
        const [command,...args] = raw.trim().split(/\s+/)
        if (!command) return toast.error("Enter a local MCP command.")
        const server = {command,args}
        if (!env) return confirm(server)
        dialog.replace(() => <DialogPrompt localOnly secret title={env+" (optional)"}
          placeholder="Blank to use existing credentials"
          onConfirm={secret=>{
            if (!local()) return
            const key = secret.trim()
            if (key && /[^!-~]/.test(key)) return toast.error("Enter one key without spaces.")
            confirm(key ? {...server,env:{[env]:key}} : server)
          }}/>)
      }}/>)
  }
  const options = []
  if (url) {
    const transport = service.type==="sse" ? "SSE" : "HTTP"
    if (engine!==CLANKER_ENGINE && !service.header) options.push({
      title:"Use harness sign-in", value:"login", description:"Requires OAuth support in your harness", footer:transport,
    })
    options.push({title:"Enter "+(auth ?? "OAuth access token"),value:"token",description:"Use your own credential for "+title,footer:transport})
    options.push({title:"Open setup instructions",value:"guide",description:new URL(guide).host})
  }
  options.push(
    {title:"Local stdio command",value:"stdio",category:"Custom connection",description:"Run an installed MCP server"},
    {title:"Remote HTTP MCP URL",value:"http",category:"Custom connection",description:"Streamable HTTP"},
    {title:"Remote SSE URL",value:"sse",category:"Custom connection",description:"For servers that require SSE"},
    {title:"Edit local MCP file",value:"edit",category:"Custom connection",description:"Environment, headers or advanced arguments"},
  )
  dialog.push(() => <DialogSelect localOnly title={"Configure "+title+" MCP"}
    options={options}
    onSelect={({value})=>{
      if (!local()) return
      if (value==="guide") return openGuide(guide)
      if (value==="edit") { dialog.pop(); return edit() }
      if (value==="login") return confirm(remoteMcpServer(service))
      if (value==="token") return tokenPrompt(service,auth ?? "OAuth access token")
      if (value==="stdio") return localCommand()
      customRemote(value)
    }}
    footer={<text fg={theme.textMuted}>{url || "Supply a trusted server. No software is installed by this dialog."}</text>}/>)
}

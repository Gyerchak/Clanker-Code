import { createMemo, createSignal, onCleanup } from "solid-js"
import { DialogConfirm, DialogPrompt, DialogSelect, dialog } from "../ui/dialog"
import { toast } from "../ui/toast"
import { parseAddress } from "../remote/client.js"
import { allowHistorySync } from "../context/remoteauth"
import { remoteDevices, remoteState } from "../context/remote"
import { isRemoteLinkInput } from "../context/filelinks.js"
import { historyPeers } from "../context/usagehistory"
import { config, saveConfig } from "../context/config"
import { setShowDetails, setShowScrollbar } from "../context/app"
import { themes, setTheme } from "../context/theme"
import { fetchAppearance, setHistoryConnection, syncComputer, syncStatus } from "../context/historyconnect.js"
import { runCommand } from "../context/keymap"

const warning = "Both computers exchange their own usage times, counts, API values, model, provider, engine and box names. A linked device can also request display preferences. Chats, files, credentials and permissions stay local. Stopping sync keeps history already imported."
const local = () => !isRemoteLinkInput()
const time = date => date ? new Date(date).toLocaleString() : ""
const report = error => toast.show({variant:"warning",message:error.message || String(error),duration:6000})

const [stamp, refresh] = createSignal(0)
const update = () => refresh(n=>n+1)

export function HistorySync(props) {
  const timer = setInterval(update, 5000)
  onCleanup(() => clearInterval(timer))
  const state = createMemo(() => {
    stamp()
    try { return syncStatus() }
    catch (error) { return {error:error.message,servers:[]} }
  })
  const live = remoteState
  const rows = createMemo(() => {
    const {machine,servers,error} = state()
    if (!machine) return [{title:"History unavailable",description:error,value:"reload"}]
    return [
      {title:machine.name,value:"name",description:"Rename this computer · " + machine.id.slice(0,8),category:"This computer"},
      {title:"1  Open Remote server",value:"server",category:"Host on this network",
        description:live().running ? (live().urls[0]?.url ?? "Remote server running") : "Enable Local network and HTTPS, then show the pairing code"},
      ...remoteDevices().filter(d=>d.remember).map(d=>({
        title:(d.usageSync ? "Stop sharing with " : "Allow sync with ") + d.name,
        value:"in-"+d.id,device:d,footer:d.usageSync ? "on" : "off",category:"2  Authorize a paired device",
        description:d.user+" · "+d.id.slice(0,6)+" · "+time(d.lastSeen),
      })),
      {title:"Pair with a computer…",value:"pair",category:"Join from this computer",
        description:process.stdin.isTTY ? "Enter the other computer’s LAN address and pairing code" : "In a terminal use clanker-connect --pair ADDRESS, then enable it here"},
      ...servers.flatMap(server => {
        const {address,status} = server
        const title=server.name || address
        const category="Connections from here"
        const info=[address,status?.success && time(status.success),status?.detail].filter(Boolean).join(" · ")
        return [
          {title:(server.syncing ? "Stop sync with " : "Sync with ")+title,value:"out-"+address,
            description:info,category,server,footer:server.syncing ? "on" : "off"},
          ...(server.syncing ? [{title:"Sync now · "+title,value:"now-"+address,server,category,
            description:info,footer:server.busy ? "syncing…" : "↻"}] : []),
          ...(server.syncing && status?.target ? [{title:"Copy display settings · "+title,value:"display-"+address,
            description:"Preview theme, sidebars, details and scrollbar before applying",server,category}] : [])
        ]
      }),
      {title:"View usage history",value:"graph",category:"History",description:"Compare computers and boxes on one time axis"},
    ]
  })
  function confirm(title, fn) {
    dialog.push(() => <DialogConfirm title={title} message={warning} defaultCancel onConfirm={() => {
      if (!local()) return
      dialog.pop()
      try { fn(); update() } catch (error) { report(error) }
    }}/>)
  }
  async function sync(address) {
    try {
      const job = syncComputer(address,true)
      update()
      const result = await job
      if (result) toast.show({variant:"success",message:"Usage history · "+result.sent+" sent · "+result.received+" received"+(result.more ? " · continuing automatically" : "")})
    } catch (error) { report(error) }
    finally { update() }
  }
  async function display(server) {
    const owner=dialog.top
    try {
      const appearance=await fetchAppearance(server.address)
      if (owner!==dialog.top || !local()) return
      const available=Object.hasOwn(themes,appearance.theme)
      const message=[
        available ? "Theme · "+appearance.theme : "Keep this theme (remote theme unavailable)",
        "Sidebars · "+(appearance.sidebarMode==="hide"?"hidden":appearance.sidebarPlacement),
        "Details · "+(appearance.showDetails?"on":"off"),
        "Scrollbar · "+(appearance.scrollbar?"on":"off"),
      ].join("\n")
      dialog.push(()=><DialogConfirm title="Apply these display settings here?" defaultCancel message={message} onConfirm={()=>{
        if (!local()) return
        if (available) setTheme(appearance.theme,false)
        else delete appearance.theme
        Object.assign(config,appearance)
        setShowDetails(appearance.showDetails)
        setShowScrollbar(appearance.scrollbar)
        saveConfig()
        dialog.pop()
      }}/>)
    } catch (error) {report(error)}
  }
  function select(item) {
    if (!local()) return
    const key = item.value
    if (key === "server") return props.server()
    if (key === "graph") {dialog.clear(); return runCommand("usage.history")}
    if (key === "name") return dialog.push(() => <DialogPrompt title="Computer name for usage history" value={state().machine.name}
      onConfirm={name => {
        if (!local()) return
        try {historyPeers().rename(name);dialog.pop();update()} catch(error){report(error)}
      }}/>)
    if (key === "pair") {
      if (!process.stdin.isTTY) return report(new Error("Run clanker-connect --pair ADDRESS in a terminal on this computer."))
      return dialog.push(() => <DialogPrompt title="Other computer’s LAN address" placeholder="192.168.1.20:7787"
        onConfirm={async raw => {
          if (!local()) return
          try {
            const target = parseAddress(raw)
            if (target.scheme==="http" || !/^[a-z0-9.:[\]_-]+$/i.test(target.key) || target.key.startsWith("-")) throw new Error("Enter a host and port using HTTPS.")
            dialog.pop()
            if (await props.pair(target.key)) {
              update()
              confirm("Start syncing with "+target.key+"?",()=>{
                setHistoryConnection(target.key,true)
                void sync(target.key)
              })
            }
          } catch(error){report(error)}
        }}/>)
    }
    const device=item.device
    if (device) {
      const apply=()=>{
        if (!allowHistorySync(device.id,!device.usageSync)) throw new Error("This device must pair again.")
      }
      if (!device.usageSync) return confirm("Allow "+device.name+" to sync usage?",apply)
      apply()
    }
    const host=item.server
    if (host) {
      if (key.startsWith("display-")) return void display(host)
      if (key.startsWith("now-")) return void sync(host.address)
      if (!host.syncing) return confirm("Start syncing with "+host.address+"?",()=>{
        setHistoryConnection(host.address,true)
        void sync(host.address)
      })
      setHistoryConnection(host.address,false)
    }
    update()
  }
  return <DialogSelect title="Sync usage history · LAN" options={rows()} placeholder="Find a computer or action"
    onSelect={item=>{try { select(item) } catch(error) {report(error)}}}/>
}

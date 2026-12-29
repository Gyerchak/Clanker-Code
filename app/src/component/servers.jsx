import { stripVTControlCharacters } from "node:util"
import { TextAttributes } from "@opentui/core"
import { useTerminalDimensions } from "@opentui/solid"
import { createSignal, createMemo, Index, Show } from "solid-js"
import { config, configRevision } from "../context/config"
import { isRemoteLinkInput } from "../context/filelinks.js"
import { remoteState } from "../context/remote"
import { clearStoppedServer, restartServer, servers, setServerMode, stopServer, writeServer } from "../context/servers.js"
import { theme } from "../context/theme"
import { dialog, DialogPrompt, DialogSelect } from "../ui/dialog"
import { toast } from "../ui/toast"

const [selectedServer, setSelectedServer] = createSignal()

function outputAllowed() {
  configRevision()
  const remote = remoteState()
  return !config.remote?.enabled && !remote.running && remote.screen !== "headless"
}

function safeText(value) {
  return stripVTControlCharacters(String(value ?? ""))
    .replace(/[\x00-\x08\x0b-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/g, "")
}

function serverTitle(server) {
  return safeText(server.label || "Server").replace(/\s+/g, " ").trim() || "Server"
}

function serverSummary(server) {
  return [server.status, server.port ? `port ${server.port}` : undefined].filter(Boolean).join(" · ")
}

function canTerminate(server) {
  return server.status === "starting" || server.status === "running"
}

export function serverTaskOptions(terms = []) {
  return servers().flatMap(server => {
    const title = serverTitle(server)
    const footer = serverSummary(server)
    const keywords = `${title} ${footer} ${server.mode} server preview`.toLowerCase()
    if (!terms.every(term => keywords.includes(term))) return []
    return [{
      title, footer,
      value: "preview-server:" + server.id,
      serverId: server.id,
      terminalOnly: true,
      category: "Preview servers",
      gutter: <text fg={server.status === "running" ? theme.success : server.status === "failed" ? theme.error : theme.textMuted}>{"◇"}</text>,
      side: false,
    }]
  })
}

function runAction(action, id) {
  void Promise.resolve().then(() => action(id)).then(ok => {
    if (ok === false) toast.show({ variant: "warning", message: "The server action was unavailable." })
  }).catch(() => {
    toast.show({ variant: "error", message: "The server action failed. Check its status in /servers." })
  })
}

export function openServerActions(id) {
  if (isRemoteLinkInput() || !servers().some(server => server.id === id)) return
  dialog.push(() => <ServerActions id={id} />)
}

function ServerActions(props) {
  const entry = () => servers().find(server => server.id === props.id)
  const options = createMemo(() => {
    const server = entry()
    if (!server) return []
    const finished = server.status === "stopped" || server.status === "failed"
    return [
      ...(canTerminate(server) ? [{ title: "Terminate process", value: "stop" }] : []),
      ...(finished ? [
        { title: "Restart server", value: "restart" },
        { title: "Clear finished entry", value: "clear" },
      ] : []),
      ...(outputAllowed() ? [{ title: "View output", value: "output", description: "Show in the server terminal" }] : []),
      ...(server.status === "running" && outputAllowed() ? [{ title: "Send line…", value: "write" }] : []),
      ...(server.mode === "terminal" ? [{ title: "Run in background", value: "hide", description: "Hide the server terminal" }] : []),
    ]
  })
  return <DialogSelect
    terminalOnly
    title={entry() ? serverTitle(entry()) : "Server"}
    footer={<text fg={theme.textMuted}>{entry() ? serverSummary(entry()) : "Server entry is no longer available."}</text>}
    emptyText={outputAllowed() ? "No actions available" : "Server output is available in the local terminal with Remote disabled."}
    filter={false}
    options={options()}
    onSelect={option => {
      if (isRemoteLinkInput() || !options().some(item => item.value === option.value)) return
      if (option.value === "stop") return runAction(stopServer, props.id)
      if (option.value === "restart" || option.value === "clear") {
        dialog.pop()
        return runAction(option.value === "clear" ? clearStoppedServer : restartServer, props.id)
      }
      if (option.value === "write") {
        const title = serverTitle(entry())
        dialog.push(() => <Show when={outputAllowed()} fallback={<text fg={theme.textMuted}>Server input is available in the local terminal with Remote disabled.</text>}>
          <DialogPrompt
            terminalOnly
            title={`Send line to ${title}`}
            onConfirm={value => {
              if (isRemoteLinkInput() || !outputAllowed()) return
              dialog.pop()
              runAction(id => writeServer(id, value + "\n"), props.id)
            }}
          />
        </Show>)
        return
      }
      if (option.value === "hide") return runAction(id => setServerMode(id, "background"), props.id)
      setSelectedServer(props.id)
      runAction(id => setServerMode(id, "terminal"), props.id)
      dialog.clear()
    }}
  />
}

export function openServers() {
  if (isRemoteLinkInput()) return
  dialog.replace(() => <DialogSelect
    terminalOnly
    title="Preview servers"
    emptyText="No managed preview servers in this window"
    options={serverTaskOptions()}
    onRightClick={option => openServerActions(option.serverId)}
    onSelect={option => openServerActions(option.serverId)}
  />, undefined, "large")
}

export function ServerTerminalPanel() {
  const dimensions = useTerminalDimensions()
  const entries = createMemo(() => servers().filter(server => server.mode === "terminal"))
  const entry = () => entries().find(server => server.id === selectedServer()) ?? entries().at(-1)
  const rows = () => Math.min(7, Math.floor(dimensions().height / 4))
  const output = createMemo(() => {
    const text = safeText(String(entry()?.output ?? "").slice(-16000).replace(/\r\n?/g, "\n")).trimEnd()
    if (text) return text.split("\n").slice(-rows())
    return [["starting", "running"].includes(entry()?.status) ? "Waiting for server output…" : "No recorded output"]
  })
  const choose = event => {
    if (isRemoteLinkInput()) return
    const server = entry()
    if (!server) return
    if (event.button === 2) return openServerActions(server.id)
    if (event.button !== 0 || entries().length < 2) return openServers()
    setSelectedServer(entries()[(entries().indexOf(server) + 1) % entries().length].id)
  }
  return <Show when={outputAllowed() && rows() >= 2 && entry()}>
    <box height={rows() + 1} flexShrink={0} paddingLeft={1} paddingRight={1} backgroundColor={theme.backgroundPanel}>
      <box flexDirection="row" gap={1}>
        <text fg={theme.text} attributes={TextAttributes.BOLD} wrapMode="none" truncate flexGrow={1} onMouseUp={choose}>
          {serverTitle(entry())} · {serverSummary(entry())}{entries().length > 1 ? ` · ${entries().indexOf(entry()) + 1}/${entries().length} ›` : ""}
        </text>
        <Show when={canTerminate(entry())}>
          <text fg={theme.error} selectable={false} onMouseUp={event => {
            if (event.button === 0 && !isRemoteLinkInput() && entry()) runAction(stopServer, entry().id)
          }}>Terminate</text>
        </Show>
        <text fg={theme.primary} selectable={false} onMouseUp={event => {
          if (event.button === 0 && !isRemoteLinkInput() && entry()) runAction(id => setServerMode(id, "background"), entry().id)
        }}>Hide</text>
      </box>
      <Index each={output()}>{line => <text fg={theme.textMuted} wrapMode="none" truncate selectable={false}>{line() || " "}</text>}</Index>
    </box>
  </Show>
}

export function SidebarServers() {
  return <Show when={servers().length}>
    <text fg={theme.primary} onMouseUp={event => { if (event.button === 0) openServers() }}>
      Preview servers ({servers().length}) ›
    </text>
    <Index each={servers()}>{server =>
      <text fg={theme.textMuted} wrapMode="none" truncate onMouseUp={event => {
        if (event.button === 0 || event.button === 2) openServerActions(server().id)
      }}>{serverTitle(server())} · {serverSummary(server())}</text>
    }</Index>
  </Show>
}

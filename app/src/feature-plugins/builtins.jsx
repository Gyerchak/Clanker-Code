import { mcpSummary } from "../context/mcp-routing.js"
import { testingPlugin } from "./testing"
import { helpRef } from "../component/hover-help"
// Built-in features implemented on the plugin API, like opencode's packages/tui/src/feature-plugins.
import { createSignal, For, Show } from "solid-js"
import { useTerminalDimensions } from "@opentui/solid"
import { allCommands, runCommand, shortcutHints } from "../context/keymap"
import { active } from "../context/tabs"
import { theme } from "../context/theme"
import { APP_NAME, appVersion } from "../context/version"
import { dialog, DialogSelect } from "../ui/dialog"
import { dockedSidebarWidth, sidebarLayout } from "../context/app"

import {
  ContextSection,
  FilesSection,
  PlanSection,
  PluginsSection,
  TasksSection,
  UsageSection,
} from "../routes/sidebar"
import { DialogPlugins } from "./plugins"
import { FileTreeSection, openFileTree } from "../component/filetree"
import { agentsPlugin } from "./agents"
import { memoryPlugin } from "./memory"
import { voicePlugin } from "./voice"
import { toolsPlugin } from "./tools"



const section = (id        , order        , render           )          => ({
  id,
  tui: (api) => {
    api.slots.register({ id, order, slots: { sidebar_content: () => render() } })
  },
})

function HomeFooter() {
  const dimensions = useTerminalDimensions()
  const workspaceVersion = () => {
    const { width, height } = dimensions()
    const layout = sidebarLayout(width)
    return dockedSidebarWidth(width) > 0 && (layout.combined || layout.right) && height >= (layout.combined ? 32 : 21)
  }
  const store = () => active().store
  const summary = () => mcpSummary(store().mcp)
  return (
    <box
      width="100%"
      paddingTop={dimensions().height < 16 ? 0 : 1}
      paddingBottom={0}
      paddingLeft={2}
      paddingRight={2}
      flexDirection="row"
      flexShrink={0}
      gap={2}
    >
      <text selectable={false} flexShrink={0} fg={summary().failed ? theme.error : summary().active ? theme.success : theme.textMuted}
        ref={helpRef("MCP servers","Click for status. Right-click to manage servers.")}
        onMouseUp={e => { if (e.button===0 || e.button===2) runCommand(e.button===2 ? "mcp.settings" : "mcp.list") }}>
        ⊙ MCP {summary().active}/{summary().total}{summary().failed ? " !" : ""}
      </text>
      <box flexGrow={1} />
      <Show when={dimensions().width >= 64 && !workspaceVersion()}>
        <text fg={theme.textMuted}>{APP_NAME} {appVersion()}</text>
      </Show>
    </box>
  )
}

const recommended = ["prebuild","Use recommended settings","Choose a starter profile or reset settings for this window."]
const essentials = [
  recommended,
  ["box","Create or open a Clanker-Box","Keep projects and conversations together in a named workspace."],
  ["setup-tools","Set up local tools","Check this machine for missing tools and preview a recommended setup prompt."],
]
const tips = [
  ["login","Connect a provider","Sign in to a harness or configure a provider key."],
  ["models","Find a model","Search by provider or model name, or jump to a group."],
  ["features","Explore features","Expand any topic to see how to use it."],
  ["shortcuts","Keyboard shortcuts","Release Ctrl+X, then press Right for the next tab. Ctrl+Shift+1–9 selects a tab."],
  ["hints","Show or hide key labels","The keys keep working when labels are hidden."],
  ["grok","Wonder why Grok isn't in the harness?",""],
]

function tipAction(slash) {
  if (slash === "prebuild") return runCommand("setup.preset")
  if (slash === "grok") return active().send("/grok",{manual:true})
  const command = allCommands().find(c=>c.slash===slash)
  if (command) runCommand(command.id)
}

function showTips() {
  dialog.replace(()=><DialogSelect guide title="Getting started" filter={false} flatten
    options={[...essentials,...tips].map(([key,title,detail])=>({value:key,title:"/"+key,description:title,explanation:detail}))}
    onSelect={row=>{dialog.clear(); queueMicrotask(()=>tipAction(row.value))}}/>,undefined,"large")
}

function HomeTips(props) {
  const size=useTerminalDimensions()
  const [expanded, setExpanded]=createSignal(false)
  const room=()=>size().width-dockedSidebarWidth(size().width)
  const fits=()=>size().height>=37 && room()>=56
  const open=()=>expanded() && fits()
  const click=action=>event=>{ if (event.button===0) { event.stopPropagation();action() } }
  return <Show when={!props.hidden() && size().height>=12 && room()>=10}>
    <box width="100%" maxWidth={75} flexShrink={0}>
      <box flexDirection={size().height < 26 && room() >= 32 ? "row" : "column"} flexShrink={0}>
        <For each={essentials}>{([key,title,detail]) =>
          <box height={1} flexShrink={0} flexDirection="row" gap={1}
            ref={helpRef(title,detail)} onMouseUp={click(()=>tipAction(key))}>
            <text fg={theme.secondary} selectable={false} wrapMode="none" width={size().height < 26 && room() >= 32 ? key.length+3 : 13}>/{key}</text>
            <Show when={size().height >= 26 || room() < 32}>
              <text fg={theme.text} selectable={false} wrapMode="none" truncate flexShrink={1}>{title}</text>
            </Show>
          </box>
        }</For>
      </box>
      <box width="100%" height={1} flexShrink={0}
        ref={helpRef("Getting started", "Open the tips for setup, models, shortcuts and other commands.")}
        onMouseUp={click(()=>fits()?setExpanded(!open()):showTips())}>
        <text fg={theme.warning} selectable={false}>{open()?"▾ Tips":"▸ Tips"}</text>
      </box>
      <Show when={open()}>
        <box paddingLeft={2}>
          <For each={tips}>{([key,title,detail]) =>
            <box flexDirection="row" gap={1} height={1}
              ref={helpRef(title, detail || "Open the explanation of Grok availability.")}
              onMouseUp={click(()=>tipAction(key))}>
              <text fg={key==="grok"?theme.textMuted:theme.secondary} width={13} wrapMode="none">/{key}</text>
              <text fg={theme.textMuted} wrapMode="none" truncate flexShrink={1}>
                {key==="shortcuts" && shortcutHints() ? "Ctrl+X then Right · next tab. Browse all keys." : title}
              </text>
            </box>
          }</For>
        </box>
      </Show>
    </box>
  </Show>
}

export const builtins            = [
  section("sidebar.context", 100, () => <ContextSection />),
  section("sidebar.usage", 150, () => <UsageSection />),
  section("sidebar.tasks", 300, () => <TasksSection />),
  section("sidebar.plan", 350, () => <PlanSection />),
  section("sidebar.files", 500, () => <FilesSection />),
  section("sidebar.tree", 550, () => <FileTreeSection />),
  { id: "clanker-agents", tui: agentsPlugin },
  { id: "clanker-testing", tui: testingPlugin },
  { id: "clanker-memory", tui: memoryPlugin },
  { id: "clanker-voice", tui: voicePlugin },
  { id: "clanker-tools", tui: toolsPlugin },
  section("sidebar.plugins", 600, () => <PluginsSection />),
  {
    id: "files.tree",
    tui: (api) => {
      api.keymap.registerLayer({
        commands: [{ name: "files.tree", title: "Project files", category: "Session", slashName: "files", run: () => openFileTree() }],
      })
    },
  },
  {
    id: "home.footer",
    tui: (api) => {
      api.slots.register({ id: "home.footer", order: 100, slots: { home_footer: () => <HomeFooter /> } })
    },
  },
  {
    id: "home.tips",
    tui: (api) => {
      const hidden = () => api.kv.get         ("tips_hidden", false)
      api.slots.register({
        id: "home.tips",
        order: 100,
        slots: { home_bottom: () => <HomeTips hidden={hidden} /> },
      })
      api.keymap.registerLayer({
        commands: [
          {
            name:"tips.list",title:"Expand getting-started tips",category:"System",slashName:"tips",run:showTips,
          },
          {
            name: "tips.toggle",
            slashName:"toggle-tips",
            title: hidden() ? "Show tips" : "Hide tips",
            category: "System",
            run: () => api.kv.set("tips_hidden", !hidden()),
          },
        ],
      })
    },
  },
  {
    id: "system.notifications",
    tui: (api) => {
      // Background tabs: toast + terminal bell when they need you or finish.
      const title = tab => APP_NAME+" · "+(api.client.tabs.list().find(item=>item.tab===tab)?.title || "Session")
      const background = (tab        ) => api.client.tabs.active() !== tab
      api.event.on("permission.asked", (event) => {
        process.stdout.write("\x07")
        if (background(event.properties.tab))
          api.ui.toast({ variant: "warning", title: title(event.properties.tab), message: "Needs permission" })
      })
      api.event.on("question.asked", (event) => {
        process.stdout.write("\x07")
        if (background(event.properties.tab))
          api.ui.toast({ variant: "warning", title: title(event.properties.tab), message: "Has a question" })
      })
      api.event.on("session.status", (event) => {
        if (event.properties.status.type !== "idle" || !background(event.properties.tab)) return
        process.stdout.write("\x07")
        api.ui.toast({ variant: "success", title: title(event.properties.tab), message: "Finished" })
      })
    },
  },
  {
    id: "system.plugins",
    locked: true,
    tui: (api) => {
      api.keymap.registerLayer({
        commands: [
          {
            name: "plugins.list",
            title: "Plugins",
            category: "System",
            slashName: "plugins",
            run: () => api.ui.dialog.replace(() => <DialogPlugins api={api} />, undefined, "large"),
          },
        ],
      })
    },
  },
]

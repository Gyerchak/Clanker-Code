import { createSignal } from "solid-js"
import { config } from "./config"
import { scanTools } from "../../tools/setup/index.mjs"

// Shared by Home, the feature menus, the web mirror and the picker. Never
// send this snapshot to a provider merely because a new tab was opened.
export const [toolScan, setToolScan] = createSignal()
export const [scanError,setScanError] = createSignal("")
export const setupMissing = () => toolScan()?.rows.length
export function needsTools(feature) {
  return toolScan()?.rows.some(item=>!feature || item.features.includes(feature))
}
let pending, last = 0
export function refreshTools(force=false) {
  if (pending) return pending
  if (!force && toolScan() && Date.now()-last<60_000) return Promise.resolve(toolScan())
  pending=scanTools({config}).then(snapshot=>{
    last=Date.now()
    setScanError("")
    setToolScan(snapshot)
    return snapshot
  },()=>{
    setScanError("Cannot check local tools. Try again or open /toolkit.")
    return undefined
  }).finally(()=>{pending=undefined})
  return pending
}

const requested = new WeakSet()
export function watchSetup(tab) { requested.add(tab) }
export function afterSetup(event) {
  if (event.type==="idle" && requested.delete(event.session)) void refreshTools(true)
}
export function setupOption(feature) {
  if (!needsTools(feature)) return []
  return [{ title:"Set up missing tools…", value:":setup-tools", footer:"/setup-tools", description:"Choose what to install or configure", category:"Tools" }]
}

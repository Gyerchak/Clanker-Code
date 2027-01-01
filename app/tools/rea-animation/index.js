import { pathToFileURL } from "node:url"
import { reaAnimationInfo } from "./runtime.js"

// Static runtime metadata only. Agents run the installed upstream rea-video
// CLI directly; this helper remains for `node tools/studio.mjs rea-media`.
export async function reaAnimationStatus(options = {}) {
  return reaAnimationInfo(options)
}

if (import.meta.url.endsWith("/rea-animation/index.js") && process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [action] = process.argv.slice(2)
  try {
    if (!action || action === "status") console.log(JSON.stringify(await reaAnimationStatus()))
    else if (action === "help" || action === "--help")
      console.log("REA-Media uses the installed upstream rea-video CLI and skill. Run a command directly, for example:\n\n  rea-video --help\n  rea-video decompose clip.mp4 -o out/clip\n\nnode tools/studio.mjs rea-media status prints the detected Python runtime, CLI command and skill folder.")
    else throw Error("Usage: rea-media status")
  } catch (error) { console.error(JSON.stringify({error:error.message})); process.exitCode = 1 }
}

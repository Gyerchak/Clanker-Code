// Start with a small dependency-free module. Help/version/doctor should never
// allocate a renderer, open a project, migrate config or start an adapter.
import { readFileSync } from "node:fs"
import { help } from "../src/context/help.js"

const flag = process.argv[2]
if (flag === "--version" || flag === "-v") console.log(JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")).version)
else if (flag === "--help" || flag === "-h") console.log(help)
else if (flag === "--doctor") {
  const { runDoctor } = await import("./doctor.mjs")
  runDoctor()
} else {
  // Keep the diagnostic entry point usable on older Node releases too.
  const { enableCompileCache, registerHooks } = await import("node:module")
  const { clankerEnv } = await import("../src/context/environment.js")
  // Node keys bytecode by version and source. No cache environment variable
  // is passed to the user's shell, tools or provider processes.
  enableCompileCache()
  let hooks
  if (clankerEnv("EAGER_FFI") !== "1") {
    const core = new URL(".", import.meta.resolve("@opentui/core")).href
    const url = new URL("./renderer-ffi.cjs", import.meta.url).href
    hooks = registerHooks({
      resolve(name, context, next) {
        if (name === "node:ffi" && context.parentURL?.startsWith(core))
          return { url, shortCircuit: true }
        return next(name, context)
      },
    })
  }
  try {
    await import("../dist/index.js")
  } finally {
    hooks?.deregister()
  }
}

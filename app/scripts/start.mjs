// Start with a small dependency-free module. Help/version/doctor should never
// allocate a renderer, open a project, migrate config or start an adapter.
import { readFileSync } from "node:fs"
import { help } from "../src/context/help.js"

// Keep the established adapter environment and accept public CCODE_ names.
// Strip the public aliases after translation so launch credentials never
// survive the normal one-shot cleanup under a second name.
for (const name of Object.keys(process.env)) {
  if (!name.startsWith("CCODE_")) continue
  process.env["ACODE_"+name.slice(6)] ??= process.env[name]
  delete process.env[name]
}
const flag = process.argv[2]
if (flag === "--version" || flag === "-v") console.log(JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")).version)
else if (flag === "--help" || flag === "-h") console.log(help)
else if (flag === "--doctor") {
  const { runDoctor } = await import("./doctor.mjs")
  runDoctor()
} else {
  // Keep the diagnostic entry point usable on older Node releases too.
  const { enableCompileCache, registerHooks } = await import("node:module")
  // Node keys bytecode by version and source. No cache environment variable
  // is passed to the user's shell, tools or provider processes.
  enableCompileCache()
  let hooks
  if (process.env.ACODE_EAGER_FFI !== "1") {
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

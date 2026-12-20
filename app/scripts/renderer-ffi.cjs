// Only OpenTUI's Node backend imports this adapter (see start.mjs). Node
// generates a native call stub per signature. Resolve every symbol up front
// for ABI errors, but only compile stubs for functions used by this window.
const ffi = require("node:ffi")
const { basename } = require("node:path")

function open(file, definitions) {
  if (typeof file !== "string" || !/^(?:lib)?opentui\.(so|dll|dylib)$/.test(basename(file)) ||
      !definitions?.ot_context_abi_version) return ffi.dlopen(file, definitions)
  const handle = ffi.dlopen(file)
  const lib = handle.lib
  if (typeof lib.getFunction !== "function" || typeof lib.getSymbol !== "function" ||
      !Object.getOwnPropertyDescriptor(handle, "functions")?.writable) {
    lib.close()
    return ffi.dlopen(file, definitions)
  }
  const functions = Object.create(null)
  try {
    for (const [name, signature] of Object.entries(definitions)) {
      lib.getSymbol(name)
      let fn
      functions[name] = (...args) => (fn ??= lib.getFunction(name, signature))(...args)
    }
  } catch (error) {
    lib.close()
    throw error
  }
  handle.functions = functions
  return handle
}

module.exports = Object.create(ffi, { dlopen: { value: open } })

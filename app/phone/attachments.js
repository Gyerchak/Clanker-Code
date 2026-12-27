export const MiB = 1024 * 1024
export const attachmentLimits = { file: 20 * MiB, total: 36 * MiB, count: 50 }
const utf8 = new TextEncoder()

export function safeAttachmentName(value) {
  let name = String(value ?? "").split(/[\\/]/).at(-1).normalize("NFC")
    .replace(/[\p{Cc}\p{Cf}\p{Cs}<>:"|?*]+/gu, "_").trim().replace(/^\.+|[. ]+$/g, "")
  if (/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(name)) name = "_" + name
  if (!name) return "attachment"
  const extension = name.match(/\.[\p{L}\p{N}]{1,14}$/u)?.[0] ?? ""
  if (utf8.encode(name).length <= 180) return name
  const head = extension ? name.slice(0, -extension.length) : name
  let bytes = utf8.encode(extension).length, trimmed = ""
  for (const point of head) {
    bytes += utf8.encode(point).length
    if (bytes > 180) break
    trimmed += point
  }
  return (trimmed.replace(/[. ]+$/g, "") || "attachment") + extension
}

export function attachmentBytes(value) {
  const data = typeof value?.data === "string" ? value.data : ""
  return Math.max(0, Math.floor(data.length * 3 / 4) - (data.endsWith("==") ? 2 : data.endsWith("=") ? 1 : 0))
}

export function attachmentLimit(files) {
  if (files.length > attachmentLimits.count) return "A message can attach up to 50 files."
  let bytes = 0
  for (const file of files) {
    const size = attachmentBytes(file)
    if (size > attachmentLimits.file) return safeAttachmentName(file.name) + " is larger than 20 MiB."
    bytes += size
  }
  if (bytes > attachmentLimits.total) return "Attachments exceed 36 MiB for this message."
  return ""
}

function encodeAttachment(file, signal) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    const abort = () => reader.abort()
    if (signal.aborted) return reject(new Error("File read cancelled"))
    signal.addEventListener("abort", abort, { once: true })
    reader.onloadend = () => signal.removeEventListener("abort", abort)
    reader.onload = () => {
      const result = String(reader.result ?? "")
      const comma = result.indexOf(",")
      if (comma < 0) reject(new Error("Cannot encode this file"))
      else resolve(result.slice(comma + 1))
    }
    reader.onerror = reader.onabort = reject
    reader.readAsDataURL(file)
  })
}

// Reserve bytes and slots before reading. Each draft preserves its pick
// order while another tab can load or send independently.
export function createAttachmentQueue({ current, owner, files, change, error, read = encodeAttachment }) {
  const queues = new Map()
  let identity
  function confirmOwner() {
    const active = owner()
    if (active !== identity) {
      for (const queue of queues.values()) queue.abort.abort()
      queues.clear()
      identity = active
    }
    return active
  }
  const intact = (key, source, queue) => confirmOwner() === source && queues.get(key) === queue

  function pending(key = current()) {
    confirmOwner()
    return queues.get(key)?.count ?? 0
  }

  function total() {
    confirmOwner()
    let count = 0
    for (const queue of queues.values()) count += queue.count
    return count
  }

  async function add(input) {
    const key = current(), source = confirmOwner()
    let queue = queues.get(key)
    if (!queue) {
      queue = { count: 0, bytes: 0, tail: Promise.resolve(), abort: new AbortController() }
      queues.set(key, queue)
    }
    const accepted = [], issues = []
    const existing = files(key)
    let bytes = existing.reduce((sum, item) => sum + attachmentBytes(item), queue.bytes)
    let count = existing.length + queue.count
    for (const file of input) {
      if (!file || !Number.isSafeInteger(file.size) || file.size < 0) {
        issues.push("A dropped item could not be read as a file.")
        continue
      }
      const name = safeAttachmentName(file.name)
      if (file.size > attachmentLimits.file) issues.push(name + " is larger than 20 MiB.")
      else if (count >= attachmentLimits.count) issues.push("A message can attach up to 50 files.")
      else if (bytes + file.size > attachmentLimits.total) issues.push(name + " would exceed the 36 MiB attachment limit.")
      else {
        accepted.push({ file, name })
        count++
        bytes += file.size
        queue.count++
        queue.bytes += file.size
      }
    }
    if (issues.length) error([...new Set(issues)].slice(0, 3).join(" "))
    if (!accepted.length) {
      if (!queue.count) queues.delete(key)
      return
    }
    change()
    const work = async () => {
      for (const { file, name } of accepted) {
        if (!intact(key, source, queue)) return
        try {
          const data = await read(file, queue.abort.signal)
          if (!intact(key, source, queue)) return
          if (typeof data !== "string" || attachmentBytes({ data }) !== file.size) throw new Error("Incomplete file")
          const destination = files(key)
          const guard = attachmentLimit([...destination, { name, data }])
          if (guard) error(guard)
          else destination.push({ name, data })
        } catch {
          if (intact(key, source, queue)) error("Could not read " + name + ".")
        } finally {
          if (intact(key, source, queue)) {
            queue.count--
            queue.bytes -= file.size
            if (!queue.count) queues.delete(key)
            change()
          }
        }
      }
    }
    queue.tail = queue.tail.then(work, work)
    await queue.tail
  }

  return { add, pending, total }
}

export function transferFiles(transfer) {
  const files = Array.from(transfer?.files ?? [])
  const items = Array.from(transfer?.items ?? [])
  const isDirectory = item => item.kind === "file" && item.webkitGetAsEntry?.()?.isDirectory
  if (files.length && !items.some(isDirectory)) return files
  return items.filter(item => !isDirectory(item)).flatMap(item => {
    const file = item.kind === "file" && item.getAsFile?.()
    return file ? [file] : []
  })
}

function offersFiles(transfer) {
  return Array.from(transfer?.types ?? []).includes("Files") || !!transfer?.files?.length ||
    Array.from(transfer?.items ?? []).some(item => item.kind === "file")
}

export function wireAttachmentDrop(doc, target, add, error) {
  let depth = 0
  const clear = () => { depth = 0; target.classList.remove("attachment-drop-active") }
  doc.addEventListener("dragenter", event => {
    if (!offersFiles(event.dataTransfer)) return
    event.preventDefault()
    depth++
    target.classList.add("attachment-drop-active")
  })
  doc.addEventListener("dragover", event => {
    if (!offersFiles(event.dataTransfer)) return
    event.preventDefault()
    event.dataTransfer.dropEffect = "copy"
    target.classList.add("attachment-drop-active")
  })
  doc.addEventListener("dragleave", () => {
    if (depth > 0) depth--
    if (!depth) clear()
  })
  doc.addEventListener("drop", event => {
    if (!offersFiles(event.dataTransfer)) return
    event.preventDefault()
    clear()
    const items = transferFiles(event.dataTransfer)
    if (items.length) void add(items)
    else error("No readable files were dropped. Open the folder and drop individual files.")
  })
  doc.addEventListener("dragend", clear)
  doc.defaultView?.addEventListener("blur", clear)
}

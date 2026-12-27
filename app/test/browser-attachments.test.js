import test from "node:test"
import assert from "node:assert/strict"
import { attachmentBytes, attachmentLimit, createAttachmentQueue, MiB, safeAttachmentName, transferFiles, wireAttachmentDrop } from "../phone/attachments.js"

const file = (name, size, data) => ({ name, size, data })

test("browser attachments preserve UTF-8 filenames and sanitize path and portable filename hazards", () => {
  assert.equal(safeAttachmentName("folder/Żółć 🐟.png"), "Żółć 🐟.png")
  assert.equal(safeAttachmentName("../.\u0000"), "_")
  assert.equal(safeAttachmentName("nested\\hidden\\normal.txt"), "normal.txt")
  assert.equal(safeAttachmentName("CON.txt"), "_CON.txt")
  assert.equal(safeAttachmentName("broken\ud800.txt"), "broken_.txt")
  const long = safeAttachmentName("🦑".repeat(90) + ".png")
  assert(long.endsWith(".png"))
  assert(Buffer.byteLength(long, "utf8") <= 180)
  assert.equal(attachmentBytes({ data: "YQ==" }), 1)
  assert.equal(attachmentBytes({ data: "YWI=" }), 2)
  assert.equal(attachmentLimit(Array(51).fill({ data: "" })), "A message can attach up to 50 files.")
})

test("attachment queues reserve 20 MiB per file, 36 MiB overall, and 50 slots per draft", async () => {
  const { promise: reading, resolve } = Promise.withResolvers()
  const records = []
  const errors = []
  const queue = createAttachmentQueue({
    current: () => "one", owner: () => "user", files: () => records, change() {},
    error: message => errors.push(message), read: async item => item.data ?? await reading,
  })
  const pending = queue.add([
    file("oversize.png", 20 * MiB + 1), file("part-a.png", 20 * MiB), file("part-b.txt", 16 * MiB),
  ])
  await queue.add([file("one-more.txt", 1, "YQ==")])
  assert.equal(queue.pending(), 2)
  assert.match(errors.join("\n"), /larger than 20 MiB/)
  assert.match(errors.join("\n"), /36 MiB/)
  resolve("")
  await pending
  assert.equal(queue.pending(), 0)
  assert.deepEqual(records, [])
  errors.length = 0
  await queue.add(Array.from({ length: 51 }, (_, n) => file("frame " + n, 1, "YQ==")))
  assert.equal(records.length, 50)
  assert.match(errors.join("\n"), /50 files/)
  assert.equal(attachmentLimit(records), "")
})

test("slow reads retain their draft and pick order, and stale owners cannot commit files", async () => {
  let tab = "first", user = "alpha"
  const first = []
  const second = []
  const { promise: slow, resolve } = Promise.withResolvers()
  const { promise: stale, resolve: finishStale } = Promise.withResolvers()
  const queue = createAttachmentQueue({
    current: () => tab, owner: () => user, files: key => key === "first" ? first : second,
    change() {}, error: assert.fail,
    read: item => item.name === "slow.txt" ? slow : item.name === "stale.txt" ? stale : Promise.resolve(item.data),
  })
  const loading = queue.add([file("slow.txt", 1)])
  const ordered = queue.add([file("later.txt", 1, "Yg==")])
  assert.equal(queue.pending(), 2)
  tab = "second"
  assert.equal(queue.pending(), 0)
  assert.equal(queue.total(), 2)
  await queue.add([file("other.txt", 1, "Yw==")])
  assert.deepEqual(second.map(item => item.name), ["other.txt"])
  assert.deepEqual(first, [])
  resolve("YQ==")
  await Promise.all([loading, ordered])
  assert.deepEqual(first.map(item => item.name), ["slow.txt", "later.txt"])
  const pending = queue.add([file("stale.txt", 1)])
  await Promise.resolve()
  user = "bravo"
  assert.equal(queue.total(), 0)
  finishStale("Yw==")
  await pending
  assert.deepEqual(second.map(item => item.name), ["other.txt"])
})

test("file-only drop prevents navigation and handles clipboard item fallback without consuming text", () => {
  const document = new EventTarget()
  const classes = new Set()
  const target = { classList: { add: key => classes.add(key), remove: key => classes.delete(key) } }
  const picked = []
  const failures = []
  wireAttachmentDrop(document, target, files => picked.push(...files), error => failures.push(error))
  const event = (name, dataTransfer) => {
    const value = new Event(name, { cancelable: true })
    value.dataTransfer = dataTransfer
    document.dispatchEvent(value)
    return value
  }
  assert.equal(event("drop", { types: ["text/plain"], files: [] }).defaultPrevented, false)
  assert.deepEqual(picked, [])
  const image = file("clip.png", 1, "YQ==")
  const source = { types: ["Files"], items: [{ kind:"file", getAsFile: () => image }] }
  assert.deepEqual(transferFiles(source), [image])
  const folder = { kind:"file", webkitGetAsEntry:() => ({isDirectory:true}), getAsFile:() => file("folder", 0) }
  assert.deepEqual(transferFiles({ files:[image, folder.getAsFile()], items:[source.items[0], folder] }), [image])
  assert.equal(event("dragover", source).defaultPrevented, true)
  assert(classes.has("attachment-drop-active"))
  assert.equal(event("drop", source).defaultPrevented, true)
  assert.deepEqual(picked, [image])
  assert.equal(classes.size, 0)
  event("drop", { types: ["Files"], files: [] })
  assert.match(failures[0], /individual files/)
})

import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { cpSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, renameSync, rmSync, symlinkSync, writeFileSync } from "node:fs"
import { homedir } from "node:os"
import path from "node:path"
import { DatabaseSync } from "node:sqlite"
import { fileURLToPath } from "node:url"
import test from "node:test"
import { buildSync } from "esbuild"

const context = fileURLToPath(new URL("../src/context/", import.meta.url))

test("a moved box restores its own tabs, portable replay, voice links and isolated native sessions", async (t) => {
  const tests = path.join(homedir(), ".cache", "clanker-tests")
  mkdirSync(tests, { recursive: true })
  const root = mkdtempSync(path.join(realpathSync(tests), "box-history-"))
  t.after(() => rmSync(root, { force: true, recursive: true }))
  symlinkSync(fileURLToPath(new URL("../node_modules", import.meta.url)), path.join(root, "node_modules"), "junction")
  buildSync({
    bundle: true, platform: "node", format: "esm", packages: "external", outfile: path.join(root, "window.mjs"),
    stdin: { resolveDir: context, contents: `
      export { registerBox, boxHistoryDirs } from "./boxidentity.js"
      export { setApp, initTabs, restoreTabs, tabs, flushTabs } from "./tabs.js"
      export { config, flushConfig } from "./config.js"
      export { readConversation, restoreVoiceLinks, saveVoiceLinks, writeConversation } from "./conversations.js"
      export { listHarnessSessions, nativeHistory } from "./harnesssessions.js"
      export { storeVoicePCM } from "./voicenote.js"
      export { officeCatalog, inspectRoom } from "./gameoffice.js"
    ` },
  })
  const old = path.join(root, "Before")
  const moved = path.join(root, "After")
  const clone = path.join(root, "Copy")
  const state = (box) => path.join(box, "sessions", "state")
  const registry = path.join(root, "shared")
  function run(box, commands, env = {}) {
    const script = `
      import assert from "node:assert/strict"
      import path from "node:path"
      globalThis.fetch = () => Promise.reject(new Error("offline test"))
      const w = await import("./window.mjs")
      const old = ${JSON.stringify(old)}
      const cwd = ${JSON.stringify(box)}
      ${commands}
    `
    const child = spawnSync(process.execPath, ["--conditions=browser", "--input-type=module", "-e", script], {
      env: {
        ...process.env,
        XDG_CONFIG_HOME: path.join(root, "config"),
        XDG_CACHE_HOME: path.join(root, "cache"),
        XDG_DATA_HOME: path.join(root, "data"),
        XDG_STATE_HOME: state(box),
        CLANKER_SHARED_STATE: registry,
        CLANKER_BOX_DIR: box,
        CLANKER_BOX_ID: "",
        CLANKER_MAIN_CONFIG: "",
        CLAUDE_CONFIG_DIR: path.join(root, "empty-claude"),
        CODEX_HOME: path.join(root, "empty-codex"),
        DSH_HOME: path.join(root, "empty-dsh"),
        ...env,
      },
      cwd: root, encoding: "utf8", timeout: 15000,
    })
    assert.ifError(child.error)
    assert.equal(child.status, 0, child.stderr)
    return child.stdout
  }
  mkdirSync(path.join(old, "box", "scripts"), { recursive: true, mode: 0o700 })
  mkdirSync(path.join(state(old), "clanker-code"), { recursive: true, mode: 0o700 })
  writeFileSync(path.join(old, "box", "scripts", "clanker-box.sh"), "#!/bin/sh\n", { mode: 0o700 })
  const home = path.join(old, "sessions", "harnesses", "codex")
  const rollout = path.join(home, "sessions", "rollout.jsonl")
  mkdirSync(path.dirname(rollout), { recursive: true, mode: 0o700 })
  const codexId = "codex-old"
  const unrelated = "codex-unrelated"
  const db = new DatabaseSync(path.join(home, "state_5.sqlite"))
  try {
    db.exec("create table threads (id text primary key, cwd text, name text, rollout_path text, updated_at integer)")
    const insert = db.prepare("insert into threads values (?, ?, ?, ?, ?)")
    insert.run(codexId, old, "Original Codex chat", rollout, 123)
    insert.run(unrelated, path.join(root, "Other"), "Other chat", rollout, 124)
  } finally { db.close() }
  const rawRollout = JSON.stringify({ type: "response_item", payload: { type: "message", role: "user", content: "Recorded before move" } }) + "\n"
  writeFileSync(rollout, rawRollout)
  const id = run(old, `
    const identity = w.registerBox(cwd)
    const voice = w.storeVoicePCM(Buffer.from([0, 0, 4, 0]))
    const messages = [{ type: "user", id: "original-message", text: "Recorded before move", voiceNotes: [voice] }]
    w.writeConversation("portable-old", cwd, "acode", messages)
    w.saveVoiceLinks("codex-old", cwd, messages)
    console.log(identity.id)
  `).trim()
  assert.match(id, /^[a-f0-9]{32}$/)
  renameSync(old, moved)
  run(moved, `
    assert.deepEqual(w.boxHistoryDirs(cwd), [cwd, old])
    const box = w.registerBox(cwd)
    assert.equal(box.id, ${JSON.stringify(id)})
    const visible = w.listHarnessSessions(cwd)
    assert.deepEqual(visible.map(r => r.sessionId).sort(), ["codex-old", "portable-old"])
    assert.equal(w.nativeHistory("codex", "codex-unrelated", cwd), undefined)
    const native = w.nativeHistory("codex", "codex-old", cwd)
    assert.equal(native[0].text, "Recorded before move")
    assert.equal(native[0].voiceNotes[0].duration, 2 / 16000)
    assert.equal(w.readConversation("portable-old", cwd)[0].text, native[0].text)

    w.config.tabs = { [old]: { open: ["codex-old", "portable-old", "unknown"], active: "codex-old" } }
    w.config.sessionEngines = { "codex-old": "codex", "portable-old": "acode" }
    w.setApp("cwd", cwd)
    w.initTabs()
    assert.equal(await w.restoreTabs({ keepActive: true }), true)
    assert.deepEqual(w.tabs().map(tab => tab.store.sessionID).filter(Boolean).sort(), ["codex-old", "portable-old"])
    w.flushTabs()
    w.flushConfig()
    assert.ok(w.config.tabs["box:" + box.id + ":"])
  `)
  assert.equal(readFileSync(path.join(moved, path.relative(old, rollout)), "utf8"), rawRollout)
  cpSync(moved, clone, { recursive: true })
  run(clone, `
    const box = w.registerBox(cwd)
    assert.notEqual(box.id, ${JSON.stringify(id)})
    assert.deepEqual(w.boxHistoryDirs(cwd), [cwd])
    assert.deepEqual(w.listHarnessSessions(cwd), [])
    assert.equal(w.readConversation("portable-old", cwd), undefined)
    const rows = [{ type: "user", id: "original-message", text: "Recorded before move" }]
    assert.equal(w.restoreVoiceLinks("codex-old", cwd, rows)[0].voiceNotes, undefined)
  `)
  mkdirSync(old)
  run(moved, `
    assert.deepEqual(w.boxHistoryDirs(cwd), [cwd])
    assert.deepEqual(w.listHarnessSessions(cwd), [])
  `)

  const ordinary = path.join(root, "Ordinary")
  const mainHome = path.join(root, "data", "clanker-code", "harnesses", "codex")
  const linkedRollouts = path.join(mainHome, "sessions")
  const customRollouts = path.join(root, "custom-rollouts")
  mkdirSync(ordinary)
  mkdirSync(mainHome, { recursive: true })
  mkdirSync(customRollouts)
  symlinkSync(customRollouts, linkedRollouts, "junction")
  writeFileSync(path.join(customRollouts, "rollout.jsonl"), rawRollout)
  const ordinaryDb = new DatabaseSync(path.join(mainHome, "state_5.sqlite"))
  try {
    ordinaryDb.exec("create table threads (id text primary key, cwd text, rollout_path text)")
    ordinaryDb.prepare("insert into threads values (?, ?, ?)").run("ordinary", ordinary, path.join(linkedRollouts, "rollout.jsonl"))
  } finally { ordinaryDb.close() }
  run(ordinary, `
    assert.equal(w.nativeHistory("codex", "ordinary", cwd)[0].text, "Recorded before move")
  `, { CLANKER_BOX_DIR: "", XDG_STATE_HOME: path.join(root, "ordinary-state") })

  await t.test("Studio keeps Codex workers under their parent even with portable copies", () => {
    const db = new DatabaseSync(path.join(mainHome, "state_5.sqlite"))
    try {
      db.exec(`
        ALTER TABLE threads ADD COLUMN agent_nickname TEXT;
        ALTER TABLE threads ADD COLUMN attached_thread_parent_id TEXT;
        ALTER TABLE threads ADD COLUMN source TEXT;
        ALTER TABLE threads ADD COLUMN name TEXT;
        UPDATE threads SET name = 'Main session';
        CREATE TABLE thread_spawn_edges(parent_thread_id TEXT, child_thread_id TEXT);
        INSERT INTO thread_spawn_edges VALUES ('ordinary','edge');
      `)
      const add = db.prepare("INSERT INTO threads (id,cwd,name,agent_nickname,attached_thread_parent_id,source) VALUES (?,?,?,?,?,?)")
      add.run("edge", ordinary, "Worker with title", "Atlas", null, "cli")
      add.run("nested", ordinary, "Nested worker", "Moss", "edge", null)
      add.run("source", ordinary, "Older worker", null, null, "subagent")
      add.run("separate", ordinary, "Subagent design", null, null, "cli")
    } finally { db.close() }
    run(ordinary, `
      w.setApp("cwd", cwd)
      const children = ["edge", "nested", "source"]
      for (const id of children) w.writeConversation(id, cwd, "clanker", [{type:"user", text:"Worker task"}])
      const portable = new Set(w.listHarnessSessions(cwd).map(row => row.sessionId))
      assert.ok(children.every(id => portable.has(id)))
      const catalog = await w.officeCatalog()
      assert.deepEqual(catalog.sessions.map(s => s.id).sort(), ["ordinary", "separate"])
      for (const child of children) assert.equal(await w.inspectRoom(child), undefined)
      const room = await w.inspectRoom("ordinary")
      assert.equal(room.agents[0], "Codex")
      assert.equal(room.agentKeys[0], "0")
      assert.deepEqual(room.crew.map(w=>w.name.replace(/^↳ /, "")).sort(), ["Atlas", "Moss"])
    `, { CLANKER_BOX_DIR: "", XDG_STATE_HOME: path.join(root, "studio-state") })
  })

  await t.test("Studio restores Claude launches separately from the portable chat", () => {
    const folder = path.join(root, "empty-claude", "projects", path.resolve(ordinary).replace(/[^a-zA-Z0-9]/g, "-"))
    mkdirSync(folder, {recursive:true})
    const id = "77777777-1111-2222-3333-444444444444"
    writeFileSync(path.join(folder, id+".jsonl"), JSON.stringify({
      uuid:"turn", type:"assistant", message:{content:[{type:"tool_use",id:"w1",name:"Agent",input:{subagent_type:"Design"}}]},
    })+"\n")
    run(ordinary, `
      w.setApp("cwd", cwd)
      const id = ${JSON.stringify(id)}
      w.writeConversation(id, cwd, undefined, [{type:"assistant",parts:[{type:"text", text:"Portable answer"}]}])
      await w.officeCatalog()
      const room = await w.inspectRoom(id)
      assert.deepEqual(room.agents, ["Claude","Design"])
      assert.deepEqual(room.messages.map(m=>m.text), ["Portable answer"])
    `, { CLANKER_BOX_DIR: "", XDG_STATE_HOME: path.join(root, "studio-state") })
  })
})

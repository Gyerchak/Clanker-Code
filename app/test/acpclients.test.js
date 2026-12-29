import test from "node:test"
import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { buildSync } from "esbuild"
import { acpClients, clientProfile } from "../src/context/acpclients.js"
import { effortChoices, instantEffort, isSolInstant } from "../src/context/solinstant.js"

test("each additional ACP harness uses its own native setup and profile", () => {
  const commands = acpClients.map(h => [[h.bin, ...h.args].join(" "), [h.bin, ...h.setup].join(" ")])
  assert.deepEqual(commands, [
    ["vibe-acp", "vibe-acp --setup"], ["omp acp", "omp login"],
    ["hermes acp", "hermes acp --setup"], ["agy acp", "agy acp --login"],
  ])
  const dir = "/a box/with spaces"
  assert.deepEqual(clientProfile("vibe", dir).env, { VIBE_HOME: dir })
  assert.deepEqual(clientProfile("hermes", dir).env, { HERMES_HOME: dir })
  assert.deepEqual(clientProfile("omp", dir).env, { PI_CODING_AGENT_DIR: dir })
  assert.deepEqual(clientProfile("antigravity", dir).args, ["--gemini-dir", dir, "--disable-telemetry"])
  assert.equal(clientProfile("codex", dir), undefined)
})

test("Sol-Instant requires a genuine Codex ID and retains the native wire effort", () => {
  const levels = ["low", "medium", "high"]
  for (const id of ["codex/gpt-6.2-sol", "openai/sol-instant", "omp/openai/sol-instant", "codex/sol-instant-extra"]) {
    assert.equal(isSolInstant(id), false)
    assert.deepEqual(effortChoices(id, levels), levels)
  }
  for (const id of ["codex/sol-instant", "codex/gpt-6.2-sol-instant"]) {
    assert.deepEqual(effortChoices(id, levels), [])
    assert.deepEqual(effortChoices(id, ["low", "instant", "high"]), ["instant"])
    assert.deepEqual(effortChoices(id, ["none"]), ["none"])
  }
  assert.equal(instantEffort([]), undefined)
})

// Bundle just the CLI-independent modules. Use an isolated child so the
// fixtures cannot inherit a developer's real credentials or state.
test("ACP discovery preserves nested IDs, isolates profiles and indexes only saved chats", t => {
  const root = mkdtempSync(path.join(tmpdir(), "clanker acp "))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const adapter = path.join(root, "fixture.mjs")
  writeFileSync(adapter, `
    import { createInterface } from "node:readline"
    const home = process.env.VIBE_HOME
    const model = "team/provider/model"
    for await (const line of createInterface({ input: process.stdin })) {
      const { id, method, params } = JSON.parse(line)
      let result = {}
      if (method === "initialize") result = { agentCapabilities: { sessionCapabilities: { close: {} } } }
      else if (method === "session/new" && params.cwd === home + (process.platform === "win32" ? "\\\\" : "/") + "discovery")
        result = { sessionId: "probe", configOptions: [
          { id: "selector", category: "model", currentValue: model, options: [{ group: "team", name: "Team", options: [{ value: model, name: "Model" }] }] },
          { id: "thinking", category: "thought_level", currentValue: "off", options: [{ value: "off" }] },
        ] }
      else if (method !== "session/close") process.exit(2)
      console.log(JSON.stringify({ jsonrpc: "2.0", id, result }))
    }
  `)
  const outfile = path.join(root, "check.mjs")
  buildSync({ bundle: true, format: "esm", platform: "node", outfile, stdin: {
    resolveDir: fileURLToPath(new URL("../src/context/", import.meta.url)),
    contents: `
      import assert from "node:assert/strict"
      import path from "node:path"
      import { harnessById, harnessSetup, harnessLaunch, discoverHarness } from "./harnesses"
      import { writeConversation, forgetConversation } from "./conversations"
      import { listHarnessSessions } from "./harnesssessions"
      const cwd = process.cwd()
      const h = { ...harnessById("vibe"), bin: "node", args: [path.join(cwd, "fixture.mjs")] }
      const setup = harnessSetup(h)
      const launch = harnessLaunch(h, () => assert.fail("unexpected shared credential lookup"))
      assert.deepEqual(setup.env, launch.env)
      assert.equal(launch.env.VIBE_HOME, path.join(cwd, "box", "sessions", "harnesses", "vibe"))
      const entry = await discoverHarness(h)
      assert.equal(entry.error, undefined)
      assert.deepEqual(entry.models, [{ id: "team/provider/model", name: "Team · Model" }])
      assert.deepEqual(entry.efforts, ["off"])
      assert.deepEqual(listHarnessSessions(cwd, ["probe"]), [])
      writeConversation("local-id", cwd, "hermes", [{ type: "user", text: "First prompt" }])
      assert.equal(listHarnessSessions(cwd, ["local-id"])[0].engine, "hermes")
      assert.deepEqual(listHarnessSessions(path.dirname(cwd), ["local-id"]), [])
      forgetConversation("local-id")
      assert.deepEqual(listHarnessSessions(cwd, ["local-id"]), [])
    `,
  } })
  const check = spawnSync(process.execPath, [outfile], { cwd: root, encoding: "utf8", timeout: 10000,
    env: { HOME: root, USERPROFILE: root, XDG_CONFIG_HOME: root, XDG_STATE_HOME: root, XDG_DATA_HOME: root,
      CLANKER_BOX_DIR: path.join(root, "box"), PATH: path.dirname(process.execPath), SystemRoot: process.env.SystemRoot } })
  assert.ifError(check.error)
  assert.equal(check.status, 0, check.stderr)
})

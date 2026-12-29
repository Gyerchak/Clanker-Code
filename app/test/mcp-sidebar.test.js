import test from "node:test"
import assert from "node:assert/strict"
import { mcpSidebar } from "../src/context/mcp-sidebar.js"

test("the sidebar shows every server and counts only connected or shared servers as active", () => {
  const servers = ["connected", "shared", "pending", "failed", "disabled", "needs-auth", "missing"]
    .map((status, i) => ({ name: i ? "server-" + i : "github", status }))
  const view = mcpSidebar(servers, true)
  assert.equal(view.active, 2)
  assert.equal(view.failed, 3)
  assert.equal(view.total, servers.length)
  assert.equal(view.rows[0].name, "GitHub")
  assert.deepEqual(view.rows.map(row => row.status), ["Connected", "Shared", "Connecting", "Failed", "Off", "Needs auth", "Command missing"])
  assert.deepEqual(view.rows.map(row => row.tone), ["success", "success", "muted", "error", "muted", "error", "error"])
  assert.deepEqual(mcpSidebar([], true), { active: 0, failed: 0, total: 0, rows: [] })
})

test("remote clients get no server list and local clients get only display fields", () => {
  const servers = [{ name: "https://private.invalid", status: "raw diagnostic", error: "secret", env: { KEY: "secret" } }]
  assert.equal(mcpSidebar(servers), undefined)
  assert.equal(mcpSidebar(servers, false), undefined)
  assert.deepEqual(mcpSidebar(servers, true).rows, [{ name: "MCP server", status: "Unknown", tone: "muted" }])
})

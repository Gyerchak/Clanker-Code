import test from "node:test"
import assert from "node:assert/strict"
import { agentIdentity } from "../phone/tree.js"
import { workerColumns, workerFields, workerHeading, workerName, workerPreview } from "../src/context/worker-columns.js"

const worker = agentIdentity({ kind:"subagent", harness:"Codex", model:"codex/gpt-6.3-astra", variant:"high" })
const row = { title:"↳ Reviewer Subagent — Inspect the timing", worker, footer:"1 tool · 4,321 ctx" }
const tool = { title:"Read · example.js", footer:"Read" }

test("worker columns share a width budget and leave normal tool rows alone", () => {
  assert.equal(workerColumns(96, [tool]), undefined)
  assert.equal(workerName(row.title), "↳ Reviewer")
  assert.equal(worker.label, "Codex · gpt-6.3-astra · high")
  for (const width of [68, 96, 124]) {
    const grid = workerColumns(width, [row,tool])
    assert.equal(grid.name + grid.harness + grid.model + grid.variant + grid.detail + 4*grid.gap, width)
    assert.equal(workerFields(worker,grid).model, "gpt-6.3-astra")
    for (const kind of ["Subagents","Remote agents"]) {
      for (const end of ["running","finished","saved"]) {
        const heading = workerHeading(kind + " · " + end, grid)
        assert.ok(heading.length <= grid.name + 2)
        assert.ok(heading.endsWith(end))
      }
    }
    assert.equal(workerPreview(row,grid), width === 68 ? "Inspect the timing" : undefined)
    assert.equal(workerPreview(tool,grid), undefined)
  }
  assert.equal(workerColumns(42,[row]).stacked, true)
})

test("compact worker rows retain the exact settings for search and inspection", () => {
  const agent = agentIdentity({worker:true,harness:"Claude Code",model:"gateway/claude-sonnet-5-5#medium"})
  assert.deepEqual(workerFields(agent,{harness:7,model:13}),{harness:"Claude",model:"Sonnet 5.5",variant:"medium"})
  assert.equal(agent.label,"Claude Code · gateway/claude-sonnet-5-5 · medium")
  assert.equal(agentIdentity({kind:"tool",harness:"Codex",model:"x"}), null)
  const missing = agentIdentity({worker:true,harness:"OpenCode"},{model:"parent",effort:"high"})
  assert.equal(missing.label,"OpenCode · Unknown model · Unknown")
})

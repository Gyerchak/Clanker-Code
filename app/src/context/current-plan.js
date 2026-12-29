// Plan events are snapshots, not deltas. Anchor the latest one after the
// parts already received so a removal cannot expose an older proposal.
export function recordPlan(turn, plan) {
  turn.planSnapshot = {
    id: plan.planId, after: turn.parts.length,
    ...(plan.type === "markdown" ? { markdown: plan.content } : { entries: plan.entries }),
  }
}

export function removePlan(turn, id) {
  if (!turn?.planSnapshot || (id != null && id !== turn.planSnapshot.id)) return
  // A later tool or assistant list can already have superseded this event.
  turn.planSnapshot = { after: turn.planSnapshot.after }
}

function checklist(entries) {
  const items = []
  for (const entry of entries) {
    const value = entry?.content ?? entry?.step
    const content = typeof value === "string" && value.trim()
    if (!content) continue
    const status = entry.status === "completed" || entry.status === "in_progress" ? entry.status : "pending"
    items.push({ content, status })
  }
  if (items.length) return { items, done: items.filter(item => item.status === "completed").length }
}

const heading = /^(?:(?:my|our|implementation|proposed|action|work|mój|nasz|proponowany|aktualny) )?plan(?: (?:of action|działania|pracy|wdrożenia|implementacji|realizacji))?\s*[:：]?$/i
const step = /^\s*(?:[-*+]\s+|\d+[.)]\s+|(?=\[[ xX✓~>•-]\]))(?:\[([ xX✓~>•-])\]\s*)?(.+)$/

// Only promote a labelled list, a literal checklist or a proposed_plan
// block from ordinary replies. Code samples and incidental lists stay put.
function markdownPlan(text, explicit = false) {
  if (typeof text !== "string" || !text.trim()) return
  if (!explicit && !/plan|\[[ xX✓~>•-]\]/i.test(text)) return
  const lines = text.trim().split(/\r?\n/)
  let fence, block, section = explicit, start = 0, end = lines.length
  const items = []
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim()
    const marker = line.match(/^(?:```|~~~)/)?.[0]
    if (marker) {
      if (!fence) fence = marker
      else if (fence === marker) fence = undefined
      continue
    }
    if (fence) continue
    if (!explicit && (line === "<proposed_plan>" || heading.test(line.replace(/^#{1,6}\s+/, "").replace(/\*\*/g, "")))) {
      section = true
      block = line === "<proposed_plan>"
      start = i + 1
      end = lines.length
      items.length = 0
      continue
    }
    if (!explicit && section && (line === "</proposed_plan>" || (!block && /^#{1,6}\s/.test(line)))) {
      section = false
      end = i
      continue
    }
    if (!section && start) continue
    const match = line.match(step)
    if (!match || (!section && !match[1])) continue
    const status = /[xX✓]/.test(match[1]) ? "completed" : match[1] && match[1] !== " " ? "in_progress" : "pending"
    items.push({ content: match[2], status })
  }
  const plan = checklist(items)
  const source = lines.slice(start, end).join("\n").trim()
  if (!plan) return (explicit || block) && source ? { markdown: source } : undefined
  // Keep the full proposal available when it also contains context or notes.
  if ((explicit || start) && lines.slice(start, end).some(line =>
    line.trim() && !step.test(line) && !heading.test(line.replace(/^#{1,6}\s+/, "")))) plan.markdown = source
  return plan
}

const cached = new WeakMap()
function textPlan(part) {
  const { text, plan } = part
  const last = cached.get(part)
  if (last && last.text === text && last.plan === plan) return last.value
  const value = markdownPlan(text, !!plan)
  cached.set(part, { text, plan, value })
  return value
}

// Read backwards only through this request. History, subagent messages,
// reasoning, tool output and pending queue entries are never plan sources.
export function latestPlan(messages) {
  for (let i = messages.length - 1; i >= 0; i--) {
    const turn = messages[i]
    if (turn.type === "user" && !turn.unsent && !turn.queued && !["hold", "scheduled", "steered"].includes(turn.followup)) return
    if (turn.type !== "assistant") continue
    const snapshot = turn.planSnapshot
    for (let j = turn.parts.length - 1; j >= (snapshot?.after ?? 0); j--) {
      const part = turn.parts[j]
      if (part.type === "text") {
        const plan = textPlan(part)
        if (plan || part.plan) return plan
      }
      if (part.type !== "tool") continue
      if (part.name === "ExitPlanMode" && typeof part.input?.plan === "string") {
        const plan = markdownPlan(part.input.plan, true)
        if (plan) plan.approval = part.status === "completed" ? "Approved" : part.status === "error" ? "Rejected" : "Awaiting approval"
        return plan
      }
      if (part.name === "update_plan" && Array.isArray(part.input?.plan) && part.status !== "error")
        return checklist(part.input.plan)
      if (["TodoWrite", "todowrite", "mcp__clanker__todowrite", "mcp__acode__todowrite"].includes(part.name) && Array.isArray(part.input?.todos) && part.status !== "error")
        return checklist(part.input.todos)
    }
    if (snapshot) return snapshot.entries ? checklist(snapshot.entries) : markdownPlan(snapshot.markdown, true)
  }
}

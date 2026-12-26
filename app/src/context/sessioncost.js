import { estimateText } from "./setupchoices.js"

const num = n => Number.isFinite(n) ? n.toLocaleString("en-US") : "unreported"
const usd = value => Number.isFinite(value) ? "$" + value.toFixed(4) : "unpriced"
const estimate = text => "≈" + num(estimateText(text))
const size = blocks => blocks.filter(Boolean).join("\n\n")
const title = text => text.replace(/[#\r\n]/g, " ").trim().slice(0, 100)

// These are three different quantities. A context gauge, a future request
// and earlier billable events must never be added into one larger total.
export function sessionCostReport({ store, parts, pending, tools, draft, queue, usage }) {
  const working = size(parts.map(p => p.text))
  const extra = size(pending)
  const schema = tools.length ? JSON.stringify(tools) : ""
  let body = draft.text || ""
  for (const [key, text] of draft.pastes) body = body.replace(key, () => text)
  const files = [...draft.attachments].filter(([key, file]) => file && draft.text.includes(key)).map(([,file]) => file)
  const waiting = queue.map(item => size([item.text, ...(item.attachments ?? []).map(file => file.text)]))
  const attachmentText = size(files.map(file => file.text))
  const next = size([working, extra, schema, body, attachmentText])
  const text = [
    "# Session Token Costs .md",
    "## Usage so far",
    "Context window · " + (store.context?.estimated ? "≈" : "") + num(store.context?.tokens) + (store.context?.max ? " / " + num(store.context.max) : ""),
  ]
  if (usage) {
    const n = usage.total
    text.push("All turns · " + num(n.tokens) + " tokens · " + usd(n.total) + (n.estimated === false ? " reported API value" : " estimated API value") + (n.partial ? " (partial)" : ""),
      "Input " + num(n.input) + " including " + num(n.cached) + " cache reads and " + num(n.write) + " cache writes. Output " + num(n.output) + ".",
      "Main " + num(n.tokens - n.subTokens) + " · workers " + num(n.subTokens) + " · workers included once.",
      ...[usage.current, ...usage.others].filter(row=>row.tokens || row.total).map(row=>"- " + title(row.label) + " · " + num(row.tokens) + " tokens · " + usd(row.total) + (row.partial ? " (partial)" : "")))
    if(n.missing) text.push(num(n.missing) + " tokens lack pricing. Their cost is unknown.")
    if(usage.models?.length) {
      text.push("### Recorded models", "These rows break down the same total. Streaming tokens can arrive before their model breakdown.",
        ...usage.models.map(row => "- " + title([row.provider,row.model].filter(Boolean).join(" / ") || "Unknown model") +
          " · " + num(row.tokens) + " tokens · " + (row.tokens && row.missing===row.tokens ? "unpriced" : usd(row.total)) + (row.partial ? " (partial)" : "")))
    }
  } else text.push("No usage records for this session yet.")
  text.push("## Local inventory · " + estimate(next) + " tokens",
    "Estimated from available text and tool schemas. Active instructions can already be in context. Their full size is not a new charge on every turn.",
    ...parts.map(p => "- " + title(p.id) + " · " + estimate(p.text)),
    "- Pending notes and memory · " + estimate(extra),
    "- Local tool definitions (" + tools.length + ") · " + estimate(schema),
    "- Draft including expanded pastes · " + estimate(body),
    "- Text attachments · " + estimate(attachmentText),
    "- Attachments with provider-specific token cost · " + files.filter(f=>!f.text).length,
    "## Waiting prompts · separate from the draft",
    ...queue.map((item, index) => "- " + (index + 1) + " · " + (item.followup || "queued") + " · " + estimate(waiting[index]) + " text tokens · " + (item.attachments?.length ?? 0) + " attachment(s)"),
    queue.length ? "Waiting text · " + estimate(size(waiting)) + " tokens" : "No waiting prompts.",
    "Display controls, timers and local browsing cost zero inference tokens. Provider system instructions, private tool schemas and media can have unreported costs. Use /spend for measured totals.",
    "## Active instructions", working || "(empty)")
  return text.join("\n\n")
}

export const escape = (text) => String(text ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c])
// Separate destinations before emphasis processing so formatting cannot alter a link target.
const links = /(?<![!\\])\[([^\]\n]+)\]\((?:<([^<>\n]+)>|((?:\\[()]|\([^()\n]*\)|[^()\n])+))\)/g

export const stripFileLine = (href) => href.replace(/(?:#(?:L)?\d+(?:(?:-L?|:)\d+)?|:\d+(?::\d+)?)$/i, "")

export function isLocalFileHref(href) {
  if (typeof href !== "string" || !href || href.length > 4096 || /^[#?]|^[\\/]{2}|[\x00-\x1f\x7f]/.test(href)) return false
  const destination = stripFileLine(href)
  return /^file:\/\/(?:localhost)?\//i.test(destination) || /^[a-z]:[\\/]/i.test(destination) || !/^[a-z][a-z\d+.-]*:/i.test(destination)
}

const emphasis = (text) => text.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
  .replace(/(^|[^*])\*([^*\n]+)\*/g, "$1<em>$2</em>")

function inline(text, fileLink) {
  const spans = []
  const hold = (html) => `\u0000${spans.push(html) - 1}\u0000`
  const restore = (_, index) => spans[Number(index)]
  const source = text.replace(/\u0000/g, "\ufffd").replace(/`([^`]+)`/g, (_, code) => hold(`<code>${escape(code)}</code>`))
  const linked = source.replace(links, (match, label, enclosed, plain) => {
    const href = (enclosed ?? plain).trim().replace(/\\([()])/g, "$1")
    if (/\u0000/.test(href)) return match
    const caption = emphasis(escape(label)).replace(/\u0000(\d+)\u0000/g, restore)
    if (/^https?:\/\/[^\s]+$/i.test(href)) return hold(`<a href="${escape(href)}" target="_blank" rel="noreferrer">${caption}</a>`)
    if (fileLink && href && isLocalFileHref(href)) return hold(fileLink(href, caption))
    return match
  })
  return emphasis(escape(linked)).replace(/\u0000(\d+)\u0000/g, restore)
}
export function markdown(source, fileLink) {
  const formatInline = (line) => inline(line, fileLink)
  const out = []
  const lines = String(source ?? "").replace(/\r/g, "").split("\n")
  let i = 0
  let list
  const closeList = () => {
    if (list) out.push(`</${list}>`)
    list = undefined
  }
  while (i < lines.length) {
    const line = lines[i]
    const fence = line.match(/^ {0,3}(`{3,}|~{3,})\s*(\w*)/)
    if (fence) {
      closeList()
      const code = []
      i++
      const closing = new RegExp(`^ {0,3}${fence[1][0]}{${fence[1].length},}\\s*$`)
      while (i < lines.length && !closing.test(lines[i])) code.push(lines[i++])
      i++
      out.push(`<pre><button class="copy">copy</button><code data-lang="${escape(fence[2])}">${escape(code.join("\n"))}</code></pre>`)
      continue
    }
    const heading = line.match(/^(#{1,4})\s+(.*)/)
    if (heading) {
      closeList()
      out.push(`<h${heading[1].length}>${formatInline(heading[2])}</h${heading[1].length}>`)
    } else if (/^\s*[-*]\s+/.test(line) || /^\s*\d+[.)]\s+/.test(line)) {
      const kind = /^\s*\d/.test(line) ? "ol" : "ul"
      if (list !== kind) {
        closeList()
        out.push(`<${kind}>`)
        list = kind
      }
      out.push(`<li>${formatInline(line.replace(/^\s*([-*]|\d+[.)])\s+/, ""))}</li>`)
    } else if (/^>\s?/.test(line)) {
      closeList()
      out.push(`<blockquote>${formatInline(line.replace(/^>\s?/, ""))}</blockquote>`)
    } else if (/^\|.*\|\s*$/.test(line)) {
      closeList()
      const rows = []
      while (i < lines.length && /^\|.*\|\s*$/.test(lines[i])) rows.push(lines[i++])
      const cells = (row) => row.trim().replace(/^\||\|$/g, "").split("|").map((cell) => cell.trim())
      const body = rows.filter((row) => !/^\|[\s:|-]+\|$/.test(row.trim()))
      out.push(`<table>${body.map((row, index) => `<tr>${cells(row).map((cell) => (index ? `<td>${formatInline(cell)}</td>` : `<th>${formatInline(cell)}</th>`)).join("")}</tr>`).join("")}</table>`)
      continue
    } else if (!line.trim()) closeList()
    else {
      closeList()
      const para = [line]
      while (i + 1 < lines.length && lines[i + 1].trim() && !/^( {0,3}(?:`{3,}|~{3,})|#{1,4}\s|\s*[-*]\s|\s*\d+[.)]\s|>|\|)/.test(lines[i + 1])) para.push(lines[++i])
      out.push(`<p>${formatInline(para.join("\n")).replace(/\n/g, "<br>")}</p>`)
    }
    i++
  }
  closeList()
  return out.join("")
}

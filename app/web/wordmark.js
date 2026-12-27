// The same half-block lettering is used by the terminal and browser.
// Each character occupies one column and two pixels. _ and ^ shade the
// lower counters of the letters, ~ is the shadow under the arch of n.
const glyphs = {
  C: ["█▀▀▀", "█   ", "█___", "▀▀▀▀"],
  l: ["▄ ",   "█ ",   "█ ",   "▀▀"],
  a: ["    ", "▀▀▀█", "█^^█", "▀▀▀▀"],
  n: ["    ", "█▀▀▄", "█__█", "▀~~▀"],
  k: ["▄   ", "█ ▄▀", "█▀▄ ", "▀  ▀"],
  e: ["    ", "█▀▀█", "█^^^", "▀▀▀▀"],
  r: ["   ",  "█▀▀",  "█  ",  "▀  "],
  o: ["    ", "█▀▀█", "█__█", "▀▀▀▀"],
  d: ["   ▄", "█▀▀█", "█__█", "▀▀▀▀"],
}

function makeRows(compact) {
  function word(label, row) {
    return Array.from(label, letter => {
      const line = glyphs[letter][row]
      if (!compact) return line
      if (letter === "k") return ["▄  ", "█▄▀", "█▀▄", "▀ ▀"][row]
      return line[0] + line.slice(2)
    }).join(" ")
  }
  return Array.from({length:4}, (_, i) => [word("Clanker", i), word("Code", i)])
}

export const wordmark = makeRows(false)
export const compactWordmark = makeRows(true)
export const markWidth = rows => rows[0][0].length + 1 + rows[0][1].length

// Draw the terminal pixels as four scalable paths. A browser's monospace
// font can leave seams between blocks, especially at fractional zoom.
export function wordmarkSVG() {
  const ns = "http://www.w3.org/2000/svg"
  const masks = { "█":"11", "▀":"10", "▄":"01", "_":"22", "^":"12", "~":"20" }
  const svg = document.createElementNS(ns, "svg")
  svg.setAttribute("viewBox", "0 0 " + markWidth(wordmark) + " 7")
  svg.setAttribute("aria-hidden", "true")
  svg.setAttribute("shape-rendering", "crispEdges")
  for (const side of [0, 1]) {
    const paths = ["", ""]
    const left = side ? wordmark[0][0].length + 1 : 0
    for (const [row, line] of wordmark.entries()) {
      for (let index = 0; index < line[side].length; index++) {
        const mask = masks[line[side][index]]
        if (!mask) continue
        for (const half of [0, 1]) {
          const ink = Number(mask[half])
          if (ink) paths[ink-1] += "M" + (left+index) + " " + (row*2+half) + "h1v1h-1Z"
        }
      }
    }
    for (const [layer, d] of paths.entries()) {
      const path = document.createElementNS(ns, "path")
      path.setAttribute("d", d)
      path.setAttribute("fill", side ? "var(--text)" : "var(--muted)")
      if (layer) path.setAttribute("opacity", ".25")
      svg.append(path)
    }
  }
  return svg
}

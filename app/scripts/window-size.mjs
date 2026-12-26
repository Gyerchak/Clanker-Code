import { sidebarWidth } from "../src/context/sidebar-layout.js"

// Use the sidebar at the original width, before widening the terminal.
const match = /^(\d{1,5})x(\d{1,5})$/.exec(process.argv[2])
if (match) {
  const columns = Number(match[1]), lines = Number(match[2])
  const width = columns + sidebarWidth(columns)
  if (columns >= 80 && width <= 65535 && lines > 0 && lines <= 65535) console.log(width + "x" + lines)
}

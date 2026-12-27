import { TextAttributes } from "@opentui/core"
import { theme } from "../context/theme"

export function Logo() {
  return (
    <text attributes={TextAttributes.BOLD} fg={theme.text} selectable={false} wrapMode="none">
      <span style={{ fg: theme.primary }}>Clanker</span>Code
    </text>
  )
}

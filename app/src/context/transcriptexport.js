import path from "node:path"
import { writeFile } from "node:fs/promises"

// Export the whole loaded branch, independent of the UI's mounted row window.
// Never serialize raw provider events, reasoning, audio paths or tool payloads.
export function jsonTranscript(session, textWithPaths) {
  const messages = []
  for (const row of session.messages) {
    if (session.revert?.messageID && row.id === session.revert.messageID) break
    const {type} = row
    if (type === "user") {
      const delivery = row.unsent ? "held" : row.queued ? "queued" : "sent"
      messages.push({type, time:row.time, delivery, text:textWithPaths(row.text, row.attachments),
        voiceNotes:row.voiceNotes?.map(note => ({duration:note.duration}))})
    } else if (type === "assistant") {
      const parts = []
      for (const part of row.parts) {
        if (part.type === "text" || part.type === "compaction") parts.push({type:part.type, text:part.text})
        if (part.type === "tool") parts.push({type:"tool", name:part.name, status:part.status})
      }
      messages.push({type, model:row.model, time:row.start, parts})
    } else if (type === "shell") {
      messages.push({type, command:row.command, output:row.output, exitCode:row.exitCode})
    } else if (type === "notice") {
      messages.push({type, text:row.text})
    }
  }
  return JSON.stringify({version:1, title:session.title ?? "Session", status:session.status, messages}, null, 2) + "\n"
}

export async function exportTranscript(session, format, markdown, textWithPaths) {
  if (session.booting || (session.restoreID && session.dormant))
    throw new Error("Session history is still loading. Try exporting when it finishes.")
  if (format !== "json" && format !== "md") throw new Error("Choose Markdown or JSON.")
  // Snapshot before the first await. The focused tab can change during I/O.
  const base = "session-" + (session.sessionID || "new").slice(0,8).replace(/[^a-zA-Z0-9_-]/g, "_")
  const dir = session.cwd
  const body = format === "json" ? jsonTranscript(session, textWithPaths) : markdown()
  for (let n = 1; n <= 1000; n++) {
    const file = path.join(dir, base + (n === 1 ? "" : "-" + n) + "." + format)
    try {
      await writeFile(file, body, {flag:"wx",mode:0o600})
      return {file, body}
    } catch (error) {
      if (error.code !== "EEXIST") throw error
    }
  }
  throw new Error("All 1,000 export filenames for this session are in use.")
}

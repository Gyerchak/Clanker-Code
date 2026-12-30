import { mkdirSync } from "node:fs"
import { join } from "node:path"
import { DatabaseSync } from "node:sqlite"

function threshold(value, fallback) {
  return Number.isSafeInteger(value) && value > 0 ? value : fallback
}

// Store metadata only. The note files, their IDs and the chat's own selection
// remain under the control of the library and conversation stores.
export function createMemoryRetention(dir) {
  mkdirSync(dir, { recursive: true, mode: 0o700 })
  const db = new DatabaseSync(join(dir, "memory-retention.sqlite"), { timeout: 5000 })
  db.exec(`
    CREATE TABLE IF NOT EXISTS notes (
      library TEXT, id TEXT, revision TEXT, idle INTEGER, archived INTEGER,
      PRIMARY KEY (library, id)
    ) WITHOUT ROWID;
    CREATE TABLE IF NOT EXISTS selections (
      library TEXT, conversation TEXT, id TEXT, idle INTEGER,
      PRIMARY KEY (library, conversation, id)
    ) WITHOUT ROWID;
    CREATE TABLE IF NOT EXISTS events (
      library TEXT, conversation TEXT, event TEXT,
      PRIMARY KEY (library, conversation, event)
    ) WITHOUT ROWID;
  `)
  const event = db.prepare("INSERT OR IGNORE INTO events VALUES (?, ?, ?)")
  const find = db.prepare("SELECT * FROM notes WHERE library = ? AND id = ?")
  const archivedRows = db.prepare("SELECT id, revision FROM notes WHERE library = ? AND archived = 1")
  const save = db.prepare("INSERT OR REPLACE INTO notes VALUES (?, ?, ?, ?, ?)")
  const clearNote = db.prepare("DELETE FROM selections WHERE library = ? AND id = ?")
  const clearSelection = db.prepare("DELETE FROM selections WHERE library = ? AND conversation = ? AND id = ?")
  const previous = db.prepare("SELECT id, idle FROM selections WHERE library = ? AND conversation = ?")
  const clearChat = db.prepare("DELETE FROM selections WHERE library = ? AND conversation = ?")
  const track = db.prepare("INSERT INTO selections VALUES (?, ?, ?, ?)")
  const restore = db.prepare("UPDATE notes SET idle = 0, archived = 0 WHERE library = ? AND id = ?")

  function transaction(work) {
    db.exec("BEGIN IMMEDIATE")
    try {
      const result = work()
      db.exec("COMMIT")
      return result
    } catch (error) {
      db.exec("ROLLBACK")
      throw error
    }
  }

  // Any revision change (including a replaced file) starts a fresh interval.
  function read(library, note) {
    const row = find.get(library, note.id)
    const revision = String(note.time ?? "")
    const changed = !!row && (row.revision !== revision || (note.protected && row.archived))
    if (changed) {
      clearNote.run(library, note.id)
      save.run(library, note.id, revision, 0, 0)
    }
    return { revision, changed, idle: changed ? 0 : row?.idle ?? 0, archived: !changed && !!row?.archived }
  }

  function touch({ library, conversation, notes, ids }) {
    if (!library || !ids.length) return
    const used = new Set(ids)
    transaction(() => {
      for (const note of notes) {
        if (!used.has(note.id)) continue
        const { revision, archived } = read(library, note)
        // -1 marks evidence of use in the current interval. The very next
        // compaction closes a used interval and starts the idle count at zero.
        save.run(library, note.id, revision, -1, Number(archived))
        if (conversation) {
          clearSelection.run(library, conversation, note.id)
          track.run(library, conversation, note.id, -1)
        }
      }
    })
  }

  function compact({ library, conversation, notes, open = [], protectedIds = [], settings = {}, eventId }) {
    const result = { close: [], archived: [] }
    if (!library || !conversation || !eventId) return result
    const selected = new Set(open)
    const protectedElsewhere = new Set(protectedIds)
    const forgetAfter = threshold(settings.forgetAfter, 6)
    const archiveAfter = threshold(settings.archiveAfter, 9)
    return transaction(() => {
      if (!event.run(library, conversation, String(eventId)).changes) return result
      const ages = new Map(previous.all(library, conversation).map(row => [row.id, row.idle]))
      clearChat.run(library, conversation)
      const seen = new Set()
      for (const note of notes) {
        const { id } = note
        if (!id || seen.has(id)) continue
        seen.add(id)
        const state = read(library, note)
        if (state.changed || state.archived) continue
        if (settings.autoForget === true && selected.has(id)) {
          const idle = (ages.get(id) ?? 0) + 1
          if (idle >= forgetAfter) result.close.push(id)
          else track.run(library, conversation, id, idle)
        }
        // Selection prevents archiving, but automatic injection isn't use.
        const idle = settings.archive !== false && !note.protected ? state.idle + 1 : 0
        const archive = idle >= archiveAfter && !selected.has(id) && !protectedElsewhere.has(id)
        save.run(library, id, state.revision, idle, Number(archive))
        if (archive) result.archived.push(id)
      }
      return result
    })
  }

  return {
    touch,
    compact,
    archived(library, notes) {
      // Listing notes is a read path, including every sidebar refresh. A
      // changed file immediately becomes eligible for active selection again.
      const saved = new Map(archivedRows.all(library).map(row=>[row.id,row.revision]))
      return new Set(notes.filter(note=>!note.protected && saved.get(note.id)===String(note.time??"")).map(note=>note.id))
    },
    restore(library, id) {
      return transaction(() => {
        clearNote.run(library, id)
        return !!restore.run(library, id).changes
      })
    },
    close() { db.close() },
  }
}

import { createSignal } from "solid-js"

// Each tab owns the capture until Enter hands the finished note to its queue.
// Ignore late results from a cancelled recording or a previous conversation.
export function createVoiceDraft({start, transcribe, discard, read, write, warn, settings = () => ({}), destination}) {
  const [state, setState] = createSignal()
  let recording
  let inserted
  let options

  function clear(remove = true) {
    const current = state()
    setState(undefined)
    recording?.cancel()
    recording = undefined
    if (remove && current?.note) {
      discard(current.note.file)
      if (inserted && read() === inserted.after) write(inserted.before)
    }
    inserted = undefined
    options = undefined
  }

  async function recognize(note) {
    const pending = {phase:"transcribing", note}
    setState(pending)
    try {
      const text = (await transcribe(note.file,options)).trim()
      if (state() !== pending) return
      if (!text) throw new Error("No speech detected")
      const before = read()
      const after = before.trim() ? before + "\n\n" + text : text
      inserted = {before, after}
      write(after)
      setState({phase:"review", note})
    } catch (error) {
      if (state() !== pending) return
      setState({phase:"failed", note, error:error.message})
      warn(error.message + ". Retry or type the message before sending.")
    }
  }

  function begin() {
    if (state()) return
    try {
      options = { ...settings() }
      const target = options.mode === "audio" ? destination?.() : undefined
      if (options.mode === "audio" && !target?.transport) throw Error("No audio input for this model. Right-click Record to use a local transcript.")
      const source = recording = start(options)
      setState({phase:"recording", started:Date.now()})
      source.finished.then(note => {
        if (recording !== source) return discard(note.file)
        recording = undefined
        if (target) return setState({phase:"review",note:{...note,mode:"audio",model:target.model,transport:target.transport}})
        return recognize(note)
      }, error => {
        if (recording !== source) return
        recording = undefined
        setState(undefined)
        warn(error.message)
      })
    } catch (error) {
      warn(error.message)
    }
  }

  function stop() {
    if (state()?.phase !== "recording") return
    setState({phase:"saving"})
    // Both a manual stop and the time limit settle source.finished.
    recording.stop().catch(() => {})
  }

  return {
    state, begin, stop, clear,
    toTranscript() {
      const current=state()
      if (current?.phase !== "review" || current.note.mode !== "audio") return
      const {mode,model,transport,...note}=current.note
      return recognize(note)
    },
    retry() { if (state()?.phase === "failed") return recognize(state().note) },
    cancelRecording() { if (state()?.phase === "recording") clear() },
    take() {
      if (!["review", "failed"].includes(state()?.phase)) return
      const note = state().note
      clear(false)
      return [note]
    },
  }
}

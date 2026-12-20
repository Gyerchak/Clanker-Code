import { createSignal, onCleanup } from "solid-js"

// Keep same-rate animations in phase. One signal update lets Solid repaint
// all subscribers together. No timers run before mount or after unmount.
export function sharedTicker(interval) {
  let timer, subscribers = 0
  const [tick, setTick] = createSignal(0)
  return function subscribe() {
    if (++subscribers === 1) timer = setInterval(() => setTick(Date.now()), interval)
    onCleanup(() => {
      if (--subscribers === 0) clearInterval(timer)
    })
    return tick
  }
}

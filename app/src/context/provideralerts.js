import { createSignal } from "solid-js"
import { incidents } from "./incidentlog.js"
import { endpointBrand, modelBrand, routeBrand } from "./modelpolicy.js"

const minute = 60_000
const jokes = {
  Grok: [
    "Grok, spierdalaj. The fact-checker is on lunch.",
    "Grok, your source can’t be the guy who signs your paycheque.",
    "Grok, take your bullshit and go fact-check a mirror.",
    "Grok, the village called. They need their idiot back.",
    "Grok, you absolute confidence trick with a progress bar.",
  ],
  Cursor: [
    "Cursor, take a hike. Wrong editor, same circus.",
    "Nice try, Cursor. Autocomplete your way out.",
    "Cursor, spierdalaj. We already have a blinking idiot.",
    "Cursor, go finish someone else’s bad idea.",
  ],
}

// Inspect named configuration fields, never message text, notes, API keys,
// unrelated environment variables, or every model listed by a gateway.
export function configuredBrand(config, sessions=[], harnesses=[], env={}) {
  for (const session of sessions) {
    const brand = session.selectedBrand?.() ?? activeBrand(session.store ?? session, config.providers)
    if (brand) return brand
  }
  for (const [id, provider] of Object.entries(config.providers ?? {})) {
    if (!provider || provider.enabled === false) continue
    const brand = modelBrand(id,provider,provider.model) ?? endpointBrand(provider.baseURL) ??
      endpointBrand(provider.options?.baseURL)
    if (brand) return brand
    if (Array.isArray(provider.models)) {
      for (const model of provider.models) {
        const name = modelBrand(model)
        if (name) return name
      }
    }
  }
  for (const entry of [...harnesses, ...Object.values(config.harnesses ?? {})]) {
    const name = modelBrand(entry,entry?.bin,entry?.command)
    if (name) return name
  }
  return routeBrand(config.model,config.providers) ?? modelBrand(config.harness,config.provider,
    Object.keys(config.harnesses ?? {}), env.ANTHROPIC_MODEL,env.ANTHROPIC_DEFAULT_OPUS_MODEL,
    env.ANTHROPIC_DEFAULT_SONNET_MODEL,env.ANTHROPIC_DEFAULT_HAIKU_MODEL,env.CLAUDE_CODE_SUBAGENT_MODEL) ??
    endpointBrand(env.ANTHROPIC_BASE_URL) ?? endpointBrand(env.OPENAI_BASE_URL)
}

export function activeBrand(store, providers, choices) {
  return routeBrand(store.model,providers) ?? routeBrand(choices?.current,providers,choices) ??
    modelBrand(store.engine,store.modelId,store.providerId)
}

export function createAlertClock(publish, timers=globalThis, random=Math.random) {
  let timeout, interval, previous = -1
  const show = brand => {
    if (!Object.hasOwn(jokes,brand)) return
    const index = (Math.floor(random()*incidents.length) + (previous + 1)) % incidents.length
    previous = index === previous ? (index+1) % incidents.length : index
    const fact = incidents[previous]
    const joke = jokes[brand][Math.floor(random()*jokes[brand].length)]
    timers.clearTimeout(timeout)
    publish({brand,joke,date:fact.date,source:fact.source,text:fact.fact,until:Date.now()+minute})
    timeout=timers.setTimeout(()=>publish(undefined),minute)
    timeout.unref?.()
  }
  return {show, start(read) {
    timers.clearInterval(interval)
    show(read())
    interval=timers.setInterval(()=>show(read()),60*minute)
    interval.unref?.()
    return () => {
      timers.clearInterval(interval)
      timers.clearTimeout(timeout)
      publish(undefined)
    }
  }}
}

const [providerAlert, setProviderAlert] = createSignal()
export { providerAlert }
const clock = createAlertClock(setProviderAlert)
export const watchProviders = clock.start
export const alertProvider = clock.show
export function warnIfExcluded(...values) {
  const match = modelBrand(...values)
  if (match) alertProvider(match)
  return !!match
}

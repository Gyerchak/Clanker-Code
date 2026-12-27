import { createSignal } from "solid-js"
import { incidents } from "./incidentlog.js"
import { endpointBrand, modelBrand, routeBrand } from "./modelpolicy.js"

const minute = 60_000
const warnings = {
  Grok: "Grok is blocked · documented harms",
  Cursor: "Cursor is blocked · related Grok record",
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
    if (!Object.hasOwn(warnings,brand)) return
    const index = (Math.floor(random()*incidents.length) + (previous + 1)) % incidents.length
    previous = index === previous ? (index+1) % incidents.length : index
    const fact = incidents[previous]
    timers.clearTimeout(timeout)
    publish({brand,title:warnings[brand],status:fact.status,date:fact.date,source:fact.source,text:fact.fact,until:Date.now()+minute})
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

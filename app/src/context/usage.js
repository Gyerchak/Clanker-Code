import { clankerEnv } from "./environment.js"
import { readFileSync, unwatchFile, watchFile } from "node:fs"
import { readFile } from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import crypto from "node:crypto"
import { log } from "./log"
import { stateDir } from "./paths"
import { atomicText } from "./conversations"
import { loginStamp, providerPercent } from "./quotasync"
import { mergePlanUsage, WEEK } from "./claudeplan.js"

// ---------------------------------------------------------------------------
// Exact plan usage from Anthropic (the same endpoint Claude Code's /usage reads).
// Works for claude.ai subscriptions logged in through Claude Code; API-key users
// have no plan windows and get `undefined`.
// ---------------------------------------------------------------------------


/** Claude's "extra usage" (usage credits that cover you past the plan limits), in minor currency units. */

/** Every limit window Anthropic reports (session, weekly, per-model weekly, …), for auto-resume. */


/**
 * The claude.ai plan of the logged-in account, from Anthropic itself (GET /api/oauth/profile: organization type
 * and rate-limit tier), so a plan change shows at once. Claude Code's credentials file keeps the plan it saw at
 * login (it said "pro" long after an upgrade to Max) and is only the fallback. Cached 30 minutes, shared by
 * every Clanker-Code window. Undefined for API-key logins.
 */
export async function planDetails() {
  const stamp = claudeLoginStamp()
  const shared = readProfileCache(stamp)
  if (shared?.plan && Date.now() - shared.time < 30 * 60_000) return shared.plan
  const token = await accessToken()
  if (token) {
    try {
      const response = await fetch("https://api.anthropic.com/api/oauth/profile", {
        headers: { Authorization: `Bearer ${token}`, "anthropic-beta": "oauth-2025-04-20", "Content-Type": "application/json" },
        signal: AbortSignal.timeout(15_000),
      })
      if (response.ok) {
        const body = await response.json()
        const org = body?.organization ?? {}
        const type = String(org.organization_type ?? "").replace(/^claude_/, "") || (body?.account?.has_claude_max ? "max" : body?.account?.has_claude_pro ? "pro" : undefined)
        const multiple = String(org.rate_limit_tier ?? "").match(/(\d+)x$/)?.[1]
        const plan = type ? { type, label: planLabel(type, multiple), status: org.subscription_status, org: org.uuid } : undefined
        if (stamp !== claudeLoginStamp()) return
        writeProfileCache(plan, stamp)
        return plan
      }
    } catch (error) {
      log("plan profile error", String(error))
    }
  }
  // Fallback: what Claude Code stored at login.
  try {
    const data = JSON.parse(await readFile(credentialsFile(), "utf8"))
    if (stamp !== claudeLoginStamp()) return
    const type = data?.claudeAiOauth?.subscriptionType
    if (!type) return undefined
    // The credentials have no multiple ("Max", not "Max 5×"): the last profile reading of the same plan keeps its label.
    if (shared?.plan?.type === type) return shared.plan
    return { type, label: planLabel(type) }
  } catch {
    return undefined
  }
}

/** Kept for callers that only want the plan's type ("pro", "max", "team", …). */
export async function planType() {
  return (await planDetails())?.type
}

const PLAN_NAMES = { pro: "Pro", max: "Max", ultra: "Ultra", team: "Team", enterprise: "Enterprise", free: "Free" }
function planLabel(type, multiple) {
  const name = PLAN_NAMES[type] ?? type.charAt(0).toUpperCase() + type.slice(1)
  return multiple && multiple !== "1" ? `${name} ${multiple}×` : name
}

function readProfileCache(stamp) {
  try {
    const cached = JSON.parse(readFileSync(path.join(claudeStateDir, "plan-profile.json"), "utf8"))
    if (cached?.stamp === stamp) return cached
  } catch {
    return undefined
  }
}
/** Forget the cached plan (after logging in or out, the account may be another one). */
export function forgetPlan() {
  writeProfileCache(undefined)
}

function writeProfileCache(plan, stamp = claudeLoginStamp()) {
  try {
    atomicText(path.join(claudeStateDir, "plan-profile.json"), JSON.stringify({ stamp, time: Date.now(), plan }))
  } catch {}
}

function extra(body     )                         {
  const spend = body?.spend
  if (!spend?.used) return undefined
  const minor = (value     ) => (value && typeof value.amount_minor === "number" ? value.amount_minor : undefined)
  return {
    enabled: !!spend.enabled,
    used: minor(spend.used) ?? 0,
    limit: minor(spend.limit) ?? minor(spend.cap),
    currency: spend.used.currency ?? "USD",
    exponent: spend.used.exponent ?? 2,
    canToggle: !!spend.can_toggle,
  }
}

const USAGE_URL = "https://api.anthropic.com/api/oauth/usage"

// The endpoint rate-limits frequent callers (HTTP 429): back off, honouring Retry-After.
let backoffStamp
let pausedUntil = 0
let backoff = 0

function credentialsFile() {
  return path.join(configRoot, ".credentials.json")
}

// Metadata only, including the credential path. No OAuth values enter an estimate.
export const claudeLoginStamp = () => loginStamp(credentialsFile())
// Several views read the same account synchronously. Keep metadata only
// through this turn, so an idle login switch is visible on the next one.
let turnStamp
export function currentPlanStamp() {
  if (!turnStamp) {
    turnStamp = claudeLoginStamp()
    queueMicrotask(() => { turnStamp = undefined })
  }
  return turnStamp
}

/** OAuth access token from Claude Code's credential store (Linux/Windows file; macOS keeps it in the Keychain). */
async function accessToken()                              {
  try {
    const data = JSON.parse(await readFile(credentialsFile(), "utf8"))
    const oauth = data?.claudeAiOauth
    if (!oauth?.accessToken) return undefined
    if (typeof oauth.expiresAt === "number" && oauth.expiresAt < Date.now()) return undefined
    return oauth.accessToken
  } catch {
    return undefined
  }
}

function window(raw, observedAt) {
  if (!raw || typeof raw.utilization !== "number") return undefined
  return { utilization: providerPercent(raw.utilization, raw.utilization_precise), observedAt, resetsAt: raw.resets_at ? Date.parse(raw.resets_at) : undefined }
}

/**
 * Fetch the live 5-hour and weekly windows. Returns undefined when no OAuth token is readable
 * (macOS Keychain, API key login, expired token) so callers can fall back to the SDK.
 */
// Every Clanker-Code window polls; share one result (and one backoff) through a file so they don't trip the 429 limit together.
// One file for every Clanker-Code process on the machine. A clanker-box has its own state folder (XDG_STATE_HOME), so it
// gets the main one from its launcher (CLANKER_SHARED_STATE); otherwise each box polled alone and got rate limited.
const sharedDir =
  clankerEnv("SHARED_STATE") ||
  (clankerEnv("BOX_DIR") ? path.join(clankerEnv("MAIN_STATE") || path.join(os.homedir(), ".local", "state"), "clanker-code") : stateDir)
// Alternate Claude roots may use different accounts on the same machine.
// Keep their files separate even when they share the Clanker-Code state root.
const defaultRoot = path.resolve(os.homedir(), ".claude")
const configRoot = path.resolve(process.env.CLAUDE_CONFIG_DIR || defaultRoot)
export const claudeStateDir = configRoot === defaultRoot ? sharedDir :
  path.join(sharedDir, "claude-meters", crypto.createHash("sha256").update(configRoot).digest("hex").slice(0,20))
const sharedFile = path.join(claudeStateDir, "plan-usage.json")
/** The state folder every Clanker-Code window shares (a clanker-box gets the main one). */
export const sharedStateDir = sharedDir

function readShared(stamp = claudeLoginStamp()) {
  try {
    const data = JSON.parse(readFileSync(sharedFile, "utf8"))
    return data.stamp === stamp ? data : {}
  } catch {
    return {}
  }
}
function writeShared(shared, stamp) {
  if (stamp !== claudeLoginStamp()) return
  try {
    atomicText(sharedFile, JSON.stringify({ ...shared, stamp }))
  } catch {}
}

/** Share numbers this window learned some other way (a live reading, a refused request) with the others. */
// `time` is when the shared numbers last changed (other windows pick them up); `fetched` is when they last came from
// Anthropic. Only `fetched` makes a reading fresh: windows republishing their own live numbers used to keep the
// cache "fresh" for good, so after a reset (a new weekly date) nobody asked Anthropic again.
export function publishPlanUsage(usage) {
  const stamp = claudeLoginStamp()
  const shared = readShared(stamp)
  const now = Date.now()
  const next = mergePlanUsage(shared.usage, usage, now)
  writeShared({ ...shared, time: Math.max(now, (shared.time ?? 0) + 1), usage: next }, stamp)
}

/** Observe shared readings and login changes without making provider requests. */
export function onSharedPlanUsage(fn, onLoginChange) {
  let stamp = claudeLoginStamp()
  let seen = 0, closed = false
  const changed = () => {
    if (closed) return
    const next = claudeLoginStamp()
    if (next !== stamp) {
      stamp = next
      seen = 0
      onLoginChange?.()
    }
    const shared = readShared(stamp)
    if (!shared.usage || !shared.time || shared.time <= seen || Date.now() - shared.time > 15 * 60_000) return
    seen = shared.time
    fn(mergePlanUsage(undefined, shared.usage, Date.now()))
  }
  const opts = { interval: 250, persistent: false }
  watchFile(sharedFile, opts, changed)
  watchFile(credentialsFile(), opts, changed)
  // SDK-only readings can predate this subscriber and have no HTTP fetch time.
  queueMicrotask(changed)
  return () => {
    closed = true
    unwatchFile(sharedFile, changed)
    unwatchFile(credentialsFile(), changed)
  }
}

/** A window in the shared reading has reset since Anthropic was last asked: its numbers and next date are new. */
function passedReset(shared) {
  const windows = [shared.usage?.fiveHour, shared.usage?.week, ...(shared.usage?.all ?? [])]
  return windows.some((w) => w?.resetsAt && w.resetsAt <= Date.now() && w.resetsAt > (shared.fetched ?? 0))
}

/** Force bypasses the shared freshness check but still respects rate limiting. */
export async function fetchPlanUsage(force = false, maxAge = 100_000)                                 {
  const stamp = claudeLoginStamp()
  if (stamp !== backoffStamp) {
    backoffStamp = stamp
    pausedUntil = backoff = 0
  }
  const shared = readShared(stamp)
  const fresh = !force && shared.usage && shared.fetched && Date.now() - shared.fetched < maxAge && !passedReset(shared)
  if (fresh) return shared.usage
  if (Date.now() < Math.max(pausedUntil, shared.pausedUntil ?? 0)) {
    // Backing off: a result up to 15 minutes old is still better than the partial stream events.
    return shared.usage && !passedReset(shared) && Date.now() - (shared.fetched || shared.time) < 15 * 60_000 ? shared.usage : undefined
  }
  const token = await accessToken()
  if (!token) return undefined
  try {
    const response = await fetch(USAGE_URL, {
      headers: { Authorization: `Bearer ${token}`, "anthropic-beta": "oauth-2025-04-20", "Content-Type": "application/json" },
      signal: AbortSignal.timeout(15_000),
    })
    if (stamp !== claudeLoginStamp()) return undefined
    if (response.status === 429) {
      const retry = Number(response.headers.get("retry-after"))
      backoff = Math.min(15 * 60_000, backoff ? backoff * 2 : 2 * 60_000)
      pausedUntil = Date.now() + (retry > 0 ? retry * 1000 : backoff)
      log("plan usage rate limited until", new Date(pausedUntil).toISOString())
      // Read again: the token and the request took a while, another window may have written newer numbers.
      const latest = readShared(stamp)
      writeShared({ ...latest, pausedUntil }, stamp)
      return latest.usage && !passedReset(latest) && Date.now() - (latest.fetched || latest.time) < 15 * 60_000 ? latest.usage : undefined
    }
    if (!response.ok) {
      log("plan usage http", response.status)
      return undefined
    }
    backoff = 0
    const body      = await response.json()
    if (stamp !== claudeLoginStamp()) return undefined
    const observedAt = Date.now()
    const all               = []
    for (const [key, raw] of Object.entries     (body ?? {})) {
      if (/^(five_hour|seven_day)/.test(key)) {
        const w = window(raw, observedAt)
        // Per-model weekly windows (seven_day_opus, …; seven_day_overage_included is Fable's, as in session.js) hold
        // only tabs on that model, like the scoped ones below.
        const model = key === "seven_day_overage_included" ? "fable" : key.match(/^seven_day_(opus|sonnet|haiku|fable)$/)?.[1]
        if (w) all.push(model ? { ...w, model } : w)
      }
    }
    // Per-model weekly limits (Fable on Max and up: at most a share of the weekly limit). Tagged with the model so
    // a tab on another model doesn't wait for (or pause before) a limit that isn't its own.
    const scoped = []
    const shares = body?.weekly_scoped_shares ?? []
    ;(body?.limits ?? []).forEach((item, index) => {
      if (typeof item?.percent !== "number") return
      const model = item.kind === "weekly_scoped" ? item.scope?.model?.display_name || undefined : undefined
      const entry = { utilization: providerPercent(item.percent, item.percent_precise), observedAt, resetsAt: item.resets_at ? Date.parse(item.resets_at) : undefined, ...(model ? { model } : {}) }
      all.push(entry)
      if (model) {
        const share = shares.find((s) => s?.limit_index === index)
        scoped.push({ ...entry, name: model, allowance: share?.allowance_percent_of_weekly, ofWeekly: share?.used_percent_of_weekly })
      }
    })
    // A 5-hour window (or a "session" limit) says the plan has a rolling limit. Its absence proves nothing on its own:
    // the API leaves the window out now and then (e.g. before the window's first use) — unknown, not "none".
    const rolling = !!body.five_hour || (body?.limits ?? []).some((item) => item?.kind === "session") ? true : undefined
    const usage = { fiveHour: window(body.five_hour, observedAt), week: window(body.seven_day, observedAt), extra: extra(body), all, scoped, rolling }
    // A 5-hour reset published meanwhile stays (the other windows may not have read it yet).
    const previous = readShared(stamp)
    const next = mergePlanUsage(previous.usage, usage, observedAt)
    writeShared({ time: Math.max(observedAt, (previous.time ?? 0) + 1), fetched: observedAt, usage: next }, stamp)
    return next
  } catch (error) {
    log("plan usage error", error)
    return undefined
  }
}

// ---------------------------------------------------------------------------
// What the plan is worth: API dollars per 1 % of the 5-hour and of the weekly window, measured from Claude Code's
// transcripts (every Claude request on this computer in the window, at API prices) against Anthropic's reading of
// that window (see liveWindow in planspend.js). Shared by every Clanker-Code window. Work done
// elsewhere (claude.ai, another computer) also moves the meters, so the numbers err on the cheap side.
// Format 3 scopes the two independent calibrations to a login and records
// the provider timestamp so the same poll in two windows counts once.
const rateFile = () => path.join(claudeStateDir, "plan-rate.json")
export function readSpendRates(stamp = claudeLoginStamp()) {
  try {
    const rate = JSON.parse(readFileSync(rateFile(), "utf8"))
    if (rate?.v === 3 && rate.stamp === stamp) return rate
  } catch {}
  return { v: 3, stamp }
}

export function storeSpendRates(stamp, readings) {
  const rate = readSpendRates(stamp)
  if (stamp !== claudeLoginStamp()) return
  let changed = false
  for (const kind of ["fiveHour", "week"]) {
    const item = readings[kind], prior = rate[kind]
    if (!(item?.value > 0) || !Number.isFinite(item.value) || !Number.isFinite(item.observedAt)) continue
    if (prior?.observedAt > item.observedAt || (prior?.observedAt === item.observedAt && prior.value >= item.value)) continue
    if (kind === "week" && prior?.observedAt !== item.observedAt) rate.samples = (rate.samples ?? 0) + 1
    rate[kind] = item
    changed = true
  }
  if (changed) {
    try { atomicText(rateFile(), JSON.stringify(rate)) } catch {}
  }
}

// Monthly list prices of the claude.ai plans (USD); `planPrice` in the config overrides them.
const PLAN_PRICES = { pro: 20, "max 5×": 100, "max 20×": 200, max: 100 }

let pickerRates
/**
 * The measured worth of the plan: `perPercent` (API $ per 1 % of the weekly limit), `monthly` (API $ the plan
 * covers in a month at full use) and `factor` (what a plan token costs as a share of its API price), or
 * undefined until there is a measurement.
 */
export function planRate(label, price) {
  if (!pickerRates) {
    pickerRates = readSpendRates(currentPlanStamp())
    queueMicrotask(() => { pickerRates = undefined })
  }
  const rate = pickerRates
  if (!(rate.week?.value > 0) || rate.week.observedAt <= Date.now() - WEEK) return undefined
  const monthly = rate.week.value * 100 * (30.44 / 7)
  const cost = price ?? PLAN_PRICES[String(label ?? "").toLowerCase()]
  // Shown only once it is believable: a plan that comes out cheaper than the API.
  const factor = cost && cost / monthly < 1 ? cost / monthly : undefined
  return { perPercent: rate.week.value, monthly, factor, samples: rate.samples ?? 1 }
}

// ---------------------------------------------------------------------------
// Limit resets Anthropic sometimes offers at the 5-hour wall ("Reset your 5-hour limit now · uses weekly limit ·
// 1/week", or reset grants from an event). Read from the usage endpoint's at-the-wall view, claimed with the same
// request Claude Code's /limit-reset makes. Clanker-Code only shows what Anthropic says is available to it.
// ---------------------------------------------------------------------------

let offerStamp
let offerLast = 0
let offerCached

/** The reset offer available right now, or undefined. Throttled to one read a minute unless forced. */
export async function fetchResetOffer(force = false) {
  const stamp = claudeLoginStamp()
  if (stamp !== offerStamp) {
    offerStamp = stamp
    offerLast = 0
    offerCached = undefined
  }
  if (!force && Date.now() - offerLast < 60_000) return offerCached
  offerLast = Date.now()
  const token = await accessToken()
  if (!token) return (offerCached = undefined)
  try {
    const response = await fetch(`${USAGE_URL}?at_wall=1&skip_spend=1`, {
      headers: { Authorization: `Bearer ${token}`, "anthropic-beta": "oauth-2025-04-20", "Content-Type": "application/json" },
      signal: AbortSignal.timeout(15_000),
    })
    if (stamp !== claudeLoginStamp()) return undefined
    if (!response.ok) return offerCached
    const result = readOffer(await response.json())
    if (stamp !== claudeLoginStamp()) return undefined
    return (offerCached = result)
  } catch (error) {
    log("reset offer error", String(error))
    return offerCached
  }
}

function readOffer(body) {
  const grants = body?.cedar_ember
  if (grants?.eligible) {
    const grant = (grants.grants ?? []).find((g) => g?.id === grants.next_grant_id) ?? (grants.grants ?? []).find((g) => g?.usable_now && g?.resets_left > 0 && !g?.paused)
    if (grant?.usable_now && grant.resets_left > 0 && !grant.paused)
      return { program: "cedar_ember", grant: grant.id, label: grant.label || "limit reset", left: grant.resets_left, weekly: !grant.gives_back_weekly }
  }
  const tide = body?.juniper_tide
  if (tide?.eligible && tide.available) return { program: "juniper_tide", label: "5-hour limit reset", left: tide.resets_per_week ?? 1, weekly: true }
  return undefined
}

/** Claim an offer. Resolves to "reset" when the limit was reset, otherwise the reason it wasn't. */
export async function claimResetOffer(offer) {
  const token = await accessToken()
  let org = (await planDetails())?.org
  if (!org) {
    forgetPlan() // a cached plan from before Clanker-Code kept the organization
    org = (await planDetails())?.org
  }
  if (!token || !org) return "auth_error"
  const body = offer.program === "cedar_ember" ? { program: offer.program, grant_id: offer.grant, request_id: crypto.randomUUID().replace(/-/g, "") } : { program: offer.program }
  try {
    const response = await fetch(`https://api.anthropic.com/api/organizations/${encodeURIComponent(org)}/reset_rate_limits`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "anthropic-beta": "oauth-2025-04-20", "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(25_000),
    })
    offerCached = undefined
    offerLast = 0
    if (response.status === 401 || response.status === 403) return "auth_error"
    if (response.status === 429) return "rate_limited"
    const data = await response.json().catch(() => ({}))
    if (!response.ok) return "error"
    log("limit reset claim", data?.result)
    return data?.result ?? "error"
  } catch (error) {
    log("limit reset claim error", String(error))
    return "error"
  }
}

/**
 * True when a turn failed because a plan limit was reached. Claude Code rewords this now and then ("session limit",
 * "5-hour limit", "weekly limit", "limit"), so match the shape of the sentence, not a list of window names.
 */
export function isLimitError(text                    ) {
  return !!text && /\b(hit|reached) your\b[^.\n]{0,40}\blimit\b|usage limit reached|(?<!context |token )limit exceeded|rate.?limit|\b429\b/i.test(text)
}

/** Epoch ms of a wall-clock time in `zone` (the machine's own zone when none is named or it is unknown). */
function zonedTime(year        , month        , day        , hour        , minute        , zone         ) {
  if (zone) {
    try {
      const guess = Date.UTC(year, month, day, hour, minute)
      const parts = Object.fromEntries(
        new Intl.DateTimeFormat("en-US", { timeZone: zone, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric" })
          .formatToParts(guess)
          .map((part) => [part.type, part.value]),
      )
      const shown = Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day), Number(parts.hour), Number(parts.minute))
      return guess - (shown - guess)
    } catch {}
  }
  return new Date(year, month, day, hour, minute).getTime()
}

/** Today's calendar date in `zone`. */
function zonedDate(now        , zone         ) {
  try {
    const parts = Object.fromEntries(
      new Intl.DateTimeFormat("en-US", { timeZone: zone, year: "numeric", month: "numeric", day: "numeric" }).formatToParts(now).map((part) => [part.type, part.value]),
    )
    return { year: Number(parts.year), month: Number(parts.month) - 1, day: Number(parts.day) }
  } catch {
    const date = new Date(now)
    return { year: date.getFullYear(), month: date.getMonth(), day: date.getDate() }
  }
}

/**
 * The reset time a refusal states: "resets 12:40am (Europe/Warsaw)", "resets 6pm", "resets Nov 4, 1am (Europe/Warsaw)".
 * Undefined when there is none, or when it has only just passed (a retry refused right after the reset: reading it
 * as tomorrow would sleep a whole day, so the caller falls back to its short backoff).
 */
export function limitResetTime(text                    , now = Date.now())                     {
  const match = text?.match(/\bresets\s+(?:([a-z]{3,9})\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+)?(\d{1,2})(?::(\d{2}))?\s*(?:([ap])\.?m\.?)?(?:\s*\(([^)]+)\))?/i)
  if (!match) return undefined
  const [, monthName, dayText, hourText, minuteText, meridiem, zone] = match
  if (!meridiem && !minuteText) return undefined
  let hour = Number(hourText)
  if (meridiem) hour = (hour % 12) + (meridiem.toLowerCase() === "p" ? 12 : 0)
  const minute = Number(minuteText ?? 0)
  if (hour > 23 || minute > 59) return undefined
  const today = zonedDate(now, zone)
  if (monthName) {
    const month = "janfebmaraprmayjunjulaugsepoctnovdec".indexOf(monthName.slice(0, 3).toLowerCase()) / 3
    if (!Number.isInteger(month) || month < 0) return undefined
    let when = zonedTime(today.year, month, Number(dayText), hour, minute, zone)
    if (when < now - 30 * 86_400_000) when = zonedTime(today.year + 1, month, Number(dayText), hour, minute, zone)
    return when > now ? when : undefined
  }
  const when = zonedTime(today.year, today.month, today.day, hour, minute, zone)
  if (when > now) return when
  if (when > now - 15 * 60_000) return undefined
  return zonedTime(today.year, today.month, today.day + 1, hour, minute, zone)
}

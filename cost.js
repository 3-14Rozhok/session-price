/**
 * Pure cost estimation for one Session log.
 *
 * Prices are USD per million tokens, matching the off-peak DeepSeek list
 * prices served by models.dev. DeepSeek's peak windows bill at twice those
 * rates. Unknown routes are deliberately left unpriced instead of guessing.
 */

export const DEFAULT_USD_RUB = 83.2114

const PEAK_MULTIPLIER = 2
const MILLION = 1_000_000

const DEEPSEEK_FLASH = Object.freeze({
  input: 0.15,
  output: 0.6,
  cacheRead: 0.003,
  cacheWrite: 0.15,
})

const DEEPSEEK_PRO = Object.freeze({
  input: 0.66,
  output: 1.98,
  cacheRead: 0.022,
  cacheWrite: 0.66,
})

/** DeepSeek routes known to this estimate, keyed by the provider-owned model id. */
export const DEEPSEEK_PRICING = Object.freeze({
  'deepseek-flash': DEEPSEEK_FLASH,
  'deepseek-v4-flash': DEEPSEEK_FLASH,
  'deepseek-v4.1-flash': DEEPSEEK_FLASH,
  'deepseek-v4.1-flash-1214': DEEPSEEK_FLASH,
  'deepseek-v4-flash-vision-exp': DEEPSEEK_FLASH,
  'deepseek-v4-pro': DEEPSEEK_PRO,
  'deepseek-v4-pro-0813': DEEPSEEK_PRO,
})

const SHANGHAI_CLOCK = new Intl.DateTimeFormat('en-US', {
  timeZone: 'Asia/Shanghai',
  weekday: 'short',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})

const ZERO_TOTALS = Object.freeze({
  uncachedInputTokens: 0,
  outputTokens: 0,
  cacheReadTokens: 0,
  cacheWriteTokens: 0,
})

/** The empty estimate for a Session that has not settled a priced call yet. */
export function createInitialState() {
  return {
    route: null,
    totals: { ...ZERO_TOTALS },
    costUsd: 0,
    costNoCacheUsd: 0,
    cacheSavingsUsd: 0,
    cacheHitShare: null,
    peakCalls: 0,
    offPeakCalls: 0,
    pricedCalls: 0,
    unpricedCalls: 0,
    last: null,
  }
}

/** Whether one event timestamp falls in DeepSeek's Beijing-time peak windows. */
export function isPeakTime(timeMs) {
  if (!Number.isFinite(timeMs)) return false
  let weekday = ''
  let hour = 0
  let minute = 0
  for (const part of SHANGHAI_CLOCK.formatToParts(new Date(timeMs))) {
    if (part.type === 'weekday') weekday = part.value
    else if (part.type === 'hour') hour = Number(part.value)
    else if (part.type === 'minute') minute = Number(part.value)
  }
  if (weekday === 'Sat' || weekday === 'Sun') return false
  const minutes = hour * 60 + minute
  return (minutes >= 9 * 60 && minutes < 12 * 60)
    || (minutes >= 14 * 60 && minutes < 18 * 60)
}

/** Resolve the per-million-token list price for one provider/model route. */
export function resolvePrice(route) {
  const provider = typeof route?.provider === 'string' ? route.provider.toLowerCase() : ''
  const model = typeof route?.model === 'string' ? route.model.toLowerCase() : ''
  if (!provider.includes('deepseek') || model === '') return null
  return DEEPSEEK_PRICING[model] ?? null
}

function count(value) {
  const number = Number(value)
  return Number.isFinite(number) && number > 0 ? number : 0
}

function bucketsFrom(usage) {
  return {
    uncachedInputTokens: count(usage?.inputTokens),
    outputTokens: count(usage?.outputTokens),
    cacheReadTokens: count(usage?.cacheReadTokens),
    cacheWriteTokens: count(usage?.cacheWriteTokens),
  }
}

function bucketsEqual(left, right) {
  return left.uncachedInputTokens === right.uncachedInputTokens
    && left.outputTokens === right.outputTokens
    && left.cacheReadTokens === right.cacheReadTokens
    && left.cacheWriteTokens === right.cacheWriteTokens
}

function addReplacing(totals, previous, next) {
  return {
    uncachedInputTokens: totals.uncachedInputTokens - (previous?.uncachedInputTokens ?? 0) + next.uncachedInputTokens,
    outputTokens: totals.outputTokens - (previous?.outputTokens ?? 0) + next.outputTokens,
    cacheReadTokens: totals.cacheReadTokens - (previous?.cacheReadTokens ?? 0) + next.cacheReadTokens,
    cacheWriteTokens: totals.cacheWriteTokens - (previous?.cacheWriteTokens ?? 0) + next.cacheWriteTokens,
  }
}

function cacheHitOf(totals) {
  const billed = totals.uncachedInputTokens + totals.cacheReadTokens + totals.cacheWriteTokens
  return billed > 0 ? totals.cacheReadTokens / billed : null
}

/** Price one settled usage sample, including the peak multiplier and cache savings. */
export function priceUsage({ buckets, route, time }) {
  const price = resolvePrice(route)
  const peak = isPeakTime(time)
  if (price === null) {
    return { costUsd: 0, costNoCacheUsd: 0, cacheSavingsUsd: 0, peak, priced: false }
  }
  const factor = peak ? PEAK_MULTIPLIER : 1
  const cacheRead = price.cacheRead ?? price.input
  const cacheWrite = price.cacheWrite ?? price.input
  const base = (
    buckets.uncachedInputTokens * price.input
    + buckets.cacheReadTokens * cacheRead
    + buckets.cacheWriteTokens * cacheWrite
    + buckets.outputTokens * price.output
  ) / MILLION
  const noCache = (
    buckets.uncachedInputTokens * price.input
    + buckets.cacheReadTokens * price.input
    + buckets.cacheWriteTokens * cacheWrite
    + buckets.outputTokens * price.output
  ) / MILLION
  const costUsd = base * factor
  const costNoCacheUsd = noCache * factor
  return {
    costUsd,
    costNoCacheUsd,
    cacheSavingsUsd: Math.max(0, costNoCacheUsd - costUsd),
    peak,
    priced: true,
  }
}

function contributionEqual(left, right) {
  return left.priced === right.priced
    && left.peak === right.peak
    && left.costUsd === right.costUsd
    && left.costNoCacheUsd === right.costNoCacheUsd
    && left.cacheSavingsUsd === right.cacheSavingsUsd
}

function usageOf(event) {
  if (event.type === 'assistant/message' && event.data?.usage !== undefined && event.data.usage !== null) {
    return event.data.usage
  }
  if (event.type !== 'assistant/message' && event.type !== 'assistant/attempt') return undefined
  const stream = event.data?.stream
  if (!Array.isArray(stream)) return undefined
  for (let index = stream.length - 1; index >= 0; index -= 1) {
    const record = stream[index]
    if (record?.type === 'chunk' && record.chunk?.type === 'usage') return record.chunk.usage
  }
  return undefined
}

/**
 * Pure projection transition. The same step's repeated settlement replaces
 * its previous sample; `llm/retry-started` closes that slot so a retried
 * attempt adds to the estimate.
 */
export function applyPriceEvent(state, event) {
  if (event === null || typeof event !== 'object') return state

  if (event.type === 'request/context') {
    const provider = typeof event.data?.provider === 'string' ? event.data.provider : ''
    const model = typeof event.data?.model === 'string' ? event.data.model : ''
    if (provider === '' && model === '') return state
    if (state.route?.provider === provider && state.route?.model === model) return state
    return { ...state, route: { provider, model } }
  }

  if (event.type === 'llm/retry-started') {
    return state.last !== null
      && state.last.turn === event.data?.turn
      && state.last.step === event.data?.step
      ? { ...state, last: null }
      : state
  }

  if (event.type !== 'assistant/message' && event.type !== 'assistant/attempt') return state
  const sample = usageOf(event)
  if (sample === undefined || sample === null) return state

  const turn = Number(event.data?.turn)
  const step = Number(event.data?.step)
  if (!Number.isSafeInteger(turn) || !Number.isSafeInteger(step) || turn < 0 || step < 0) return state

  const buckets = bucketsFrom(sample)
  const contribution = priceUsage({ buckets, route: state.route, time: event.time })
  const previous = state.last !== null && state.last.turn === turn && state.last.step === step
    ? state.last
    : null
  if (previous !== null
    && bucketsEqual(previous.buckets, buckets)
    && contributionEqual(previous.contribution, contribution)) {
    return state
  }

  const totals = addReplacing(state.totals, previous?.buckets, buckets)
  const before = previous?.contribution
  return {
    ...state,
    totals,
    costUsd: Math.max(0, state.costUsd - (before?.costUsd ?? 0) + contribution.costUsd),
    costNoCacheUsd: Math.max(0, state.costNoCacheUsd - (before?.costNoCacheUsd ?? 0) + contribution.costNoCacheUsd),
    cacheSavingsUsd: Math.max(0, state.cacheSavingsUsd - (before?.cacheSavingsUsd ?? 0) + contribution.cacheSavingsUsd),
    cacheHitShare: cacheHitOf(totals),
    peakCalls: Math.max(0, state.peakCalls - (before?.peak === true ? 1 : 0) + (contribution.peak ? 1 : 0)),
    offPeakCalls: Math.max(0, state.offPeakCalls - (before?.peak === false ? 1 : 0) + (contribution.peak ? 0 : 1)),
    pricedCalls: Math.max(0, state.pricedCalls - (before?.priced === true ? 1 : 0) + (contribution.priced ? 1 : 0)),
    unpricedCalls: Math.max(0, state.unpricedCalls - (before?.priced === false ? 1 : 0) + (contribution.priced ? 0 : 1)),
    last: { turn, step, buckets, contribution },
  }
}

/**
 * Estimated cost of the usage settlements whose event time falls in
 * `[from, to)`. This is the range fold used for calendar-month totals; it
 * applies the same route, retry, and replacement rules as the Session
 * projection without needing to materialize one state per Session.
 */
export function costInRange(events, from, to, inheritedEventCount = 0) {
  if (!Number.isFinite(from) || !Number.isFinite(to) || to <= from) return 0
  const inherited = Math.max(0, Number(inheritedEventCount) || 0)
  let route = null
  const contributions = []
  let last = null
  for (let eventIndex = 0; eventIndex < events.length; eventIndex += 1) {
    const event = events[eventIndex]
    if (event === null || typeof event !== 'object') continue
    if (event.type === 'request/context') {
      const provider = typeof event.data?.provider === 'string' ? event.data.provider : ''
      const model = typeof event.data?.model === 'string' ? event.data.model : ''
      if (provider !== '' || model !== '') route = { provider, model }
      continue
    }
    if (event.type === 'llm/retry-started') {
      if (last !== null && last.turn === event.data?.turn && last.step === event.data?.step) last = null
      continue
    }
    if (event.type !== 'assistant/message' && event.type !== 'assistant/attempt') continue
    const sample = usageOf(event)
    if (sample === undefined || sample === null) continue
    const turn = Number(event.data?.turn)
    const step = Number(event.data?.step)
    if (!Number.isSafeInteger(turn) || !Number.isSafeInteger(step) || turn < 0 || step < 0) continue
    const contribution = priceUsage({ buckets: bucketsFrom(sample), route, time: event.time })
    if (last !== null && last.turn === turn && last.step === step) {
      contributions[last.index] = { eventIndex, time: event.time, costUsd: contribution.costUsd }
    } else {
      const index = contributions.length
      contributions.push({ eventIndex, time: event.time, costUsd: contribution.costUsd })
      last = { turn, step, index }
    }
  }
  let total = 0
  for (const entry of contributions) {
    if (entry.eventIndex >= inherited && entry.time >= from && entry.time < to) total += entry.costUsd
  }
  return total
}

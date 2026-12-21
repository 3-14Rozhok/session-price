import { z } from 'zod'
import { DEFAULT_USD_RUB, applyPriceEvent, costInRange, createInitialState } from './cost.js'

const CBR_URL = 'https://www.cbr-xml-daily.ru/daily_json.js'
/** The displayed ruble rate is the CBR nominal rate plus a 3% markup. */
const RUB_RATE_MARKUP = 1.03
const RATE_TTL_MS = 6 * 60 * 60 * 1000
const RATE_PATH = '/api/session-price/rate'
const MONTH_PATH = '/api/session-price/month'
const MONTH_CACHE_TTL_MS = 60 * 1000

/** Current USD/RUB rate, refreshed lazily from the CBR daily feed. */
let currentRate = { usdRub: DEFAULT_USD_RUB * RUB_RATE_MARKUP, source: 'fallback', fetchedAt: 0 }
let rateRequest = null
let monthCache = { key: '', at: 0, costUsd: 0, sessions: 0 }

async function fetchRate() {
  const response = await fetch(CBR_URL, {
    headers: { accept: 'application/json' },
    signal: AbortSignal.timeout(8_000),
  })
  if (!response.ok) throw new Error(`CBR feed returned HTTP ${response.status}`)
  const data = await response.json()
  const usd = data?.Valute?.USD
  const nominal = Number(usd?.Nominal)
  const value = Number(usd?.Value)
  if (!Number.isFinite(nominal) || nominal <= 0 || !Number.isFinite(value) || value <= 0) {
    throw new Error('CBR feed has no usable USD value')
  }
  return { usdRub: (value / nominal) * RUB_RATE_MARKUP, source: 'cbr', fetchedAt: Date.now() }
}

async function ensureRate(force = false) {
  if (!force
    && currentRate.source === 'cbr'
    && Date.now() - currentRate.fetchedAt < RATE_TTL_MS) {
    return currentRate
  }
  if (rateRequest !== null) return rateRequest
  rateRequest = fetchRate()
    .then((rate) => {
      currentRate = rate
      return currentRate
    })
    .catch(() => currentRate)
    .finally(() => { rateRequest = null })
  return rateRequest
}

export async function computeMonthCost(sessionQuery, from, to) {
  const key = `${from}:${to}`
  if (monthCache.key === key && Date.now() - monthCache.at < MONTH_CACHE_TTL_MS) {
    return monthCache
  }
  const records = await sessionQuery.listSessions()
  const candidates = records.filter(record => record?.header?.createdAt < to)
  let total = 0
  let sessions = 0
  let index = 0
  const worker = async () => {
    while (true) {
      const current = index
      index += 1
      if (current >= candidates.length) return
      try {
        const snapshot = await sessionQuery.readSession(candidates[current].header.id)
        const events = Array.isArray(snapshot?.events) ? snapshot.events : []
        const cost = costInRange(events, from, to, snapshot?.inheritedEventCount ?? 0)
        if (cost > 0) sessions += 1
        total += cost
      } catch {
        // A Session that cannot be read contributes nothing to this estimate.
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(4, candidates.length) }, worker))
  monthCache = { key, at: Date.now(), costUsd: total, sessions }
  return monthCache
}

const bucketsSchema = z.object({
  uncachedInputTokens: z.number().int().nonnegative(),
  outputTokens: z.number().int().nonnegative(),
  cacheReadTokens: z.number().int().nonnegative(),
  cacheWriteTokens: z.number().int().nonnegative(),
}).strict()

const contributionSchema = z.object({
  costUsd: z.number().nonnegative(),
  costNoCacheUsd: z.number().nonnegative(),
  cacheSavingsUsd: z.number().nonnegative(),
  peak: z.boolean(),
  priced: z.boolean(),
}).strict()

const stateSchema = z.object({
  route: z.object({ provider: z.string(), model: z.string() }).strict().nullable(),
  totals: bucketsSchema,
  costUsd: z.number().nonnegative(),
  costNoCacheUsd: z.number().nonnegative(),
  cacheSavingsUsd: z.number().nonnegative(),
  cacheHitShare: z.number().min(0).max(1).nullable(),
  peakCalls: z.number().int().nonnegative(),
  offPeakCalls: z.number().int().nonnegative(),
  pricedCalls: z.number().int().nonnegative(),
  unpricedCalls: z.number().int().nonnegative(),
  last: z.object({
    turn: z.number().int().nonnegative(),
    step: z.number().int().nonnegative(),
    buckets: bucketsSchema,
    contribution: contributionSchema,
  }).strict().nullable(),
}).strict()

const projection = {
  key: 'sessionPrice',
  stateVersion: 1,
  stateSchema,
  init: () => createInitialState(),
  apply: (state, event) => applyPriceEvent(state, event),
  wire: { viewSchema: stateSchema, view: (state) => state },
}

/** Required Host service: the per-Session projection registry. */
export const inject = ['sessionProjections']

/**
 * Register the Session cost projection and a small authenticated route that
 * serves the current CBR USD/RUB rate to the browser card.
 */
export function apply(ctx) {
  void ensureRate()

  ctx.effect(() => {
    let disposed = false
    let handle = null
    void ctx.sessionProjections.register(projection).then((registered) => {
      if (disposed) {
        void registered.dispose()
        return
      }
      handle = registered
    }, (error) => {
      ctx.logger.warn(`session-price: projection registration failed: ${String(error)}`)
    })
    return () => {
      disposed = true
      if (handle !== null) {
        void handle.dispose()
        handle = null
      }
    }
  }, 'session-price: cost projection')

  ctx.inject(['webServer'], (scope) => {
    scope.effect(() => scope.webServer.register({
      kind: 'exact',
      auth: 'required',
      path: RATE_PATH,
      handler: async (req, res) => {
        if (req.method !== 'GET') {
          res.statusCode = 405
          res.setHeader('allow', 'GET')
          res.end('Method Not Allowed')
          return
        }
        const rate = await ensureRate()
        res.statusCode = 200
        res.setHeader('content-type', 'application/json; charset=utf-8')
        res.setHeader('cache-control', 'no-store')
        res.end(JSON.stringify({
          usdRub: rate.usdRub,
          source: rate.source,
          fetchedAt: rate.fetchedAt,
        }))
      },
    }), `session-price: GET ${RATE_PATH}`)
  })

  ctx.inject(['webServer', 'sessionQuery'], (scope) => {
    scope.effect(() => scope.webServer.register({
      kind: 'exact',
      auth: 'required',
      path: MONTH_PATH,
      handler: async (req, res) => {
        if (req.method !== 'GET') {
          res.statusCode = 405
          res.setHeader('allow', 'GET')
          res.end('Method Not Allowed')
          return
        }
        let from = Number.NaN
        let to = Number.NaN
        try {
          const url = new URL(String(req.url), 'http://localhost')
          const fromRaw = url.searchParams.get('from')
          const toRaw = url.searchParams.get('to')
          if (fromRaw !== null && toRaw !== null) {
            from = Number(fromRaw)
            to = Number(toRaw)
          }
        } catch {
          // Invalid URL shape falls through to the 400 below.
        }
        const maxRange = 366 * 24 * 60 * 60 * 1000
        if (!Number.isFinite(from) || !Number.isFinite(to) || from >= to || to - from > maxRange) {
          res.statusCode = 400
          res.setHeader('content-type', 'application/json; charset=utf-8')
          res.end(JSON.stringify({ error: 'from and to must describe a range of at most 366 days' }))
          return
        }
        try {
          const result = await computeMonthCost(scope.sessionQuery, from, to)
          res.statusCode = 200
          res.setHeader('content-type', 'application/json; charset=utf-8')
          res.setHeader('cache-control', 'no-store')
          res.end(JSON.stringify({
            costUsd: result.costUsd,
            from,
            to,
            sessions: result.sessions,
            updatedAt: result.at,
          }))
        } catch {
          res.statusCode = 500
          res.setHeader('content-type', 'application/json; charset=utf-8')
          res.end(JSON.stringify({ error: 'month total unavailable' }))
        }
      },
    }), `session-price: GET ${MONTH_PATH}`)
  })
}

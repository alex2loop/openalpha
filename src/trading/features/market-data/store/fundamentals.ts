import type { FundamentalRow } from '@/trading/features/market-data/store/market-snapshot'
import type { MarketRef, Ticker, TradingDay } from '@/trading/kernel/instrument'
import type { FundamentalSnapshot } from '@/trading/kernel/market/market-data'
import type { StoreDeps } from '@/trading/kernel/store/store-row'
import { assertNotAborted } from '@/core/errors'
import { metricsSchema, toFundamental } from '@/trading/features/market-data/store/market-snapshot'
import { ticker as brandTicker } from '@/trading/kernel/instrument'
import { parseJson } from '@/trading/kernel/store/store-row'

interface LatestFundamentalsOptions {
  readonly market: MarketRef
  /** Snapshots stamped before this day are not read: a name last snapshotted long ago has left
   *  the set the refresh keeps current. */
  readonly fromDay: TradingDay
  readonly signal: AbortSignal
}

/** The newest snapshot per name stamped on or after `fromDay`. */
export interface LatestFundamentalsRead {
  listLatestFundamentals(
    options: LatestFundamentalsOptions
  ): Promise<readonly FundamentalSnapshot[]>
}

/** The newest snapshot per name since `fromDay`, in one statement. Two sources writing the same
 *  `as_of` leave two rows for a name; the more recently fetched one wins. */
export async function listLatestFundamentals(
  deps: StoreDeps,
  options: LatestFundamentalsOptions
): Promise<readonly FundamentalSnapshot[]> {
  assertNotAborted(options.signal)

  const p = deps.dialect.param
  const rows = await deps.db.query<FundamentalRow>(
    `SELECT f.* FROM fundamental_snapshots f ` +
      `JOIN (SELECT ticker, MAX(as_of) AS latest FROM fundamental_snapshots ` +
      `WHERE market = ${p(1)} AND as_of >= ${p(2)} GROUP BY ticker) l ` +
      `ON f.market = ${p(3)} AND f.ticker = l.ticker AND f.as_of = l.latest`,
    [options.market, options.fromDay, options.market]
  )
  const newest = new Map<string, FundamentalRow>()

  for (const row of rows) {
    const current = newest.get(row.ticker)

    if (current === undefined || row.fetched_at > current.fetched_at) {
      newest.set(row.ticker, row)
    }
  }

  return [...newest.values()].map(toFundamental)
}

interface SharesOutstandingOptions {
  readonly market: MarketRef
  readonly signal: AbortSignal
}

/** The latest known share count per ticker — the denominator foreign-room percentages are
 *  computed against. Names without a stored fundamental are simply absent from the map.
 *
 *  The join can return two rows for one ticker when two sources both wrote the market's latest
 *  `as_of` (the write key includes `source_id`); the winner is picked explicitly below by most
 *  recent `fetched_at` rather than left to whichever row the query happened to return last. */
export async function listSharesOutstanding(
  deps: StoreDeps,
  options: SharesOutstandingOptions
): Promise<ReadonlyMap<Ticker, number>> {
  assertNotAborted(options.signal)

  const p = deps.dialect.param
  const rows = await deps.db.query<{
    readonly ticker: string
    readonly payload: string
    readonly fetched_at: number
  }>(
    `SELECT f.ticker, f.payload, f.fetched_at FROM fundamental_snapshots f ` +
      `JOIN (SELECT ticker, MAX(as_of) AS latest FROM fundamental_snapshots ` +
      `WHERE market = ${p(1)} GROUP BY ticker) l ` +
      `ON f.market = ${p(2)} AND f.ticker = l.ticker AND f.as_of = l.latest`,
    [options.market, options.market]
  )
  const winners = new Map<
    Ticker,
    { readonly sharesOutstanding: number; readonly fetchedAt: number }
  >()

  for (const row of rows) {
    const metrics = parseJson(row.payload, 'fundamental snapshot', (value) =>
      metricsSchema.parse(value)
    )

    if (metrics.sharesOutstanding === undefined || metrics.sharesOutstanding <= 0) {
      continue
    }

    const ticker = brandTicker(row.ticker)
    const current = winners.get(ticker)

    if (current === undefined || row.fetched_at > current.fetchedAt) {
      winners.set(ticker, {
        sharesOutstanding: metrics.sharesOutstanding,
        fetchedAt: row.fetched_at,
      })
    }
  }

  return new Map([...winners].map(([ticker, entry]) => [ticker, entry.sharesOutstanding]))
}

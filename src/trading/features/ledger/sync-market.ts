import type { Logger } from '@/core/logging/logger'
import type { SyncListing } from '@/trading/features/ledger/sync-listing'
import type { Caveat } from '@/trading/kernel/caveat'
import type { InstrumentRef, Ticker } from '@/trading/kernel/instrument'
import type { Market, MarketRegistry } from '@/trading/markets/types'
import type { Venue } from '@/trading/venues/types'
import { isAbortError } from '@/core/errors'
import { formatErrForLog } from '@/core/security/credentials'
import { resolveInstrument } from '@/trading/features/market-data/resolve'
import { ticker } from '@/trading/kernel/instrument'

// What a detector's own caveat says went wrong, for the cases where "no market resolved this" is
// not the fact. Anything unnamed here stays `unlisted`, which is the only one that is a statement
// about the ticker rather than about the attempt.
const SKIP_BY_CAVEAT: Readonly<Record<string, MarketSkip>> = Object.freeze({
  'market.detector-failed': 'unreachable',
})

/** The skips a market lookup can name; each is one of the sync's own `SkipReason`. */
type MarketSkip = 'unlisted' | 'ambiguous' | 'unreachable'

interface MarketAsk {
  readonly venue: Venue
  readonly markets: MarketRegistry
  readonly logger: Logger
  readonly signal: AbortSignal
}

/** The catalog's own answer where it has one, and the detectors otherwise. The venue naming the
 *  instrument its `instId` addresses is stronger evidence than polling every market about a bare
 *  ticker - it is the venue's own fill - so a catalog hit is authoritative over a stored market's
 *  claim on the same name, and no cross-market ambiguity arises to report. It is also what keeps a
 *  burst of fills from spending one `detection: 'fetched'` provider call each. */
export async function marketOf(
  input: MarketAsk,
  found: { readonly named?: InstrumentRef; readonly asset: string; readonly listed: SyncListing }
): Promise<Market | MarketSkip> {
  const market = found.named === undefined ? null : input.markets.find(found.named.market)

  return market ?? (await resolvedMarket(input, found.asset, found.listed))
}

/** What the exchange itself says it trades, for a fill it has just reported. The listing endpoint is
 *  public and takes no credentials, so it answers when the ranked providers are all metered out —
 *  and whether this venue trades an instrument is not a question a market-cap index answers better.
 *  It names no market, so `candidacy` picks one: pure, synchronous, and conclusive only when exactly
 *  one of the venue's markets could claim the ticker at all. */
async function listedMarket(
  input: MarketAsk,
  symbol: Ticker,
  listed: SyncListing
): Promise<Market | MarketSkip> {
  const [only, second] = input.venue.manifest.markets.flatMap((ref) => {
    const market = input.markets.find(ref)

    return market !== null && market.candidacy(symbol) === 'possible' ? [market] : []
  })

  if (only === undefined || second !== undefined) {
    return 'unreachable'
  }

  return (await listed()).tickers.has(symbol) ? only : 'unreachable'
}

/** The first named caveat wins; the two this maps are alternatives, never companions — one says the
 *  detector could not be asked and the other that it answered twice. */
function skipForCaveats(caveats: readonly Caveat[]): MarketSkip {
  for (const caveat of caveats) {
    const reason = SKIP_BY_CAVEAT[caveat.code]

    if (reason !== undefined) {
      return reason
    }
  }

  return 'unlisted'
}

/** A symbol no registered market claims is skipped, never guessed at: a row filed under the wrong
 *  market prices against the wrong calendar forever.
 *
 *  Asked of the markets the venue holds and no others. An unqualified ask reaches every registered
 *  market, and resolution is local-first, so a ticker a stored market claims never gets as far as
 *  the one this venue actually trades — UNI is a VN equity and Uniswap both, and a crypto
 *  exchange's UNI fill resolved to the board. Every held market is asked rather than the first
 *  match taken, so registration order decides nothing and a genuine collision is still reported. */
async function resolvedMarket(
  input: MarketAsk,
  asset: string,
  listed: SyncListing
): Promise<Market | MarketSkip> {
  const symbol = ticker(asset)

  try {
    const resolutions = await Promise.all(
      input.venue.manifest.markets.map((market) =>
        resolveInstrument(input.markets, { ticker: symbol, market, signal: input.signal })
      )
    )
    const [only, second] = resolutions.flatMap((entry) =>
      entry.kind === 'resolved' ? [entry.market] : []
    )

    if (second !== undefined) {
      return 'ambiguous'
    }

    if (only !== undefined) {
      return only
    }

    // A market that detects by fetching answers "no market lists this" the same way it answers
    // "I could not ask". Reading the second as the first tells the operator a listed coin is listed
    // nowhere, and a burst of fills is exactly what exhausts a provider's rate limit.
    const reason = skipForCaveats(
      resolutions.flatMap((entry) => (entry.kind === 'unresolved' ? entry.result.caveats : []))
    )

    // Only a detector nobody could reach earns the venue's own word. `unlisted` and `ambiguous` are
    // answers, and taking the listing over either would file a row against a market that declined it.
    return reason === 'unreachable' ? await listedMarket(input, symbol, listed) : reason
  } catch (err: unknown) {
    if (isAbortError(err)) {
      throw err
    }

    input.logger.warn('ledger.sync_instrument_unresolved', {
      venue: input.venue.manifest.id,
      asset,
      err: formatErrForLog(err),
    })

    return 'unreachable'
  }
}

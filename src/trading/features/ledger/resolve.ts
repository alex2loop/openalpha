import type { Logger } from '@/core/logging/logger'
import type { LedgerStore } from '@/trading/features/ledger/store/ledger'
import type {
  FillSource,
  LedgerTxnDraft,
  LedgerTxnDraftInput,
  TradeTxnDraft,
  TradeTxnDraftInput,
} from '@/trading/features/ledger/types'
import type { TradingCosts } from '@/trading/kernel/config'
import type { CurrencyCode, Region } from '@/trading/kernel/instrument'
import type { LedgerEntryId } from '@/trading/kernel/operator/book'
import type { SELL_ALL } from '@/trading/kernel/surface/surface'
import type { MarketRegistry } from '@/trading/markets/types'
import type { VenueRegistry } from '@/trading/venues/types'
import { isAbortError, ValidationError } from '@/core/errors'
import { formatErrForLog } from '@/core/security/credentials'
import { foldBook } from '@/trading/features/ledger/book'
import { isTradeDraft } from '@/trading/features/ledger/draft'
import { resolveVenueFill } from '@/trading/features/ledger/fills'
import { orderLedger } from '@/trading/features/ledger/ordering'
import { buildVenueFillKey } from '@/trading/features/ledger/sync'
import { isSellAllDraft } from '@/trading/features/ledger/types'
import { resolveRegionDay } from '@/trading/features/market-data/resolve'
import { isSameInstrument } from '@/trading/kernel/instrument'
import { estimatedFee, resolveTradeCost } from '@/trading/markets/cost'
import { venueParam } from '@/trading/render/format'

/** What resolving a draft reads. `LedgerMutateDeps` satisfies it, which keeps this file from
 *  importing the write path it feeds. */
interface ResolveDeps {
  readonly markets: MarketRegistry
  readonly venues: VenueRegistry
  readonly costs: TradingCosts
  readonly logger: Logger
  readonly ledger: Pick<LedgerStore, 'listAll' | 'findByIdempotency'>
  readonly baseCurrency: CurrencyCode
  readonly defaultRegion: Region
}

/** Narrowed here rather than exported from the ledger's types: only this file resolves a close, so
 *  the shape it resolves has no second reader. */
type CloseDraft = Extract<LedgerTxnDraftInput, { readonly quantity: typeof SELL_ALL }>

type VenueFillMatch = NonNullable<Awaited<ReturnType<typeof resolveVenueFill>>>

interface ResolveOptions {
  readonly signal: AbortSignal
  /** The row an edit replaces: the fill it was booked from is its own, not one booked twice. */
  readonly replacing?: LedgerEntryId
}

/** The row as it will be stored, and where each of its figures came from. */
interface ResolvedDraft {
  readonly draft: LedgerTxnDraft
  readonly fillSource: FillSource
}

/** The trade paths resolve to a trade, so a caller may read the quantity they just resolved without
 *  re-narrowing the whole draft union. */
interface ResolvedTrade extends ResolvedDraft {
  readonly draft: TradeTxnDraft
}

/** A stored row states its quantity and its fee. A close resolves the quantity first, because it
 *  has no notional to price a fee against until the book has answered how much it holds. */
export async function resolveDraft(
  deps: ResolveDeps,
  draft: LedgerTxnDraftInput,
  options: ResolveOptions
): Promise<ResolvedDraft> {
  if (isSellAllDraft(draft)) {
    return resolveClose(deps, draft, options)
  }

  return isTradeDraft(draft)
    ? resolveTrade(deps, draft, options)
    : { draft, fillSource: 'operator' }
}

/** A close sells what the book holds, so the venue prices it but never sizes it above that. The two
 *  differ by any residue the book never recorded, and a close sized above the book is one the
 *  validator can never admit - leaving a position no close can ever clear. A venue that filled less
 *  keeps its own figure: that is a partial sale, not a residue. */
async function resolveClose(
  deps: ResolveDeps,
  draft: CloseDraft,
  options: ResolveOptions
): Promise<ResolvedDraft> {
  const sized = await resolveCloseQuantity(deps, draft, options.signal)
  const resolved = await resolveTrade(deps, sized, options)

  if (resolved.draft.quantity <= sized.quantity) {
    return resolved
  }

  return { draft: { ...resolved.draft, quantity: sized.quantity }, fillSource: 'venuePriced' }
}

/** The venue's own figures whenever it can name the fill, and the configured rate when it cannot.
 *  An unreachable venue degrades to the rate rather than refusing the write: the operator made this
 *  trade whether or not the exchange answers.
 *
 *  A fill the book already holds under the venue's key is refused: `/trade`, the exit tick and
 *  `/record sync` booked it, and typing it again would count the trade twice.
 *
 *  A stated fee survives the venue's answer. Quantity and price are facts of execution the operator
 *  cannot hold, but the fee is one they can - a rebate or a tier the config does not know - so the
 *  venue sizes the row and their figure prices it. */
async function resolveTrade(
  deps: ResolveDeps,
  draft: TradeTxnDraftInput,
  options: ResolveOptions
): Promise<ResolvedTrade> {
  const matched = await findVenueFill(deps, draft, options.signal)

  if (matched === undefined) {
    return { draft: withFee(draft, deps.costs), fillSource: 'operator' }
  }

  await assertFillUnbooked(deps, matched, options)

  return draft.fee === undefined
    ? { draft: matched.draft, fillSource: 'venue' }
    : { draft: { ...matched.draft, fee: draft.fee }, fillSource: 'venueSized' }
}

/** Undefined when the venue cannot be asked or names no single fill: the failure is logged and the
 *  write goes on, an abort is not swallowed. */
async function findVenueFill(
  deps: ResolveDeps,
  draft: TradeTxnDraftInput,
  signal: AbortSignal
): Promise<VenueFillMatch | undefined> {
  try {
    return await resolveVenueFill({
      markets: deps.markets,
      venues: deps.venues,
      draft,
      book: { dayAt: (at) => resolveRegionDay(deps.markets, deps.defaultRegion, at) },
      logger: deps.logger,
      signal,
    })
  } catch (err: unknown) {
    if (isAbortError(err)) {
      throw err
    }

    deps.logger.warn('ledger.venue_fill_unavailable', {
      venue: draft.venue,
      ticker: draft.instrument.ticker,
      at: draft.at,
      err: formatErrForLog(err),
    })

    return undefined
  }
}

async function assertFillUnbooked(
  deps: ResolveDeps,
  matched: VenueFillMatch,
  options: ResolveOptions
): Promise<void> {
  const { draft } = matched
  const stored = await deps.ledger.findByIdempotency({
    idempotencyKey: buildVenueFillKey(draft.venue, matched.orderId),
    signal: options.signal,
  })

  if (stored === null || stored.entry.id === options.replacing) {
    return
  }

  throw new ValidationError(`${draft.venue} fill ${matched.orderId} is already booked`, {
    key: 'errors.ledgerFillBooked',
    params: {
      ticker: draft.instrument.ticker,
      venue: venueParam(draft.venue),
      day: { day: draft.at },
    },
  })
}

/** A close carries no count, so the book supplies one: the settled quantity on the day the sale
 *  happened, which is both what the operator held and the largest sell the validator admits. Folded
 *  at that day rather than today, so recording a past close is not sized by a later book. */
async function resolveCloseQuantity(
  deps: ResolveDeps,
  draft: CloseDraft,
  signal: AbortSignal
): Promise<TradeTxnDraftInput> {
  const { instrument, venue, at } = draft
  const entries = await deps.ledger.listAll(signal)
  const book = foldBook(orderLedger(entries), at, deps.baseCurrency)
  const held = book.positions.find(
    (position) => position.venue === venue && isSameInstrument(position.instrument, instrument)
  )

  if (held === undefined || held.settledQuantity <= 0) {
    throw new ValidationError(
      `close of ${instrument.ticker} at ${venue} has nothing settled on ${at}`,
      {
        key: 'errors.ledgerNothingSettled',
        params: { ticker: instrument.ticker, venue: venueParam(venue), day: { day: at } },
      }
    )
  }

  return { ...draft, quantity: held.settledQuantity }
}

/** The one place a fee the operator did not state comes from. A venue with no configured rate has
 *  nothing to derive it from, and a guessed zero would understate the book forever.
 *
 *  The quantity is never derived alongside it. A venue billing in the delivered asset charges the
 *  maker or the taker rate depending on how the order filled, which only the exchange knows, so a
 *  quantity computed from the configured rate would be a guess stored as a recorded fact. */
function withFee(draft: TradeTxnDraftInput, costs: TradingCosts): TradeTxnDraft {
  const { fee } = draft

  if (fee !== undefined) {
    return { ...draft, fee }
  }

  const cost = resolveTradeCost(draft.venue, costs)

  if (cost === undefined) {
    throw new ValidationError(`no configured cost rate for ${draft.venue} - state the fee`, {
      key: 'errors.ledgerNoCostRate',
      params: { venue: venueParam(draft.venue) },
    })
  }

  const rate = draft.kind === 'sell' ? cost.sellRate : cost.buyRate

  return { ...draft, fee: estimatedFee(draft.quantity * draft.unitPrice, rate) }
}

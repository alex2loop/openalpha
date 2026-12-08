import type { Locale } from '@/core/types/locale'
import type { Holding, ValuedBook, ValuedPosition } from '@/trading/features/portfolio/types'
import type {
  CurrencyCode,
  InstrumentKind,
  MarketRef,
  PortfolioSegment,
  TradingDay,
} from '@/trading/kernel/instrument'
import type { StopCover, StopDistance } from '@/trading/kernel/operator/alert'
import type { RiskCapSet } from '@/trading/kernel/operator/profile'
import type { RenderContext } from '@/trading/render/format'
import type { QuoteConvention, QuotedIn } from '@/trading/render/money'
import { formatDay, pluralKey, t } from '@/i18n'
import { toCurrentCycles } from '@/trading/features/portfolio/folds/holdings'
import { renderUnplannedLine, riskFacts } from '@/trading/features/portfolio/render/attention'
import { buildInstrumentKey } from '@/trading/kernel/instrument'
import { isBelowMinimumSize } from '@/trading/kernel/venue/catalog'
import { costAfterDividends } from '@/trading/markets/cost'
import {
  formatCount,
  formatFixedFraction,
  formatQuantity,
  formatSignedFixedFraction,
  renderVenueName,
  SECTION_ICONS,
} from '@/trading/render/format'
import { renderKindBadge } from '@/trading/render/kind-badge'
import { INDENT, renderEmptyLine, renderSectionTitle, toFactLines } from '@/trading/render/layout'
import { renderMarketBlocks, toMarketBlocks } from '@/trading/render/market-blocks'
import {
  formatMoney,
  formatQuotedPrice,
  formatSignedMoney,
  quotedInOf,
} from '@/trading/render/money'
import { ABSENT_CELL } from '@/trading/render/number'
import { renderPricePair } from '@/trading/render/price-pair'

/** How each holding's market quotes a price, and the currency the book is folded in. A renderer
 *  cannot reach the registry, so the command resolves one entry per market in the book. */
export interface BookDisplay {
  readonly currency: CurrencyCode
  /** Where the text is going: its clock, its line width, and whether it can hold a padded column.
   *  Resolved once per command from `ctx.surface`. */
  readonly context: RenderContext
  readonly quoteConventions?: ReadonlyMap<MarketRef, QuoteConvention>
  readonly marketIcons: ReadonlyMap<MarketRef, string>
  /** Per instrument key, the kind the stored record files it under. A renderer cannot reach the
   *  store, so the command resolves one map for the whole book. */
  readonly instrumentKinds?: ReadonlyMap<string, InstrumentKind>
  /** Distance to stop per held instrument, keyed by `buildInstrumentKey`. */
  readonly stopDistances?: ReadonlyMap<string, StopDistance>
  readonly restingStops?: ReadonlyMap<string, StopCover>
  /** The cap on one sector, so a concentration row is read against the limit it will be measured by
   *  rather than in isolation. */
  readonly sectorCapPctNav: number
  /** Per-segment caps, so an allocation row is read against the limit its weight will be measured
   *  by rather than in isolation. */
  readonly segmentCaps?: Readonly<Record<PortfolioSegment, RiskCapSet>>
  /** Segments a venue holds: only those can be switched back on, so only those are named off. */
  readonly heldSegments: ReadonlySet<string>
  /** Per instrument key, the smallest order any venue holding it accepts. */
  readonly minimumSizes?: ReadonlyMap<string, number>
  /** The weight each segment prints at. Apportioned once for the whole message, because a segment
   *  stated by the allocation table and again by a line below it must not read two ways. */
  readonly segmentWeights: ReadonlyMap<PortfolioSegment, number>
}

/** What a row reads beyond the book's display: the day each holding opened. */
interface PositionDisplay extends BookDisplay {
  readonly openedOn: ReadonlyMap<string, TradingDay>
}

export function renderPositionSection(
  locale: Locale,
  book: ValuedBook,
  display: BookDisplay
): readonly string[] {
  const holdings = book.positions.filter((valued) => !isUntradeable(valued, display))
  const residue = book.positions.length - holdings.length

  if (holdings.length === 0) {
    return [
      renderEmptyLine(SECTION_ICONS.positions, t(locale, 'trading.render.portfolio.noPositions')),
      ...renderResidueLine(locale, residue),
    ]
  }

  const blocks = toMarketBlocks(holdings, (valued) => valued.position.instrument.market)
  const shown = { ...display, openedOn: openedDaysOf(book, display) }

  return [
    renderSectionTitle(SECTION_ICONS.positions, t(locale, 'trading.render.portfolio.positions')),
    ...renderMarketBlocks(locale, blocks, {
      icons: display.marketIcons,
      renderRows: (positions) =>
        positions.flatMap((valued) => renderPosition(locale, valued, shown)),
    }),
    ...renderUnplannedLine(locale, stopDistancesOf(holdings, display)),
    ...renderResidueLine(locale, residue),
  ]
}

/** Only the holdings this section printed: a name held back as residue would otherwise be counted
 *  under a block it has no row in. */
function stopDistancesOf(
  holdings: readonly ValuedPosition[],
  display: BookDisplay
): readonly StopDistance[] {
  return holdings.flatMap((valued) => {
    const distance = display.stopDistances?.get(buildInstrumentKey(valued.position.instrument))

    return distance === undefined ? [] : [distance]
  })
}

/** A row this section held back still counts toward NAV and toward the allocation table above, so
 *  omitting it silently leaves a weight with nothing under it. */
function renderResidueLine(locale: Locale, residue: number): readonly string[] {
  if (residue === 0) {
    return []
  }

  return [
    `${INDENT[1]}${t(
      locale,
      pluralKey(residue, 'trading.render.portfolio.residueOne', 'trading.render.portfolio.residue'),
      { count: formatCount(locale, residue) }
    )}`,
  ]
}

/** What a full exit left behind: the venue will not trade a quantity this small, so the row would
 *  state a holding the operator can neither sell nor act on. Its value still counts toward NAV,
 *  which is where a fraction of a unit belongs. */
function isUntradeable(valued: ValuedPosition, display: BookDisplay): boolean {
  const key = buildInstrumentKey(valued.position.instrument)

  return isBelowMinimumSize(valued.position.quantity, display.minimumSizes?.get(key))
}

function renderPosition(
  locale: Locale,
  valued: ValuedPosition,
  display: PositionDisplay
): readonly string[] {
  const { instrument, quantity, currency } = valued.position
  const convention = display.quoteConventions?.get(instrument.market)
  const quoted = { currency, ...quotedInOf(convention) }
  const key = buildInstrumentKey(instrument)
  const cost = holdingCostOf(valued.position, convention)
  const shared = {
    ticker: `${instrument.ticker}${renderKindBadge(locale, display.instrumentKinds?.get(key))}`,
    quantity: formatQuantity(locale, quantity),
  }

  if (valued.kind === 'unpriced') {
    return renderUnpricedPosition(locale, valued, { display, shared, cost, quoted })
  }

  return [
    ...toFactLines(
      [
        shared.ticker,
        shared.quantity,
        formatMoney(locale, valued.valueBase, display.currency),
        t(locale, 'trading.render.portfolio.positionWeight', {
          weight:
            valued.weightPctNav === undefined
              ? ABSENT_CELL
              : formatFixedFraction(locale, valued.weightPctNav),
        }),
      ],
      display.context,
      1
    ),
    ...renderPriceLines(locale, valued, { context: display.context, cost, ...quoted }),
    ...positionFactLines(locale, valued, { ...display, quote: quoted, cost }),
    ...renderVenueSplitLine(locale, valued.position, display.context),
    ...renderUnsettledLine(locale, valued),
  ]
}

interface HoldingCost {
  readonly native: number
  /** What the holding's profit and loss is measured from, in the book's currency. */
  readonly basisBase: number
  /** The cost is after the cash dividends the units earned, so its label says so. */
  readonly isAfterDividends?: true
}

/** Fee-bearing, as the broker app shows it: the entry fee is part of what the holding has to clear,
 *  and the cash dividends the units earned come off it. Native, not base: a price row is quoted the
 *  way its own market quotes, so a crypto cost reads in USD per coin rather than as billions of the
 *  book's currency. `foldBook` drops positions at or below dust, so it never divides by zero. */
function holdingCostOf(position: Holding, convention: QuoteConvention | undefined): HoldingCost {
  const afterDividends = costAfterDividends(position, convention?.dividendTax)

  return afterDividends === undefined
    ? { native: position.costBasisNative / position.quantity, basisBase: position.costBasisBase }
    : {
        native: afterDividends.unitCostNative,
        basisBase: afterDividends.costBasisBase,
        isAfterDividends: true,
      }
}

interface UnpricedParts {
  readonly display: BookDisplay
  readonly shared: { readonly ticker: string; readonly quantity: string }
  readonly cost: HoldingCost
  readonly quoted: QuotedIn
}

function renderUnpricedPosition(
  locale: Locale,
  valued: ValuedPosition,
  parts: UnpricedParts
): readonly string[] {
  const { display, cost } = parts
  const key =
    cost.isAfterDividends === undefined
      ? 'trading.render.portfolio.unpricedDetail'
      : 'trading.render.portfolio.unpricedDetailAfterDividends'

  return [
    `${INDENT[1]}${t(locale, 'trading.render.portfolio.unpriced', parts.shared)}`,
    `${INDENT[2]}${t(locale, key, {
      cost: formatQuotedPrice(locale, cost.native, parts.quoted),
      total: formatMoney(locale, valued.position.costBasisBase, display.currency),
    })}`,
    ...renderVenueSplitLine(locale, valued.position, display.context),
    ...renderUnsettledLine(locale, valued),
  ]
}

type PricedPosition = Extract<ValuedPosition, { readonly kind: 'priced' }>

/** What the holding has done and how old it is, then what leaving it costs on its own line, so the
 *  exit levels never share a line with the return. The unit cost sits on the rows above, so the
 *  row does not restate what it cost to open. */
function positionFactLines(
  locale: Locale,
  valued: PricedPosition,
  display: PositionDisplay & { readonly quote: Partial<QuotedIn>; readonly cost: HoldingCost }
): readonly string[] {
  const key = buildInstrumentKey(valued.position.instrument)
  // Measured from the cost the row states, so a holding that paid dividends reads as a broker's.
  const investedBase = display.cost.basisBase
  const pnlBase = valued.valueBase - investedBase

  return [
    ...toFactLines(
      [
        t(locale, 'trading.render.portfolio.positionDetail', {
          pnl: formatSignedMoney(locale, pnlBase, display.currency),
          pct: returnFraction(locale, pnlBase, investedBase),
        }),
        heldSinceFact(locale, display.openedOn.get(key)),
      ],
      display.context,
      2
    ),
    ...toFactLines(
      riskFacts({
        locale,
        distance: display.stopDistances?.get(key),
        resting: display.restingStops?.get(key),
        price: { at: valued.price, quote: display.quote, context: display.context },
      }),
      display.context,
      2
    ),
  ]
}

/** Only where the holding actually spans custodians. A one-venue holding has no split, and printing
 *  a split of one would state a fact the row above already carries. */
function renderVenueSplitLine(
  locale: Locale,
  holding: Holding,
  context: RenderContext
): readonly string[] {
  const { venueSplit } = holding

  if (venueSplit === undefined) {
    return []
  }

  const [first, ...rest] = venueSplit.map(
    (share) => `${renderVenueName(locale, share.venue)} ${formatQuantity(locale, share.units)}`
  )

  if (first === undefined) {
    return []
  }

  return toFactLines(
    [t(locale, 'trading.render.portfolio.venueSplit', { first }), ...rest],
    context,
    2
  )
}

/** The same dated rows `/price` prints, with what the holder paid above them. */
function renderPriceLines(
  locale: Locale,
  valued: ValuedPosition,
  board: QuotedIn & { readonly context: RenderContext; readonly cost: HoldingCost }
): readonly string[] {
  if (valued.kind !== 'priced') {
    return []
  }

  const { previousClose } = valued

  return renderPricePair(
    locale,
    {
      timezone: board.context.timezone,
      unitCost: board.cost.native,
      ...(board.cost.isAfterDividends === undefined ? {} : { isAfterDividends: true }),
      currency: board.currency,
      ...(previousClose === undefined
        ? {}
        : {
            previousClose: {
              price: previousClose.price,
              at: previousClose.at,
              ...(previousClose.changePct === undefined
                ? {}
                : { changePct: previousClose.changePct }),
            },
          }),
      live: {
        price: valued.price,
        ...(valued.changePct === undefined ? {} : { changePct: valued.changePct }),
        observed: valued.observed,
      },
      ...(board.unit === undefined ? {} : { unit: board.unit }),
      ...(board.display === undefined ? {} : { display: board.display }),
      ...(valued.dealerBuy === undefined ? {} : { dealerBuy: true }),
    },
    { context: board.context, depth: 2 }
  )
}

/** The day the holding as it stands opened. A session count would need the quoting market's
 *  calendar, which no renderer may reach; the date answers the same question. */
function heldSinceFact(locale: Locale, openedOn: TradingDay | undefined): string {
  return openedOn === undefined
    ? ''
    : t(locale, 'trading.render.portfolio.heldSince', { day: formatDay(locale, openedOn) })
}

/** Per instrument, the oldest buy of any venue's current cycle: a sliver a full exit left behind
 *  does not carry its old opening day into the next holding. The valued positions merge venues and
 *  keep every lot, so the cycle is read off the book's own positions. */
function openedDaysOf(book: ValuedBook, display: BookDisplay): ReadonlyMap<string, TradingDay> {
  const opened = new Map<string, TradingDay>()

  for (const position of toCurrentCycles(book.book.positions, display.minimumSizes ?? new Map())) {
    const key = buildInstrumentKey(position.instrument)
    const day = position.buys[0]?.acquiredAt
    const earliest = opened.get(key)

    if (day !== undefined && (earliest === undefined || day < earliest)) {
      opened.set(key, day)
    }
  }

  return opened
}

/** Named only when there is one: the operator cannot sell an unsettled parcel today, and that is
 *  the fact a bare quantity hides. Judged on the rendered parcel, which is the only number this
 *  line shows: one too small to print says nothing is unsettled. */
function renderUnsettledLine(locale: Locale, valued: ValuedPosition): readonly string[] {
  const { position } = valued
  const unsettled = position.quantity - position.settledQuantity
  const quantity = formatQuantity(locale, unsettled)

  if (unsettled <= 0 || quantity === formatQuantity(locale, 0)) {
    return []
  }

  return [`${INDENT[2]}${t(locale, 'trading.render.portfolio.unsettled', { quantity })}`]
}

function returnFraction(locale: Locale, pnlBase: number, costBasisBase: number): string {
  if (costBasisBase <= 0) {
    return ABSENT_CELL
  }

  return formatSignedFixedFraction(locale, pnlBase / costBasisBase)
}

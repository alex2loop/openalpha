import type { LedgerMutateDeps } from '@/trading/features/ledger/mutate'
import type {
  FillSource,
  LedgerEntry,
  LedgerTxn,
  LedgerTxnDraft,
  LedgerTxnDraftInput,
} from '@/trading/features/ledger/types'
import type { Book, LedgerEntryId } from '@/trading/kernel/operator/book'
import type { TypedPrice } from '@/trading/kernel/surface/surface'
import { foldBook } from '@/trading/features/ledger/book'
import { fxRateUseOf } from '@/trading/features/ledger/fx-rate'
import { assertHoldable, assertNameListed } from '@/trading/features/ledger/holdable'
import { dayOf, validatorFor } from '@/trading/features/ledger/mutate'
import { orderLedger, orderLedgerBefore } from '@/trading/features/ledger/ordering'
import { resolveDraft } from '@/trading/features/ledger/resolve'
import { assertTradePrice } from '@/trading/features/ledger/trade-price'
import { finalizeTransaction } from '@/trading/features/ledger/write'
import { buildLedgerEntryId } from '@/trading/kernel/operator/book'

export interface PreviewLedgerOptions {
  readonly draft: LedgerTxnDraftInput
  readonly typedPrice?: TypedPrice
  /** Holds a name no stored list has for a yes, as the write would. */
  readonly requiresListed?: true
  /** The row an edit replaces: it is left out of the book the draft is checked against. */
  readonly replacing?: LedgerEntryId
  readonly now: number
  readonly signal: AbortSignal
}

/** The row as it would be stored, written nowhere. */
export interface RecordPreview {
  /** The resolved draft and where its figures came from, so a confirm writes exactly this row
   *  without asking the venue again. */
  readonly draft: LedgerTxnDraft
  readonly fillSource: FillSource
  readonly transaction: LedgerTxn
  /** What the write would move the book's cash by: the fold's answer, not the row's rate times
   *  its amount, which differs once currency cash spends at average cost. */
  readonly cashChangeBase: number
  /** Whether the rate changes what the book records for this row. */
  readonly fxRateApplies: boolean
}

export async function previewRecord(
  deps: LedgerMutateDeps,
  options: PreviewLedgerOptions
): Promise<RecordPreview> {
  const { draft, fillSource } = await resolveDraft(deps, options.draft, {
    signal: options.signal,
    ...(options.replacing === undefined ? {} : { replacing: options.replacing }),
  })
  const transaction = await finalizeTransaction(deps, { draft, signal: options.signal })

  const previous =
    options.replacing === undefined
      ? null
      : await deps.ledger.findById(options.replacing, options.signal)

  await assertPreviewable(
    deps,
    { transaction, previous: previous?.transaction, fillSource },
    options
  )

  const entries = (await deps.ledger.listAll(options.signal)).filter(
    (entry) => entry.id !== options.replacing
  )
  const candidate: LedgerEntry = {
    id: options.replacing ?? buildLedgerEntryId(options.now),
    recordedAt: options.now,
    transaction,
  }
  const folded: { book?: Book } = {}

  // The write's own validator: a row the book would refuse is refused here, before it is held.
  validatorFor(deps, folded, options.now)([...entries, candidate])

  const ordered = orderLedger(entries)
  const before = foldBook(ordered, dayOf(deps, options.now), deps.baseCurrency)
  const after = folded.book ?? before
  const row = { id: options.replacing, transaction }
  const onItsDay = foldBook(orderLedgerBefore(entries, row), transaction.at, deps.baseCurrency)

  return {
    draft,
    fillSource,
    transaction,
    cashChangeBase: after.cashBase - before.cashBase,
    fxRateApplies: fxRateUseOf(onItsDay, row) === 'asked',
  }
}

interface PreviewedRow {
  readonly transaction: LedgerTxn
  readonly previous: LedgerTxn | undefined
  readonly fillSource: FillSource
}

/** Asked before the row is held, as the write would ask: a confirm must not meet a second question. */
async function assertPreviewable(
  deps: LedgerMutateDeps,
  row: PreviewedRow,
  request: PreviewLedgerOptions
): Promise<void> {
  const { transaction, previous, fillSource } = row

  await assertHoldable(deps, { transaction, signal: request.signal })
  await assertNameListed(deps, { transaction, previous, fillSource, request })
  await assertTradePrice(deps, {
    transaction,
    typedPrice: request.typedPrice,
    fillSource,
    signal: request.signal,
  })
}

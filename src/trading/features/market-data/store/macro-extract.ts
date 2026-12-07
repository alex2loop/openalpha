import type { Transaction } from '@/core/types/storage'
import type { TradingDay } from '@/trading/kernel/instrument'
import type { StoreDeps } from '@/trading/kernel/store/store-row'
import { assertNotAborted } from '@/core/errors'
import { toBindChunks } from '@/trading/kernel/store/store-row'

const MACRO_DOCUMENT_KINDS = Object.freeze(['official', 'press'] as const)
const URL_COLUMN_COUNT = 1
/** A read with a figure the check refused is tried again, up to this many reads in all: a model
 *  that paraphrased its quote once often quotes it on the next read, and a report series that
 *  misses its quarter stays stale until the next quarter's report. */
const MAX_DOCUMENT_READS = 3
/** A month or url still owed a read is not yet read. A constant, so it is written into the SQL
 *  rather than bound, and a chunk of urls keeps its whole bind budget. */
const READ_FOR_GOOD_SQL = `(complete = 1 OR reads >= ${MAX_DOCUMENT_READS})`

export type MacroDocumentKind = (typeof MACRO_DOCUMENT_KINDS)[number]

const OFFICIAL_KIND: MacroDocumentKind = 'official'
const PRESS_KIND: MacroDocumentKind = 'press'

interface ExtractedPoint {
  readonly seriesId: string
  readonly day: TradingDay
  readonly value: number
  readonly quote: string
}

interface ReadDocument {
  readonly url: string
  readonly kind: MacroDocumentKind
  readonly month?: string
  readonly publishedAt?: number
  readonly model: string
  readonly points: readonly ExtractedPoint[]
  /** Whether the reply was readable and every figure in it passed the check. */
  readonly complete: boolean
}

interface RecordDocumentOptions {
  readonly document: ReadDocument
  readonly now: number
  readonly signal: AbortSignal
}

interface PointWrite {
  readonly document: ReadDocument
  readonly point: ExtractedPoint
  readonly now: number
}

export interface MacroExtractStore {
  /** Months whose office report has been read for good: whole, or as often as it may be. */
  listReadMonths(signal: AbortSignal): Promise<ReadonlySet<string>>
  listReadUrls(urls: readonly string[], signal: AbortSignal): Promise<ReadonlySet<string>>
  /** The document and every figure it yielded in one transaction, so a stored number always has its
   *  sentence and a document read for good is never billed again. A press figure never replaces one
   *  from the office. Returns how many figures were written; zero when the document was already
   *  read for good. */
  record(options: RecordDocumentOptions): Promise<number>
}

async function writePoint(tx: Transaction, deps: StoreDeps, write: PointWrite): Promise<boolean> {
  const p = deps.dialect.param
  const { document, point, now } = write
  // A press figure replaces only an older press figure: never the office's, and never a newer item
  // read later because the feed was drained newest first.
  const guard =
    document.kind === PRESS_KIND
      ? `WHERE series_provenance.kind = ${p(9)} AND series_provenance.published_at <= excluded.published_at`
      : ''
  const provenance = await tx.execute(
    'INSERT INTO series_provenance ' +
      '(series_id, day, kind, source_url, quote, model, extracted_at, published_at) ' +
      `VALUES (${deps.dialect.paramList(8)}) ON CONFLICT (series_id, day) DO UPDATE SET ` +
      'kind = excluded.kind, source_url = excluded.source_url, quote = excluded.quote, ' +
      'model = excluded.model, extracted_at = excluded.extracted_at, ' +
      `published_at = excluded.published_at ${guard}`,
    [
      point.seriesId,
      point.day,
      document.kind,
      document.url,
      point.quote,
      document.model,
      now,
      document.publishedAt ?? null,
      ...(document.kind === PRESS_KIND ? [PRESS_KIND] : []),
    ]
  )

  if (provenance.changes === 0) {
    return false
  }

  await tx.execute(
    `INSERT INTO series_points (series_id, day, value, fetched_at) VALUES (${deps.dialect.paramList(4)}) ` +
      'ON CONFLICT (series_id, day) DO UPDATE SET value = excluded.value, fetched_at = excluded.fetched_at',
    [point.seriesId, point.day, point.value, now]
  )

  return true
}

async function record(deps: StoreDeps, options: RecordDocumentOptions): Promise<number> {
  assertNotAborted(options.signal)

  const { document, now } = options

  return deps.db.transaction(async (tx) => {
    const claimed = await tx.execute(
      'INSERT INTO macro_documents (url, kind, month, model, accepted, extracted_at, complete) ' +
        `VALUES (${deps.dialect.paramList(7)}) ON CONFLICT (url) DO UPDATE SET ` +
        'model = excluded.model, accepted = excluded.accepted, ' +
        'extracted_at = excluded.extracted_at, complete = excluded.complete, ' +
        'reads = macro_documents.reads + 1 ' +
        `WHERE macro_documents.complete = 0 AND macro_documents.reads < ${MAX_DOCUMENT_READS}`,
      [
        document.url,
        document.kind,
        document.month ?? null,
        document.model,
        document.points.length,
        now,
        document.complete ? 1 : 0,
      ]
    )

    if (claimed.changes === 0) {
      return 0
    }

    let written = 0

    for (const point of document.points) {
      written += (await writePoint(tx, deps, { document, point, now })) ? 1 : 0
    }

    return written
  })
}

async function listReadMonths(deps: StoreDeps, signal: AbortSignal): Promise<ReadonlySet<string>> {
  assertNotAborted(signal)

  const rows = await deps.db.query<{ readonly month: string }>(
    'SELECT month FROM macro_documents ' +
      `WHERE kind = ${deps.dialect.param(1)} AND month IS NOT NULL AND ${READ_FOR_GOOD_SQL}`,
    [OFFICIAL_KIND]
  )

  return new Set(rows.map((row) => row.month))
}

async function listReadUrls(
  deps: StoreDeps,
  urls: readonly string[],
  signal: AbortSignal
): Promise<ReadonlySet<string>> {
  assertNotAborted(signal)

  const read = new Set<string>()

  for (const chunk of toBindChunks(urls, URL_COLUMN_COUNT)) {
    const rows = await deps.db.query<{ readonly url: string }>(
      'SELECT url FROM macro_documents ' +
        `WHERE url IN (${deps.dialect.paramList(chunk.length)}) AND ${READ_FOR_GOOD_SQL}`,
      [...chunk]
    )

    for (const row of rows) {
      read.add(row.url)
    }
  }

  return read
}

export function createMacroExtractStore(deps: StoreDeps): MacroExtractStore {
  return {
    listReadMonths: (signal) => listReadMonths(deps, signal),
    listReadUrls: (urls, signal) => listReadUrls(deps, urls, signal),
    record: (options) => record(deps, options),
  }
}

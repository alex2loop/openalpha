import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import type { Storage } from '@/core/types/storage'
import type { Migration } from '@/persistence/types'
import { StorageError } from '@/core/errors'
import { silentLogger } from '@/core/logging/silent-logger'
import { openSqlite } from '@/persistence/engines/sqlite'
import { sqliteDialect } from '@/persistence/engines/sqlite-dialect'
import { MIGRATIONS } from '@/persistence/migrations/registry.generated'
import {
  migrate,
  resolveMigrationRollback,
  rollbackMigration,
} from '@/persistence/migrations/runner'

const APPLIED_AT_MS = 1
const CORE_TABLE = 'sessions'
const INBOX_TABLE = 'channel_inbox'
const PAIRINGS_TABLE = 'pairings'
const QUARTERS_TABLE = 'quarterly_accounts'
const DATABASE_FILE = 'rollback-check.sqlite'
const EXTENSION_MIGRATION_ID = '9999_12_31_235959_rollback_failure_probe'
const EXTENSION_TABLE = 'rollback_failure_probe'
const ORDER_INTENTS_TABLE = 'order_intents'
const BRIEF_REGION_MIGRATION_ID = '2026_11_25_174700_add_brief_snapshots_region'
const MACRO_RETRIES_MIGRATION_ID = '2026_12_07_232356_add_macro_document_retries'
const MACRO_DOCUMENTS_TABLE = 'macro_documents'
const BRIEF_SNAPSHOTS_TABLE = 'brief_snapshots'
const LEDGER_DELETIONS_MIGRATION_ID = '2026_11_23_190924_add_ledger_deletions'
const LEDGER_DELETIONS_TABLE = 'ledger_deletions'
const MEMORY_NFC_MIGRATION_ID = '2026_11_22_203500_normalize_memory_values'
const SHOWN_BREACHES_MIGRATION_ID = '2026_11_12_180037_add_order_intent_shown_breaches'
const SCREENED_NAMES_MIGRATION_ID = '2026_11_09_182105_add_screened_names'
const SCREENED_NAMES_TABLE = 'screened_names'
const PUBLIC_BRIEFS_MIGRATION_ID = '2026_11_06_185835_add_public_briefs'
const PUBLIC_BRIEFS_TABLE = 'public_briefs'
const OVERRIDES_MIGRATION_ID = '2026_11_03_165810_add_config_overrides'
const OVERRIDES_TABLE = 'config_overrides'
const ANALYSES_MIGRATION_ID = '2026_11_03_143222_add_suggestion_analyses'
const ANALYSES_TABLE = 'suggestion_analyses'
const ANALYSES_INDEX = 'idx_suggestion_analyses_instrument'
const LAST_MESSAGE_MIGRATION_ID = '2026_10_29_111645_add_sessions_last_message_at'
const SESSIONS_TABLE = 'sessions'
const LAST_MESSAGE_INDEX = 'idx_sessions_last_message'
const DROPPED_COLUMNS_MIGRATION_ID = '2026_10_28_234503_drop_unused_columns'
const DROPPED_COLUMNS: readonly (readonly [table: string, column: string])[] = [
  ['memory_kv', 'source'],
  ['memory_kv', 'run_id'],
  ['memory_kv', 'version'],
  ['memory_kv', 'last_accessed_at'],
  ['notices', 'weight'],
  ['notices', 'wake'],
  ['notices', 'run_id'],
  ['runs', 'chat_id'],
  ['trading_profiles', 'preferred_locale'],
]
const DROPPED_INDEXES = ['idx_memory_user_accessed', 'idx_memory_run'] as const
const DISPLAY_ONLY_MIGRATION_ID = '2026_10_28_223300_add_session_messages_display_only'
const SESSION_MESSAGES_TABLE = 'session_messages'
const RUNS_ENRICHMENT_MIGRATION_ID = '2026_10_27_080926_add_runs_tickers_questions'
const RUNS_ENRICHMENT_COLUMNS = ['tickers', 'questions_done', 'questions_total'] as const
const BROWSER_SESSIONS_MIGRATION_ID = '2026_10_26_132705_add_browser_sessions'
const BROWSER_SESSIONS_TABLE = 'browser_sessions'
const BROWSER_SESSIONS_INDEX = 'idx_browser_sessions_last_seen_at'
const DEBATE_MODELS_MIGRATION_ID = '2026_10_24_083308_add_suggestion_debate_models'
const SUGGESTIONS_TABLE = 'suggestions'
const TRIGGERS_MIGRATION_ID = '2026_10_24_052558_add_job_event_triggers'
const EVENT_PARKED_AT = 8_640_000_000_000_000
const TRIGGER_TABLES = ['job_event_triggers', 'job_event_fires'] as const
const NOTICES_MIGRATION_ID = '2026_10_24_012442_add_notices'
const NOTICES_TABLE = 'notices'
const NOTICES_INDEX = 'idx_notices_created_at'
const RUNS_MIGRATION_ID = '2026_10_24_010135_add_runs'
const RUNS_TABLE = 'runs'
const RUNS_INDEXES = [
  'idx_runs_ended_at',
  'idx_runs_parent_run',
  'idx_llm_attempts_run',
  'idx_llm_attempts_parent_run',
] as const
const ANSWER_MIGRATION_ID = '2026_10_11_101208_add_channel_inbox_answer'
const RETRY_AT_MIGRATION_ID = '2026_10_15_182559_add_channel_inbox_retry_at'
const CASH_FLOW_SOURCE_MIGRATION_ID =
  '2026_10_21_142543_add_quarterly_accounts_cash_flow_source'
const REVOKED_AT_MIGRATION_ID = '2026_10_19_164034_add_pairings_revoked_at'
const FTS_MIGRATION_ID = '2026_10_10_123605_memory_fts_update_columns'
const INITIAL_MIGRATION_ID = '2026_07_10_000001_initial_schema'
const ORPHAN_MIGRATION_ID = '9999_12_31_235958_removed_extension'
const TRADING_MIGRATION_ID = '2026_07_10_000002_trading_tables'
const TRADING_TABLE = 'ledger_entries'
const MIGRATIONS_DIR = 'src/persistence/migrations'
const CREATE_TABLE_RE = /CREATE TABLE IF NOT EXISTS ([a-z_]+)/g
const RUNTIME_SRC = 'src'
/** DDL a migration composes from a module beside it. Following the import is what keeps the
 *  coverage below exact after a migration is split on size. */
const ALIAS_IMPORT_RE = /^import\s[^']*from\s'@\/([\w./-]+)'/gm
const DROP_LIST_RE = /const TABLES_TO_DROP = \[([\s\S]*?)\] as const/
const QUOTED_RE = /'([a-z_]+)'/g

/** The live round trip below proves `down` undoes `up` on the schema as it stands today. This
 *  proves it will still be true tomorrow: a table added to `up` and forgotten in the drop list fails
 *  here at lint speed, without a database. */
async function assertDownCoversUp(file: string): Promise<void> {
  const source = await readFile(join(MIGRATIONS_DIR, file), 'utf8')
  const list = DROP_LIST_RE.exec(source)

  if (list?.[1] === undefined) {
    return
  }

  const ddl = [source, ...(await importedSources(source))].join('\n')
  const created = new Set([...ddl.matchAll(CREATE_TABLE_RE)].map((match) => match[1]))
  const dropped = new Set([...list[1].matchAll(QUOTED_RE)].map((match) => match[1]))
  const missing = [...created].filter((table) => !dropped.has(table)).sort()
  const stale = [...dropped].filter((table) => !created.has(table)).sort()

  assertState(missing.length === 0, `${file} creates but never drops: ${missing.join(', ')}`)
  assertState(stale.length === 0, `${file} drops tables it never creates: ${stale.join(', ')}`)
}

/** Every `@/`-aliased module the migration imports, read as text. A module that no longer exists is
 *  a type error long before this runs, so an unreadable one is a gate bug rather than a state to
 *  tolerate silently. */
async function importedSources(source: string): Promise<readonly string[]> {
  const specifiers = [...source.matchAll(ALIAS_IMPORT_RE)].flatMap((match) => match[1] ?? [])

  return await Promise.all(
    specifiers.map((specifier) => readFile(join(RUNTIME_SRC, `${specifier}.ts`), 'utf8'))
  )
}

function assertState(condition: boolean, message: string): void {
  if (!condition) {
    throw new StorageError(`migration rollback check failed: ${message}`)
  }
}

async function updateTriggerSql(db: Storage): Promise<string> {
  const rows = await db.query<{ readonly sql: string }>(
    'SELECT sql FROM sqlite_master WHERE type = ?1 AND name = ?2',
    ['trigger', 'memory_kv_after_update']
  )
  return rows[0]?.sql ?? ''
}

async function hasColumn(db: Storage, table: string, column: string): Promise<boolean> {
  const rows = await db.query<{ readonly name: string }>(
    'SELECT name FROM pragma_table_info(?1) WHERE name = ?2',
    [table, column]
  )
  return rows.length === 1
}

/** A quarter whose cash flow came from the backup source goes with the column, so the next refresh
 *  refetches it from the primary provider rather than keeping unmarked backup figures. */
async function assertCashFlowSourceRollback(db: Storage): Promise<void> {
  assertState(
    await hasColumn(db, QUARTERS_TABLE, 'cash_flow_source_id'),
    'cash_flow_source_id migration did not add the column'
  )
  await db.execute(
    'INSERT INTO quarterly_accounts ' +
      '(market, ticker, fiscal_year, fiscal_quarter, source_id, published_on, fetched_at, payload, ' +
      'cash_flow_source_id) VALUES ' +
      "('equity-vn', 'AAA', 2026, 3, 'vietcap-statements', '2026-10-20', ?1, '{}', 'cafef-statements'), " +
      "('equity-vn', 'BBB', 2026, 3, 'vietcap-statements', '2026-10-20', ?1, '{}', NULL)",
    [APPLIED_AT_MS]
  )

  const rolledBack = await rollbackMigration(db, sqliteDialect, {
    expectedId: CASH_FLOW_SOURCE_MIGRATION_ID,
    logger: silentLogger,
  })
  const kept = await db.query<{ readonly ticker: string }>(
    'SELECT ticker FROM quarterly_accounts ORDER BY ticker'
  )

  assertState(rolledBack.kind === 'rolled_back', 'cash_flow_source_id rollback did not complete')
  assertState(
    !(await hasColumn(db, QUARTERS_TABLE, 'cash_flow_source_id')),
    'cash_flow_source_id rollback kept the column'
  )
  assertState(
    kept.length === 1 && kept[0]?.ticker === 'BBB',
    'cash_flow_source_id rollback kept a backup-sourced quarter'
  )
}

/** A revoked pairing must not come back as an approved one when the column goes. */
async function assertRevokedAtRollback(db: Storage): Promise<void> {
  assertState(
    await hasColumn(db, PAIRINGS_TABLE, 'revoked_at'),
    'revoked_at migration did not add the column'
  )
  await db.execute(
    'INSERT INTO pairings (code, channel, chat_id, status, created_at, approved_at, revoked_at) ' +
      "VALUES ('RVKD01', 'telegram', '42', 'approved', ?1, ?1, ?1)",
    [APPLIED_AT_MS]
  )

  const rolledBack = await rollbackMigration(db, sqliteDialect, {
    expectedId: REVOKED_AT_MIGRATION_ID,
    logger: silentLogger,
  })
  const kept = await db.query('SELECT code FROM pairings WHERE code = ?1', ['RVKD01'])

  assertState(rolledBack.kind === 'rolled_back', 'revoked_at rollback did not complete')
  assertState(
    !(await hasColumn(db, PAIRINGS_TABLE, 'revoked_at')),
    'revoked_at rollback kept the column'
  )
  assertState(kept.length === 0, 'revoked_at rollback kept a revoked pairing')
}

async function hasTable(db: Storage, table: string): Promise<boolean> {
  const rows = await db.query<{ readonly name: string }>(
    'SELECT name FROM sqlite_master WHERE type = ?1 AND name = ?2',
    ['table', table]
  )
  return rows.length === 1
}

async function indexNames(db: Storage): Promise<ReadonlySet<string>> {
  const rows = await db.query<{ readonly name: string }>(
    'SELECT name FROM sqlite_master WHERE type = ?1',
    ['index']
  )

  return new Set(rows.map((row) => row.name))
}

/** Two regions' snapshots for one day and locale go, since the original unique index refuses the
 *  pair, and the column goes with them. */
async function assertBriefRegionRollback(db: Storage): Promise<void> {
  assertState(
    await hasColumn(db, BRIEF_SNAPSHOTS_TABLE, 'region'),
    'brief region migration did not add the column'
  )
  await db.execute(
    'INSERT INTO brief_snapshots (id, region, day, authored_locale, created_at, payload) VALUES ' +
      "('a', 'vn', '2026-11-25', 'en', ?1, '{}'), ('b', 'us', '2026-11-25', 'en', ?1, '{}')",
    [APPLIED_AT_MS]
  )

  await rollBackBriefRegion(db)
  const identity = await db.query<{ readonly name: string }>(
    "SELECT name FROM pragma_index_info('idx_brief_identity')"
  )
  const rows = await db.query<{ readonly id: string }>('SELECT id FROM brief_snapshots')

  assertState(identity.length === 2, 'brief region rollback did not restore the unique index')
  assertState(rows.length === 0, 'brief region rollback kept snapshots')
}

/** The two read columns go; a document still owed a read is then read for good, as before. */
async function assertMacroRetriesRollback(db: Storage): Promise<void> {
  assertState(
    await hasColumn(db, MACRO_DOCUMENTS_TABLE, 'reads'),
    'macro retries migration did not add the column'
  )

  await rollBackMacroRetries(db)
}

async function rollBackMacroRetries(db: Storage): Promise<void> {
  const rolledBack = await rollbackMigration(db, sqliteDialect, {
    expectedId: MACRO_RETRIES_MIGRATION_ID,
    logger: silentLogger,
  })

  assertState(rolledBack.kind === 'rolled_back', 'macro retries rollback did not complete')
  assertState(
    !(await hasColumn(db, MACRO_DOCUMENTS_TABLE, 'reads')) &&
      !(await hasColumn(db, MACRO_DOCUMENTS_TABLE, 'complete')),
    'macro retries rollback kept a column'
  )
}

async function rollBackBriefRegion(db: Storage): Promise<void> {
  const rolledBack = await rollbackMigration(db, sqliteDialect, {
    expectedId: BRIEF_REGION_MIGRATION_ID,
    logger: silentLogger,
  })

  assertState(rolledBack.kind === 'rolled_back', 'brief region rollback did not complete')
  assertState(
    !(await hasColumn(db, BRIEF_SNAPSHOTS_TABLE, 'region')),
    'brief region rollback kept the column'
  )
}

/** The recorded deletions go with their one table; a deleted row then goes unseen by the book
 *  change check, as it did before the table existed. */
async function assertLedgerDeletionsRollback(db: Storage): Promise<void> {
  assertState(
    await hasTable(db, LEDGER_DELETIONS_TABLE),
    'ledger deletions migration did not add the table'
  )

  await rollBackLedgerDeletions(db)
}

async function rollBackLedgerDeletions(db: Storage): Promise<void> {
  const rolledBack = await rollbackMigration(db, sqliteDialect, {
    expectedId: LEDGER_DELETIONS_MIGRATION_ID,
    logger: silentLogger,
  })

  assertState(rolledBack.kind === 'rolled_back', 'ledger deletions rollback did not complete')
  assertState(
    !(await hasTable(db, LEDGER_DELETIONS_TABLE)),
    'ledger deletions rollback kept the table'
  )
}

/** A decomposed memory value comes back composed on up; down has nothing to undo, so the value
 *  stays composed. */
async function assertMemoryNfcRollback(db: Storage): Promise<void> {
  const decomposed = 'Vie\u0302\u0323t Nam'
  const firstBack = await rollbackMigration(db, sqliteDialect, {
    expectedId: MEMORY_NFC_MIGRATION_ID,
    logger: silentLogger,
  })

  assertState(firstBack.kind === 'rolled_back', 'memory NFC rollback did not complete')
  await db.execute(
    'INSERT INTO memory_kv (agent_id, key, value, importance, created_at, updated_at) ' +
      "VALUES ('chat', 'nfc-probe', ?1, 0, 0, 0)",
    [decomposed]
  )
  await migrate(db, sqliteDialect, { logger: silentLogger })

  const rows = await db.query<{ readonly value: string }>(
    "SELECT value FROM memory_kv WHERE key = 'nfc-probe'"
  )

  assertState(rows[0]?.value === decomposed.normalize('NFC'), 'memory NFC up left a decomposed value')

  // The migrate above applied every rolled-back migration again, the newer ones included.
  await rollBackMacroRetries(db)
  await rollBackBriefRegion(db)
  await rollBackLedgerDeletions(db)

  const secondBack = await rollbackMigration(db, sqliteDialect, {
    expectedId: MEMORY_NFC_MIGRATION_ID,
    logger: silentLogger,
  })

  assertState(secondBack.kind === 'rolled_back', 'memory NFC second rollback did not complete')
  await db.execute("DELETE FROM memory_kv WHERE key = 'nfc-probe'")
}

/** The breaches a staged order named go with their column; the previous release prepares an order
 *  again at confirm and never read them. */
async function assertShownBreachesRollback(db: Storage): Promise<void> {
  assertState(
    await hasColumn(db, ORDER_INTENTS_TABLE, 'shown_breaches'),
    'shown_breaches migration did not add the column'
  )

  const rolledBack = await rollbackMigration(db, sqliteDialect, {
    expectedId: SHOWN_BREACHES_MIGRATION_ID,
    logger: silentLogger,
  })

  assertState(rolledBack.kind === 'rolled_back', 'shown_breaches rollback did not complete')
  assertState(
    !(await hasColumn(db, ORDER_INTENTS_TABLE, 'shown_breaches')),
    'shown_breaches rollback kept the column'
  )
}

/** The stored names go with their one table; the next accounts pass reads the board and stores
 *  them again. */
async function assertScreenedNamesRollback(db: Storage): Promise<void> {
  assertState(
    await hasTable(db, SCREENED_NAMES_TABLE),
    'screened names migration did not add the table'
  )

  const rolledBack = await rollbackMigration(db, sqliteDialect, {
    expectedId: SCREENED_NAMES_MIGRATION_ID,
    logger: silentLogger,
  })

  assertState(rolledBack.kind === 'rolled_back', 'screened names rollback did not complete')
  assertState(
    !(await hasTable(db, SCREENED_NAMES_TABLE)),
    'screened names rollback kept the table'
  )
}

/** The public briefs go with their one table; the next run rebuilds the day from market data. */
async function assertPublicBriefsRollback(db: Storage): Promise<void> {
  assertState(
    await hasTable(db, PUBLIC_BRIEFS_TABLE),
    'public briefs migration did not add the table'
  )

  const rolledBack = await rollbackMigration(db, sqliteDialect, {
    expectedId: PUBLIC_BRIEFS_MIGRATION_ID,
    logger: silentLogger,
  })

  assertState(rolledBack.kind === 'rolled_back', 'public briefs rollback did not complete')
  assertState(!(await hasTable(db, PUBLIC_BRIEFS_TABLE)), 'public briefs rollback kept the table')
}

/** The overrides go with their one table; a host that reads a config file never wrote any. */
async function assertOverridesRollback(db: Storage): Promise<void> {
  assertState(await hasTable(db, OVERRIDES_TABLE), 'overrides migration did not add the table')

  const rolledBack = await rollbackMigration(db, sqliteDialect, {
    expectedId: OVERRIDES_MIGRATION_ID,
    logger: silentLogger,
  })

  assertState(rolledBack.kind === 'rolled_back', 'overrides rollback did not complete')
  assertState(!(await hasTable(db, OVERRIDES_TABLE)), 'overrides rollback kept the table')
}

/** The analyses go with their table and its one index; no suggestion row reads them. */
async function assertAnalysesRollback(db: Storage): Promise<void> {
  assertState(await hasTable(db, ANALYSES_TABLE), 'analyses migration did not add the table')
  assertState((await indexNames(db)).has(ANALYSES_INDEX), 'analyses migration did not add the index')

  const rolledBack = await rollbackMigration(db, sqliteDialect, {
    expectedId: ANALYSES_MIGRATION_ID,
    logger: silentLogger,
  })

  assertState(rolledBack.kind === 'rolled_back', 'analyses rollback did not complete')
  assertState(!(await hasTable(db, ANALYSES_TABLE)), 'analyses rollback kept the table')
  assertState(!(await indexNames(db)).has(ANALYSES_INDEX), 'analyses rollback kept the index')
}

/** The column and its index are all the migration adds; rolling back leaves the sessions table
 *  without them. */
async function assertLastMessageRollback(db: Storage): Promise<void> {
  assertState(
    await hasColumn(db, SESSIONS_TABLE, 'last_message_at'),
    'last_message_at migration did not add the column'
  )

  const rolledBack = await rollbackMigration(db, sqliteDialect, {
    expectedId: LAST_MESSAGE_MIGRATION_ID,
    logger: silentLogger,
  })

  assertState(rolledBack.kind === 'rolled_back', 'last_message_at rollback did not complete')
  assertState(
    !(await hasColumn(db, SESSIONS_TABLE, 'last_message_at')),
    'last_message_at rollback kept the column'
  )
  assertState(
    !(await indexNames(db)).has(LAST_MESSAGE_INDEX),
    'last_message_at rollback kept the index'
  )
}

/** Every column and index the migration drops is gone after it and back after rolling it back. */
async function assertDroppedColumnsRollback(db: Storage): Promise<void> {
  for (const [table, column] of DROPPED_COLUMNS) {
    assertState(
      !(await hasColumn(db, table, column)),
      `unused-column migration kept ${table}.${column}`
    )
  }

  const kept = await indexNames(db)

  assertState(
    DROPPED_INDEXES.every((name) => !kept.has(name)),
    'unused-column migration kept an index'
  )

  const rolledBack = await rollbackMigration(db, sqliteDialect, {
    expectedId: DROPPED_COLUMNS_MIGRATION_ID,
    logger: silentLogger,
  })
  const indexes = await indexNames(db)

  assertState(rolledBack.kind === 'rolled_back', 'unused-column rollback did not complete')

  for (const [table, column] of DROPPED_COLUMNS) {
    assertState(await hasColumn(db, table, column), `unused-column rollback lost ${table}.${column}`)
  }

  assertState(
    DROPPED_INDEXES.every((name) => indexes.has(name)),
    'unused-column rollback did not restore an index'
  )
}

/** The flag is the only thing the migration adds; rolling back leaves the transcript's table without
 *  it. */
async function assertDisplayOnlyRollback(db: Storage): Promise<void> {
  assertState(
    await hasColumn(db, SESSION_MESSAGES_TABLE, 'display_only'),
    'display_only migration did not add the column'
  )
  await db.execute(
    'INSERT INTO sessions (id, agent_id, user_id, channel, status, started_at, last_activity_at) ' +
      "VALUES ('display-session', 'main', 'operator', 'api', 'done', ?1, ?1)",
    [APPLIED_AT_MS]
  )
  await db.execute(
    'INSERT INTO session_messages (session_id, idx, role, content, display_only, created_at) VALUES ' +
      "('display-session', 0, 'user', 'kept', 0, ?1), " +
      "('display-session', 1, 'assistant', 'shown only', 1, ?1)",
    [APPLIED_AT_MS]
  )

  const rolledBack = await rollbackMigration(db, sqliteDialect, {
    expectedId: DISPLAY_ONLY_MIGRATION_ID,
    logger: silentLogger,
  })

  assertState(rolledBack.kind === 'rolled_back', 'display_only rollback did not complete')
  assertState(
    await hasTable(db, SESSION_MESSAGES_TABLE),
    'display_only rollback dropped the table'
  )
  assertState(
    !(await hasColumn(db, SESSION_MESSAGES_TABLE, 'display_only')),
    'display_only rollback kept the column'
  )

  const left = await db.query<{ content: string }>(
    "SELECT content FROM session_messages WHERE session_id = 'display-session'"
  )

  assertState(
    left.length === 1 && left[0]?.content === 'kept',
    'display_only rollback left a display row for the model to read'
  )
}

/** The columns are the only thing the migration adds, so rolling back must leave the run log's table
 *  and leave them gone. */
async function assertRunsEnrichmentRollback(db: Storage): Promise<void> {
  for (const column of RUNS_ENRICHMENT_COLUMNS) {
    assertState(
      await hasColumn(db, RUNS_TABLE, column),
      `runs enrichment migration did not add ${column}`
    )
  }

  const rolledBack = await rollbackMigration(db, sqliteDialect, {
    expectedId: RUNS_ENRICHMENT_MIGRATION_ID,
    logger: silentLogger,
  })

  assertState(rolledBack.kind === 'rolled_back', 'runs enrichment rollback did not complete')
  assertState(await hasTable(db, RUNS_TABLE), 'runs enrichment rollback dropped the table')

  for (const column of RUNS_ENRICHMENT_COLUMNS) {
    assertState(
      !(await hasColumn(db, RUNS_TABLE, column)),
      `runs enrichment rollback kept ${column}`
    )
  }
}

/** Browser sign-ins go with their table and its one index. */
async function assertBrowserSessionsRollback(db: Storage): Promise<void> {
  assertState(
    await hasTable(db, BROWSER_SESSIONS_TABLE),
    'browser_sessions migration did not add the table'
  )
  assertState(
    (await indexNames(db)).has(BROWSER_SESSIONS_INDEX),
    'browser_sessions migration did not add the index'
  )

  const rolledBack = await rollbackMigration(db, sqliteDialect, {
    expectedId: BROWSER_SESSIONS_MIGRATION_ID,
    logger: silentLogger,
  })

  assertState(rolledBack.kind === 'rolled_back', 'browser_sessions rollback did not complete')
  assertState(
    !(await hasTable(db, BROWSER_SESSIONS_TABLE)),
    'browser_sessions rollback kept the table'
  )
  assertState(
    !(await indexNames(db)).has(BROWSER_SESSIONS_INDEX),
    'browser_sessions rollback kept the index'
  )
}

/** The column is the only thing the migration adds, so rolling back must leave it gone. */
async function assertDebateModelsRollback(db: Storage): Promise<void> {
  assertState(
    await hasColumn(db, SUGGESTIONS_TABLE, 'debate_models'),
    'debate_models migration did not add the column'
  )

  const rolledBack = await rollbackMigration(db, sqliteDialect, {
    expectedId: DEBATE_MODELS_MIGRATION_ID,
    logger: silentLogger,
  })

  assertState(rolledBack.kind === 'rolled_back', 'debate_models rollback did not complete')
  assertState(
    !(await hasColumn(db, SUGGESTIONS_TABLE, 'debate_models')),
    'debate_models rollback kept the column'
  )
}

/** A parked event job is only a job together with its trigger, so the jobs that have one go with
 *  the tables and a plain schedule survives. */
async function assertTriggersRollback(db: Storage): Promise<void> {
  assertState(
    (await Promise.all(TRIGGER_TABLES.map((table) => hasTable(db, table)))).every(Boolean),
    'trigger migration did not add both tables'
  )

  const insertJob =
    'INSERT INTO jobs (id, agent_id, prompt, schedule_kind, run_at, next_run_at, created_at) ' +
    "VALUES (?1, 'chat', 'p', 'once', ?2, ?2, ?3)"

  await db.execute(insertJob, ['event-job', EVENT_PARKED_AT, APPLIED_AT_MS])
  await db.execute(insertJob, ['plain-job', APPLIED_AT_MS, APPLIED_AT_MS])
  await db.execute(
    'INSERT INTO job_event_triggers (job_id, event, cooldown_ms, created_at) ' +
      "VALUES ('event-job', 'target', 300000, ?1)",
    [APPLIED_AT_MS]
  )
  await db.execute(
    "INSERT INTO job_event_fires (job_id, fire_key, last_fired_at) VALUES ('event-job', '*', ?1)",
    [APPLIED_AT_MS]
  )

  const rolledBack = await rollbackMigration(db, sqliteDialect, {
    expectedId: TRIGGERS_MIGRATION_ID,
    logger: silentLogger,
  })
  const kept = await db.query<{ readonly id: string }>('SELECT id FROM jobs ORDER BY id')

  assertState(rolledBack.kind === 'rolled_back', 'trigger rollback did not complete')
  assertState(
    (await Promise.all(TRIGGER_TABLES.map((table) => hasTable(db, table)))).every((has) => !has),
    'trigger rollback kept a table'
  )
  assertState(
    kept.length === 1 && kept[0]?.id === 'plain-job',
    'trigger rollback kept a parked event job or dropped a plain one'
  )
}

/** The notice log goes with its table and its one index. */
async function assertNoticesRollback(db: Storage): Promise<void> {
  assertState(await hasTable(db, NOTICES_TABLE), 'notices migration did not add the table')
  assertState((await indexNames(db)).has(NOTICES_INDEX), 'notices migration did not add the index')

  const rolledBack = await rollbackMigration(db, sqliteDialect, {
    expectedId: NOTICES_MIGRATION_ID,
    logger: silentLogger,
  })

  assertState(rolledBack.kind === 'rolled_back', 'notices rollback did not complete')
  assertState(!(await hasTable(db, NOTICES_TABLE)), 'notices rollback kept the table')
  assertState(!(await indexNames(db)).has(NOTICES_INDEX), 'notices rollback kept the index')
}

/** The run log goes with its table, and the two attempt indexes it added go with it. */
async function assertRunsRollback(db: Storage): Promise<void> {
  const before = await indexNames(db)

  assertState(await hasTable(db, RUNS_TABLE), 'runs migration did not add the table')
  assertState(
    RUNS_INDEXES.every((name) => before.has(name)),
    'runs migration did not add every index'
  )

  const rolledBack = await rollbackMigration(db, sqliteDialect, {
    expectedId: RUNS_MIGRATION_ID,
    logger: silentLogger,
  })
  const after = await indexNames(db)

  assertState(rolledBack.kind === 'rolled_back', 'runs rollback did not complete')
  assertState(!(await hasTable(db, RUNS_TABLE)), 'runs rollback kept the table')
  assertState(
    RUNS_INDEXES.every((name) => !after.has(name)),
    'runs rollback kept an index'
  )
}

const failingExtension: Migration = {
  id: EXTENSION_MIGRATION_ID,
  reversibility: 'reversible',
  up: async (tx) => {
    await tx.execute(`CREATE TABLE ${EXTENSION_TABLE} (id TEXT PRIMARY KEY)`)
  },
  down: async (tx) => {
    await tx.execute(`DROP TABLE ${EXTENSION_TABLE}`)
    throw new StorageError('intentional rollback probe')
  },
}

async function main(): Promise<void> {
  await assertDownCoversUp(`${TRADING_MIGRATION_ID}.ts`)
  await assertDownCoversUp(`${RUNS_MIGRATION_ID}.ts`)
  await assertDownCoversUp(`${NOTICES_MIGRATION_ID}.ts`)
  await assertDownCoversUp(`${TRIGGERS_MIGRATION_ID}.ts`)
  await assertDownCoversUp(`${BROWSER_SESSIONS_MIGRATION_ID}.ts`)
  await assertDownCoversUp(`${ANALYSES_MIGRATION_ID}.ts`)
  await assertDownCoversUp(`${OVERRIDES_MIGRATION_ID}.ts`)
  await assertDownCoversUp(`${PUBLIC_BRIEFS_MIGRATION_ID}.ts`)
  await assertDownCoversUp(`${SCREENED_NAMES_MIGRATION_ID}.ts`)
  await assertDownCoversUp(`${LEDGER_DELETIONS_MIGRATION_ID}.ts`)

  const dir = await mkdtemp(join(tmpdir(), 'migration-rollback-'))
  let db: Storage | undefined

  try {
    db = openSqlite(join(dir, DATABASE_FILE), silentLogger)

    const applied = await migrate(db, sqliteDialect, { logger: silentLogger })
    assertState(applied === MIGRATIONS.length, 'fresh up did not apply every built-in migration')

    await assertMacroRetriesRollback(db)
    await assertBriefRegionRollback(db)
    await assertLedgerDeletionsRollback(db)
    await assertMemoryNfcRollback(db)
    await assertShownBreachesRollback(db)
    await assertScreenedNamesRollback(db)
    await assertPublicBriefsRollback(db)
    await assertOverridesRollback(db)
    await assertAnalysesRollback(db)
    await assertLastMessageRollback(db)
    await assertDroppedColumnsRollback(db)
    await assertDisplayOnlyRollback(db)
    await assertRunsEnrichmentRollback(db)
    await assertBrowserSessionsRollback(db)
    await assertDebateModelsRollback(db)
    await assertTriggersRollback(db)
    await assertNoticesRollback(db)
    await assertRunsRollback(db)
    await assertCashFlowSourceRollback(db)
    await assertRevokedAtRollback(db)

    assertState(
      await hasColumn(db, INBOX_TABLE, 'retry_at'),
      'retry_at migration did not add the column'
    )
    const retryAtRolledBack = await rollbackMigration(db, sqliteDialect, {
      expectedId: RETRY_AT_MIGRATION_ID,
      logger: silentLogger,
    })
    assertState(retryAtRolledBack.kind === 'rolled_back', 'retry_at rollback did not complete')
    assertState(
      !(await hasColumn(db, INBOX_TABLE, 'retry_at')),
      'retry_at rollback retained the column'
    )

    assertState(
      await hasColumn(db, INBOX_TABLE, 'answer'),
      'answer migration did not add the inbox column'
    )
    const answerRolledBack = await rollbackMigration(db, sqliteDialect, {
      expectedId: ANSWER_MIGRATION_ID,
      logger: silentLogger,
    })
    assertState(answerRolledBack.kind === 'rolled_back', 'answer rollback did not complete')
    assertState(
      !(await hasColumn(db, INBOX_TABLE, 'answer')),
      'answer rollback retained the inbox column'
    )

    assertState(
      (await updateTriggerSql(db)).includes('UPDATE OF'),
      'fts migration did not narrow the update trigger'
    )
    const ftsRolledBack = await rollbackMigration(db, sqliteDialect, {
      expectedId: FTS_MIGRATION_ID,
      logger: silentLogger,
    })
    assertState(ftsRolledBack.kind === 'rolled_back', 'fts rollback did not complete')
    assertState(
      !(await updateTriggerSql(db)).includes('UPDATE OF'),
      'fts rollback did not restore the original update trigger'
    )

    const ready = await resolveMigrationRollback(db, sqliteDialect)
    assertState(
      ready.kind === 'ready' && ready.id === TRADING_MIGRATION_ID,
      'trading migration was not the latest rollback candidate'
    )

    const rolledBack = await rollbackMigration(db, sqliteDialect, {
      expectedId: TRADING_MIGRATION_ID,
      logger: silentLogger,
    })
    assertState(rolledBack.kind === 'rolled_back', 'trading rollback did not complete')
    assertState(await hasTable(db, CORE_TABLE), 'rollback removed a core table')
    assertState(!(await hasTable(db, TRADING_TABLE)), 'rollback retained a trading table')

    const floor = await resolveMigrationRollback(db, sqliteDialect)
    assertState(
      floor.kind === 'irreversible' && floor.id === INITIAL_MIGRATION_ID,
      'initial migration did not block rollback'
    )

    // Everything but the initial migration, which refuses to roll back, comes back up.
    const reapplied = await migrate(db, sqliteDialect, { logger: silentLogger })

    assertState(reapplied === MIGRATIONS.length - 1, 're-up failed')
    assertState(await hasTable(db, TRADING_TABLE), 're-up did not restore trading schema')

    await db.execute('INSERT INTO _migrations (id, applied_at) VALUES (?1, ?2)', [
      ORPHAN_MIGRATION_ID,
      APPLIED_AT_MS,
    ])
    const orphan = await resolveMigrationRollback(db, sqliteDialect)
    assertState(orphan.kind === 'orphan', 'orphaned history did not block rollback')
    await db.execute('DELETE FROM _migrations WHERE id = ?1', [ORPHAN_MIGRATION_ID])

    await db.execute('DELETE FROM _migrations WHERE id = ?1', [INITIAL_MIGRATION_ID])
    const gap = await resolveMigrationRollback(db, sqliteDialect)
    assertState(gap.kind === 'gap' && gap.id === INITIAL_MIGRATION_ID, 'gap was not detected')
    await db.execute('INSERT INTO _migrations (id, applied_at) VALUES (?1, ?2)', [
      INITIAL_MIGRATION_ID,
      APPLIED_AT_MS,
    ])

    const expected = await resolveMigrationRollback(db, sqliteDialect)
    assertState(expected.kind === 'ready', 'race probe had no candidate')
    await db.execute('DELETE FROM _migrations WHERE id = ?1', [TRADING_MIGRATION_ID])
    const changed = await rollbackMigration(db, sqliteDialect, {
      expectedId: TRADING_MIGRATION_ID,
      logger: silentLogger,
    })
    assertState(changed.kind === 'history_changed', 'changed history was not refused')
    await migrate(db, sqliteDialect, { logger: silentLogger })

    await migrate(db, sqliteDialect, {
      logger: silentLogger,
      migrations: [failingExtension],
    })
    let rollbackFailed = false

    try {
      await rollbackMigration(db, sqliteDialect, {
        expectedId: EXTENSION_MIGRATION_ID,
        logger: silentLogger,
        migrations: [failingExtension],
      })
    } catch (err: unknown) {
      assertState(err instanceof StorageError, 'failing down escaped as an unexpected error type')
      rollbackFailed = true
    }

    assertState(rollbackFailed, 'failing down unexpectedly completed')
    assertState(await hasTable(db, EXTENSION_TABLE), 'failed down did not restore its table')
    const afterFailure = await resolveMigrationRollback(db, sqliteDialect, [failingExtension])
    assertState(
      afterFailure.kind === 'ready' && afterFailure.id === EXTENSION_MIGRATION_ID,
      'failed down removed its ledger row'
    )

    process.stdout.write('check-migration-rollback: PASS\n')
  } finally {
    if (db !== undefined) {
      await db.close()
    }
    await rm(dir, { recursive: true, force: true }).catch(() => undefined)
  }
}

await main()

// AUTO-GENERATED registry.generated.ts by scripts/gen-migrations.ts — do not edit.
// Every valid migration file is registered here in filename order; an exported down marks it reversible.

import type { Migration } from '@/persistence/types'
import * as migrationInitialSchema from '@/persistence/migrations/2026_07_10_000001_initial_schema'
import * as migrationTradingTables from '@/persistence/migrations/2026_07_10_000002_trading_tables'
import * as migrationMemoryFtsUpdateColumns from '@/persistence/migrations/2026_10_10_123605_memory_fts_update_columns'
import * as migrationAddChannelInboxAnswer from '@/persistence/migrations/2026_10_11_101208_add_channel_inbox_answer'
import * as migrationAddChannelInboxRetryAt from '@/persistence/migrations/2026_10_15_182559_add_channel_inbox_retry_at'
import * as migrationAddPairingsRevokedAt from '@/persistence/migrations/2026_10_19_164034_add_pairings_revoked_at'
import * as migrationAddQuarterlyAccountsCashFlowSource from '@/persistence/migrations/2026_10_21_142543_add_quarterly_accounts_cash_flow_source'
import * as migrationAddRuns from '@/persistence/migrations/2026_10_24_010135_add_runs'
import * as migrationAddNotices from '@/persistence/migrations/2026_10_24_012442_add_notices'
import * as migrationAddJobEventTriggers from '@/persistence/migrations/2026_10_24_052558_add_job_event_triggers'
import * as migrationAddSuggestionDebateModels from '@/persistence/migrations/2026_10_24_083308_add_suggestion_debate_models'
import * as migrationAddBrowserSessions from '@/persistence/migrations/2026_10_26_132705_add_browser_sessions'
import * as migrationAddRunsTickersQuestions from '@/persistence/migrations/2026_10_27_080926_add_runs_tickers_questions'
import * as migrationAddSessionMessagesDisplayOnly from '@/persistence/migrations/2026_10_28_223300_add_session_messages_display_only'
import * as migrationDropUnusedColumns from '@/persistence/migrations/2026_10_28_234503_drop_unused_columns'
import * as migrationAddSessionsLastMessageAt from '@/persistence/migrations/2026_10_29_111645_add_sessions_last_message_at'
import * as migrationAddSuggestionAnalyses from '@/persistence/migrations/2026_11_03_143222_add_suggestion_analyses'
import * as migrationAddConfigOverrides from '@/persistence/migrations/2026_11_03_165810_add_config_overrides'
import * as migrationAddPublicBriefs from '@/persistence/migrations/2026_11_06_185835_add_public_briefs'
import * as migrationAddScreenedNames from '@/persistence/migrations/2026_11_09_182105_add_screened_names'
import * as migrationAddOrderIntentShownBreaches from '@/persistence/migrations/2026_11_12_180037_add_order_intent_shown_breaches'
import * as migrationNormalizeMemoryValues from '@/persistence/migrations/2026_11_22_203500_normalize_memory_values'
import * as migrationAddLedgerDeletions from '@/persistence/migrations/2026_11_23_190924_add_ledger_deletions'
import * as migrationAddBriefSnapshotsRegion from '@/persistence/migrations/2026_11_25_174700_add_brief_snapshots_region'
import * as migrationAddMacroDocumentRetries from '@/persistence/migrations/2026_12_07_232356_add_macro_document_retries'

export const MIGRATIONS = [
  { id: '2026_07_10_000001_initial_schema', reversibility: 'irreversible', up: migrationInitialSchema.up },
  { id: '2026_07_10_000002_trading_tables', reversibility: 'reversible', up: migrationTradingTables.up, down: migrationTradingTables.down },
  { id: '2026_10_10_123605_memory_fts_update_columns', reversibility: 'reversible', up: migrationMemoryFtsUpdateColumns.up, down: migrationMemoryFtsUpdateColumns.down },
  { id: '2026_10_11_101208_add_channel_inbox_answer', reversibility: 'reversible', up: migrationAddChannelInboxAnswer.up, down: migrationAddChannelInboxAnswer.down },
  { id: '2026_10_15_182559_add_channel_inbox_retry_at', reversibility: 'reversible', up: migrationAddChannelInboxRetryAt.up, down: migrationAddChannelInboxRetryAt.down },
  { id: '2026_10_19_164034_add_pairings_revoked_at', reversibility: 'reversible', up: migrationAddPairingsRevokedAt.up, down: migrationAddPairingsRevokedAt.down },
  { id: '2026_10_21_142543_add_quarterly_accounts_cash_flow_source', reversibility: 'reversible', up: migrationAddQuarterlyAccountsCashFlowSource.up, down: migrationAddQuarterlyAccountsCashFlowSource.down },
  { id: '2026_10_24_010135_add_runs', reversibility: 'reversible', up: migrationAddRuns.up, down: migrationAddRuns.down },
  { id: '2026_10_24_012442_add_notices', reversibility: 'reversible', up: migrationAddNotices.up, down: migrationAddNotices.down },
  { id: '2026_10_24_052558_add_job_event_triggers', reversibility: 'reversible', up: migrationAddJobEventTriggers.up, down: migrationAddJobEventTriggers.down },
  { id: '2026_10_24_083308_add_suggestion_debate_models', reversibility: 'reversible', up: migrationAddSuggestionDebateModels.up, down: migrationAddSuggestionDebateModels.down },
  { id: '2026_10_26_132705_add_browser_sessions', reversibility: 'reversible', up: migrationAddBrowserSessions.up, down: migrationAddBrowserSessions.down },
  { id: '2026_10_27_080926_add_runs_tickers_questions', reversibility: 'reversible', up: migrationAddRunsTickersQuestions.up, down: migrationAddRunsTickersQuestions.down },
  { id: '2026_10_28_223300_add_session_messages_display_only', reversibility: 'reversible', up: migrationAddSessionMessagesDisplayOnly.up, down: migrationAddSessionMessagesDisplayOnly.down },
  { id: '2026_10_28_234503_drop_unused_columns', reversibility: 'reversible', up: migrationDropUnusedColumns.up, down: migrationDropUnusedColumns.down },
  { id: '2026_10_29_111645_add_sessions_last_message_at', reversibility: 'reversible', up: migrationAddSessionsLastMessageAt.up, down: migrationAddSessionsLastMessageAt.down },
  { id: '2026_11_03_143222_add_suggestion_analyses', reversibility: 'reversible', up: migrationAddSuggestionAnalyses.up, down: migrationAddSuggestionAnalyses.down },
  { id: '2026_11_03_165810_add_config_overrides', reversibility: 'reversible', up: migrationAddConfigOverrides.up, down: migrationAddConfigOverrides.down },
  { id: '2026_11_06_185835_add_public_briefs', reversibility: 'reversible', up: migrationAddPublicBriefs.up, down: migrationAddPublicBriefs.down },
  { id: '2026_11_09_182105_add_screened_names', reversibility: 'reversible', up: migrationAddScreenedNames.up, down: migrationAddScreenedNames.down },
  { id: '2026_11_12_180037_add_order_intent_shown_breaches', reversibility: 'reversible', up: migrationAddOrderIntentShownBreaches.up, down: migrationAddOrderIntentShownBreaches.down },
  { id: '2026_11_22_203500_normalize_memory_values', reversibility: 'reversible', up: migrationNormalizeMemoryValues.up, down: migrationNormalizeMemoryValues.down },
  { id: '2026_11_23_190924_add_ledger_deletions', reversibility: 'reversible', up: migrationAddLedgerDeletions.up, down: migrationAddLedgerDeletions.down },
  { id: '2026_11_25_174700_add_brief_snapshots_region', reversibility: 'reversible', up: migrationAddBriefSnapshotsRegion.up, down: migrationAddBriefSnapshotsRegion.down },
  { id: '2026_12_07_232356_add_macro_document_retries', reversibility: 'reversible', up: migrationAddMacroDocumentRetries.up, down: migrationAddMacroDocumentRetries.down },
] as const satisfies readonly Migration[]

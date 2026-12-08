import type { App } from '@/core/container'
import type { OperationsPolicy } from '@/trading/kernel/config'
import type { SourceRegistry } from '@/trading/markets/types'
import { createMacroExtractTick } from '@/trading/features/market-data/macro-extract/tick'
import { EXTRACTION_MODEL_TIER } from '@/trading/kernel/config'

export function buildMacroExtractTick(
  app: App,
  sources: SourceRegistry,
  isEquityVnInUse: (signal: AbortSignal) => Promise<boolean>
): (policy: OperationsPolicy['macroExtract']) => (signal: AbortSignal) => Promise<void> {
  const chains = app.resolve('llmChains')
  const stores = app.resolve('tradingStores')

  return (policy) =>
    createMacroExtractTick({
      sources,
      store: stores.macroExtract,
      news: stores.newsArchive,
      chain: chains.findTier(EXTRACTION_MODEL_TIER) ?? chains.primary,
      recordAttempt: app.resolve('attemptRecorder'),
      batchSize: policy.batchSize,
      maximumAttempts: policy.maximumAttempts,
      logger: app.resolve('logger'),
      isEquityVnInUse,
    })
}

import type { MigrationDown, MigrationUp } from '@/persistence/types'

// A document stored before this migration counts as complete: re-reading it would bill it again.
export const up: MigrationUp = async (tx) => {
  await tx.execute('ALTER TABLE macro_documents ADD COLUMN complete INTEGER NOT NULL DEFAULT 1')
  await tx.execute('ALTER TABLE macro_documents ADD COLUMN attempts INTEGER NOT NULL DEFAULT 1')
}

export const down: MigrationDown = async (tx) => {
  await tx.execute('ALTER TABLE macro_documents DROP COLUMN attempts')
  await tx.execute('ALTER TABLE macro_documents DROP COLUMN complete')
}

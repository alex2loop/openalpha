import type { Logger } from '@/core/logging/logger'
import type { SkillVisibility } from '@/engine/skills/availability'
import type { SkillDoc } from '@/engine/skills/skill-text'
import type { SkillMeta } from '@/engine/skills/types'
import { abortError } from '@/core/errors'
import { isSkillVisible } from '@/engine/skills/availability'
import { assertNotReservedName, parseEmbedded } from '@/engine/skills/embedded-catalog'
import {
  loadSkillIndexFingerprint,
  loadSkillIndexFromDirs,
  readSkillDoc,
} from '@/engine/skills/load'

export interface SkillCatalog {
  list(visibility: SkillVisibility, signal: AbortSignal): Promise<readonly SkillMeta[]>
  find(
    name: string,
    visibility: SkillVisibility,
    signal: AbortSignal
  ): Promise<SkillDoc | undefined>
  /** Throws when an embedded skill owns `name`; the same refusal a reserved name on disk gets. */
  assertNotReserved(name: string): void
}

interface CachedIndex {
  readonly fingerprint: string
  readonly skills: readonly SkillMeta[]
}

export function createSkillCatalog(options: {
  readonly embedded: readonly string[]
  readonly directories: readonly string[]
  readonly logger: Logger
}): SkillCatalog {
  const reserved = parseEmbedded(options.embedded)
  const dropReserved = createReservedFilter(reserved.metas, options.logger)
  let cached: CachedIndex | undefined

  return {
    async list(visibility, signal): Promise<readonly SkillMeta[]> {
      const skills = await index(signal)

      return skills.filter((skill) => isSkillVisible(skill, visibility))
    },

    async find(name, visibility, signal): Promise<SkillDoc | undefined> {
      const skills = await index(signal)
      const meta = skills.find((skill) => skill.name === name)

      if (meta === undefined || !isSkillVisible(meta, visibility)) {
        return undefined
      }

      return reserved.docs.get(name) ?? (await readSkillDoc(options.directories, name, signal))
    },

    assertNotReserved(name): void {
      assertNotReservedName(name, reserved.metas)
    },
  }

  async function index(signal: AbortSignal): Promise<readonly SkillMeta[]> {
    assertActive(signal)
    return refresh(signal)
  }

  async function refresh(signal: AbortSignal): Promise<readonly SkillMeta[]> {
    const fingerprint = await loadSkillIndexFingerprint(options.directories, signal)

    if (cached?.fingerprint === fingerprint) {
      return cached.skills
    }

    const loaded = await loadSkillIndexFromDirs(options.directories, signal)

    const skills = [...reserved.metas.values(), ...dropReserved(loaded)].sort((a, b) =>
      a.name.localeCompare(b.name)
    )

    cached = { fingerprint, skills }

    return skills
  }
}

/** An embedded skill is never overridden: a disk skill sharing its name is dropped, so one plugin
 *  cannot take every skill down with it. The index is rebuilt whenever any skill file changes, so
 *  each collision is logged the first time only. */
function createReservedFilter(
  reserved: ReadonlyMap<string, SkillMeta>,
  logger: Logger
): (loaded: readonly SkillMeta[]) => readonly SkillMeta[] {
  const warned = new Set<string>()

  return (loaded) => {
    for (const skill of loaded) {
      if (reserved.has(skill.name) && !warned.has(skill.name)) {
        warned.add(skill.name)
        logger.warn('skills.reserved_name_skipped', { name: skill.name })
      }
    }

    return loaded.filter((skill) => !reserved.has(skill.name))
  }
}

function assertActive(signal: AbortSignal): void {
  if (signal.aborted) {
    throw abortError(signal)
  }
}

/** Canonical identities for current preset definitions. */

const RETIRED_PRESET_ALIASES: Readonly<Record<string, string>> = {
  'zcode-inspired': 'standard',
}

/**
 * Resolve a persisted preset identity to its current declaration.
 * @param id Recorded preset identity.
 * @returns The current identity, or the original id when no compatibility mapping exists.
 */
export function canonicalPresetId(id: string): string {
  return RETIRED_PRESET_ALIASES[id] ?? id
}

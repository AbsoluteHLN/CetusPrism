/** The retired ZCode-inspired preset is absent from the shipped roster. */
import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { loadCordisYaml } from '../../../../scripts/cordis-yaml.ts'

interface PresetRow {
  id: string
  config: { id: string; plugins: { id: string; name: string; config?: { prefix?: string } }[] }
}

it('does not offer the retired native ZCode-inspired preset', () => {
  const parsed = loadCordisYaml(readFileSync(new URL('../presets/standard.patch.yml', import.meta.url), 'utf8')) as { insert: PresetRow[] }[]
  const rows = parsed.flatMap(patch => patch.insert)
  expect(rows.some(row => row.config.id === 'standard')).toBe(true)
  expect(rows.some(row => row.config.id === 'zcode-inspired')).toBe(false)
  expect(rows.some(row => row.id === 'preset-zcode-inspired')).toBe(false)
})

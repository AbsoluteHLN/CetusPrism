import { describe, expect, it } from 'vitest'
import {
  builtinAgentBackendCatalog,
  BuiltinAgentBackendRegistry,
  BuiltinAgentBackendSelectionError,
  parseBuiltinAgentBackend,
  resolveBuiltinAgentBackend,
} from '../src/backend.ts'

describe('execution backend catalog', () => {
  it('exposes DSH, Pi, ZCode, and Codex as separate backends', () => {
    expect(builtinAgentBackendCatalog().map(backend => backend.id)).toEqual(['dsh', 'pi', 'zcode', 'codex'])
    expect(builtinAgentBackendCatalog()[0]).toMatchObject({ id: 'dsh', availability: 'ready' })
    expect(builtinAgentBackendCatalog()[1]).toMatchObject({ id: 'pi', availability: 'ready', version: '1.3.0' })
    expect(builtinAgentBackendCatalog()[2]).toMatchObject({ id: 'zcode', availability: 'ready', source: 'embedded-zcode-core' })
    expect(builtinAgentBackendCatalog()[3]).toMatchObject({ id: 'codex', availability: 'unconfigured' })
  })

  it('only marks an external backend ready after an explicit compatible probe', () => {
    const catalog = builtinAgentBackendCatalog({
      codex: { version: '3.16.2', source: 'external-runtime', installed: true, compatible: true },
    })
    expect(resolveBuiltinAgentBackend('codex', catalog).version).toBe('3.16.2')
    expect(resolveBuiltinAgentBackend('pi', catalog).version).toBe('1.3.0')
  })

  it('keeps old configuration compatible and rejects unknown ids', () => {
    expect(parseBuiltinAgentBackend(undefined)).toBe('dsh')
    expect(parseBuiltinAgentBackend('pi')).toBe('pi')
    expect(parseBuiltinAgentBackend('codex')).toBe('codex')
    expect(() => parseBuiltinAgentBackend('opencode')).toThrow(BuiltinAgentBackendSelectionError)
  })

  it('reports an incompatible runtime instead of dropping the backend', () => {
    const catalog = builtinAgentBackendCatalog({
      codex: { version: '1.3.0', source: 'external-runtime', installed: true, compatible: false, reason: 'protocol version 2 is not supported' },
    })
    const codex = catalog.find(backend => backend.id === 'codex')
    expect(codex).toMatchObject({ availability: 'incompatible', reason: 'protocol version 2 is not supported' })
    expect(() => resolveBuiltinAgentBackend('codex', catalog)).toThrow(BuiltinAgentBackendSelectionError)
  })
})

describe('execution backend registry', () => {
  it('keeps an unregistered external backend visible and unconfigured', () => {
    const registry = new BuiltinAgentBackendRegistry()
    expect(registry.catalog().map(backend => backend.id)).toEqual(['dsh', 'pi', 'zcode', 'codex'])
    expect(registry.catalog().find(backend => backend.id === 'zcode')).toMatchObject({ availability: 'ready' })
    expect(registry.catalog().find(backend => backend.id === 'codex')).toMatchObject({ availability: 'unconfigured' })
    expect(() => registry.resolve('codex')).toThrow(BuiltinAgentBackendSelectionError)
  })

  it('marks a registered runtime ready and removes it again on dispose', () => {
    const registry = new BuiltinAgentBackendRegistry()
    const dispose = registry.register({
      id: 'codex',
      describe: () => ({ version: '3.16.2', source: 'external-runtime', installed: true, compatible: true }),
    })
    expect(registry.resolve('codex')).toMatchObject({ availability: 'ready', version: '3.16.2' })
    expect(registry.wireCatalog().backends).toHaveLength(4)

    dispose()
    expect(registry.catalog().find(backend => backend.id === 'codex')).toMatchObject({ availability: 'unconfigured' })
    expect(() => registry.resolve('codex')).toThrow(BuiltinAgentBackendSelectionError)
  })

  it('keeps a later registration when an earlier disposer runs', () => {
    const registry = new BuiltinAgentBackendRegistry()
    const first = registry.register({
      id: 'pi',
      describe: () => ({ version: '1.0.0', source: 'external-runtime', installed: true, compatible: true }),
    })
    const second = registry.register({
      id: 'pi',
      describe: () => ({ version: '1.3.0', source: 'external-runtime', installed: true, compatible: true }),
    })
    first()
    expect(registry.resolve('pi')).toMatchObject({ version: '1.3.0' })
    second()
    expect(registry.catalog().find(backend => backend.id === 'pi')).toMatchObject({ availability: 'ready', version: '1.3.0' })
  })

  it('reports a failing probe as an unusable backend rather than hiding it', () => {
    const registry = new BuiltinAgentBackendRegistry()
    registry.register({
      id: 'codex',
      describe: () => { throw new Error('runtime handshake failed') },
    })
    const codex = registry.catalog().find(backend => backend.id === 'codex')
    expect(codex).toMatchObject({ availability: 'incompatible', reason: 'runtime handshake failed' })
    expect(() => registry.resolve('codex')).toThrow(BuiltinAgentBackendSelectionError)
  })

  it('keeps a runtime that is not installed unconfigured, not incompatible', () => {
    // The two are different facts: nothing is installed (the deployment offers
    // no choice), or a runtime is installed that this build cannot drive.
    const catalog = builtinAgentBackendCatalog({
      codex: { version: 'unknown', source: 'external-runtime', installed: false, compatible: false, reason: 'Codex runtime is not installed (codex not found)' },
    })
    const codex = catalog.find(backend => backend.id === 'codex')
    expect(codex).toMatchObject({ availability: 'unconfigured', reason: 'Codex runtime is not installed (codex not found)' })
    expect(() => resolveBuiltinAgentBackend('codex', catalog)).toThrow(BuiltinAgentBackendSelectionError)
  })
})

describe('the backend selection', () => {
  it('starts on the native backend and publishes the pick', () => {
    const registry = new BuiltinAgentBackendRegistry()
    registry.register({
      id: 'pi',
      describe: () => ({ version: '0.87.0', source: 'external-runtime', installed: true, compatible: true }),
    })
    expect(registry.current()).toBe('dsh')
    expect(registry.wireCatalog().current).toBe('dsh')

    expect(registry.select('pi')).toMatchObject({ id: 'pi', availability: 'ready' })
    expect(registry.current()).toBe('pi')
    expect(registry.wireCatalog().current).toBe('pi')
  })

  it('refuses a backend that cannot start and keeps the previous pick', () => {
    const registry = new BuiltinAgentBackendRegistry()
    expect(() => registry.select('codex')).toThrow(BuiltinAgentBackendSelectionError)
    expect(registry.current()).toBe('dsh')
  })
})

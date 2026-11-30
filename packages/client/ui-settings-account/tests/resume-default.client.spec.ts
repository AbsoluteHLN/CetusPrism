// @vitest-environment jsdom
/** Stored account credentials on cold start initialize the default account model once. */
import { expect, it, vi, afterEach } from 'vitest'
import type { AccountView } from '@deepseek-ai/dsh-deepseek-account/types'
import { apply } from '../src/client/index.ts'

afterEach(() => vi.unstubAllGlobals())

it('initializes the account default when stored credentials appear without a login attempt', async () => {
  vi.stubGlobal('dshDesktop', {})
  const initializeDefaultModel = vi.fn(async () => ({ ok: true, value: undefined }))
  const abort = new AbortController()
  const done = Promise.withResolvers<undefined>()
  const links = { usageUrl: 'https://example.test/usage', topUpUrl: 'https://example.test/top_up' }
  const stored: AccountView = { status: 'credential-stored', links, attempt: null }
  const disposers: (() => void)[] = []
  const ctx = {
    effect: (install: () => (() => void) | undefined) => { const dispose = install(); if (dispose) disposers.push(dispose) },
    locale: { register: () => () => {}, bind: () => (key: string) => key },
    configForms: {
      get: () => ({ subscribe: () => () => {}, getSnapshot: () => ({ status: 'loading', value: undefined }) }),
      describe: () => ({ subscribe: () => () => {}, getSnapshot: () => ({ error: null }) }),
    },
    slots: {
      inject: (_name: string, install: () => (() => void) | undefined) => {
        const dispose = install()
        if (dispose) disposers.push(dispose)
      },
      register: () => () => {},
    },
    remote: {
      $on: () => () => {},
      session: { initializeDefaultModel },
      account: { getProfile: async () => ({ ok: true, value: null }), getBalance: async () => ({ ok: true, value: null }) },
      $stream: () => ({
        signal: abort.signal, dispose: () => { abort.abort() },
        async *[Symbol.asyncIterator]() {
          yield { value: stored, accept: () => { done.resolve(undefined) } }
        },
      }),
    },
  }
  try {
    apply(ctx as never)
    await done.promise
    expect(initializeDefaultModel).toHaveBeenCalledExactlyOnceWith()
  } finally {
    await Promise.resolve()
    for (const dispose of disposers.reverse()) dispose()
  }
})
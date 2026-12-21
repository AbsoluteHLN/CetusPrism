/** Execution backend Session projection. */

import { describe, expect, it } from 'vitest'
import { SESSION_FORMAT_VERSION, SessionId, SessionSeq } from '@deepseek-ai/dsh-session'
import type { SessionEvent, SessionHeader } from '@deepseek-ai/dsh-session'
import { agentBackendProjectionDefinition } from '../src/backend-session.ts'

function header(agentBackend?: SessionHeader['agentBackend']): SessionHeader {
  return {
    version: SESSION_FORMAT_VERSION,
    id: SessionId('s'),
    createdAt: 1,
    isSeeded: false,
    ...agentBackend === undefined ? {} : { agentBackend },
  }
}

function selected(agentBackend: 'pi', seq: SessionSeq): SessionEvent {
  return { type: 'agent-backend/selected', seq, time: seq, data: { agentBackend } }
}

describe('agent backend selection projection', () => {
  it('defaults to DSH and advances on selection events', () => {
    const definition = agentBackendProjectionDefinition
    let state = definition.init(header())
    expect(state).toBe('dsh')
    state = definition.apply(state, selected('pi', SessionSeq(0)))
    expect(definition.wire.view(state)).toBe('pi')
  })
})
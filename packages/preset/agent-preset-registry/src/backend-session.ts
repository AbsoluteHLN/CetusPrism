/**
 * Session-log record of which execution backend a session runs on.
 *
 * Reconstruction reads the `agentBackend` projection, not the header alone.
 * @module @deepseek-ai/dsh-agent-preset-registry/backend-session
 */

import type { ProjectionDefinition } from '@deepseek-ai/dsh-session-projection'
import { z } from 'zod'
import type { BuiltinAgentBackendId } from './backend.ts'

declare module '@deepseek-ai/dsh-session/types' {
  interface SessionEventMap {
    /**
     * The session execution backend was chosen before the first turn, while the
     * session was still blank.
     */
    'agent-backend/selected': { agentBackend: BuiltinAgentBackendId }
  }
}

const agentBackendSchema = z.union([
  z.literal('dsh'),
  z.literal('pi'),
  z.literal('zcode'),
])

/** Current Session backend; header defaults to DSH, advanced by selection events. */
export const agentBackendProjectionDefinition = {
  key: 'agentBackend',
  stateSchema: agentBackendSchema,
  init: header => header.agentBackend ?? 'dsh',
  apply: (state, event) => event.type === 'agent-backend/selected'
    ? event.data.agentBackend
    : state,
  wire: { viewSchema: agentBackendSchema, view: state => state },
  stateVersion: 1,
} satisfies ProjectionDefinition<'agentBackend', BuiltinAgentBackendId>
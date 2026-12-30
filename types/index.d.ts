/** The same shapes as Ttl and Sample in hooks/cache.ts; a contract may not import them. */
export type Ttl = '5m' | '1h'
export type Sample = { turnId: string; index: number; model: string; startedAt: number; read: number; write: number; fresh: number; output: number }

/** What the meter knows about this session. A changed setting reloads the module, and its own variables start over.
 * Written with the conversation, so a resume and a branch, which have a new session id, find it too. */
export type Memory = {
  samples: Sample[]
  observed?: Ttl
  warmCount: number
  warmedFor: number
  compacted?: { at: number; trigger: string; before?: number; after?: number }
}

declare module 'claude-code' {
  interface PluginState {
    'prompt-cache-control': {
      memory: Memory
      /** the /cache pane is on screen: kept for this process only */
      isPaneOpen: boolean
      /** warming switched off in this tab only */
      isTabOff: boolean
    }
  }
}

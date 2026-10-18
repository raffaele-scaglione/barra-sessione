export type Totals = {
  input: number
  output: number
  cacheRead: number
  cacheWrite: number
}

export type Limit = { kind: string; percentUsed: number; resetsAt?: string }

export type Snapshot = {
  tokens?: number
  window: number
  percent?: number
  limits: Limit[]
  usd?: number
}

declare module 'claude-code' {
  interface PluginState {
    'barra-sessione': {
      lastApiAt: number | null
      totals: Totals
      now: number
      snap: Snapshot | null
      hasReplay: boolean
    }
  }
}

export type Level = 'none' | 'ok' | 'low' | 'expired'

export const HOUR = 3_600_000
export const FIVE_MIN = 300_000

type Limit = { kind: string; percentUsed: number }

// Abbonamento sotto i limiti: cache da un'ora; chiave API o limite superato: cinque minuti.
export const cacheTtl = (limits: readonly Limit[]): number =>
  limits.length > 0 && limits.every(l => l.percentUsed < 100) ? HOUR : FIVE_MIN

export const cacheState = (
  now: number,
  lastApiAt: number | null,
  limits: readonly Limit[],
): { ttl: number; remaining: number; level: Level } => {
  const ttl = cacheTtl(limits)
  if (lastApiAt === null) return { ttl, remaining: 0, level: 'none' }
  const remaining = lastApiAt + ttl - now
  if (remaining <= 0) return { ttl, remaining: 0, level: 'expired' }
  return { ttl, remaining, level: remaining < ttl * 0.2 ? 'low' : 'ok' }
}

export const fmtTokens = (n: number): string =>
  n >= 1_000_000
    ? `${(n / 1_000_000).toFixed(2)}M`
    : n >= 1000
      ? `${(n / 1000).toFixed(n >= 100_000 ? 0 : 1)}k`
      : String(Math.round(n))

export const fmtShort = (ms: number): string => {
  const s = Math.max(0, Math.floor(ms / 1000))
  const d = Math.floor(s / 86400)
  const h = Math.floor((s % 86400) / 3600)
  const m = Math.floor((s % 3600) / 60)
  if (d > 0) return `${d}g ${h}h`
  if (h > 0) return `${h}h ${m}m`
  return `${m}m ${String(s % 60).padStart(2, '0')}s`
}

export const fmtUsd = (usd: number | undefined): string =>
  usd === undefined ? '—' : `$${usd < 10 ? usd.toFixed(3) : usd.toFixed(2)}`

export const limitLabel = (kind: string): string =>
  kind === 'five_hour' ? '5 ore' : kind === 'seven_day' ? 'Settimana' : kind

export const untilReset = (resetsAt: string | undefined, now: number): string => {
  if (!resetsAt) return ''
  const at = Date.parse(resetsAt)
  return Number.isNaN(at) ? '' : fmtShort(at - now)
}

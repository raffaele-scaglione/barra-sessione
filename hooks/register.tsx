import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Snapshot, Totals } from '../types'
import {
  cacheState,
  fmtShort,
  fmtTokens,
  fmtUsd,
  limitLabel,
  untilReset,
} from './format'

const PENDING = 'handoff'

// La finestra intera del modello, senza decimali inutili: 1M, 200k.
const fmtFinestra = (n: number): string =>
  n % 1_000_000 === 0 ? `${n / 1_000_000}M` : n % 1000 === 0 ? `${n / 1000}k` : fmtTokens(n)
const TICK_MS = 10_000

const NO_TOTALS: Totals = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 }

const lastApiAt = atom({ plugin: 'barra-sessione', key: 'lastApiAt' } as const, null)
const totals = atom({ plugin: 'barra-sessione', key: 'totals' } as const, NO_TOTALS)
const now = atom({ plugin: 'barra-sessione', key: 'now' } as const, 0)
const snap = atom({ plugin: 'barra-sessione', key: 'snap' } as const, null)
const hasReplay = atom({ plugin: 'barra-sessione', key: 'hasReplay' } as const, false)

const HANDOFF_ASK =
  'Scrivi in italiano un riassunto di passaggio (handoff) di questa sessione, ' +
  'pronto per essere incollato in una nuova chat: obiettivo, cosa è stato fatto ' +
  '(file toccati e decisioni prese), stato attuale, prossimi passi e punti aperti. ' +
  'Rispondi solo con il riassunto, senza preamboli e senza usare strumenti.'

const sum = (t: Totals) => t.input + t.output + t.cacheRead + t.cacheWrite

type Engine = EngineInterface

async function refresh($: Engine) {
  const usage = await $.session.usage()
  const next: Snapshot = {
    tokens: usage.context.tokens,
    window: usage.context.window,
    percent: usage.context.percent,
    limits: usage.rateLimits.map(l => ({
      kind: l.kind,
      percentUsed: l.percentUsed,
      resetsAt: l.resetsAt,
    })),
    usd: usage.cost?.usd,
  }
  const stamp = await $.clock.now()
  await update($, snap, () => next)
  await update($, now, () => stamp)
}

async function refreshReplay($: Engine) {
  const list = await $.command.list()
  const found = list.some(c => c.name === 'replay')
  await update($, hasReplay, () => found)
}

// Mette la bozza dell'handoff nella casella appena la casella esiste.
async function flushPending($: Engine) {
  const text = await $.store.get(PENDING)
  if (typeof text !== 'string' || text === '') return false
  const done = await $.prompt.fill({ text, mode: 'replace' })
  if (!done.isFilled) return false
  await $.store.delete(PENDING)
  return true
}

function registerToken($: Engine) {
  return $.command.register({
    name: 'token',
    description: 'Riepilogo di cache, contesto, limiti, token e costo della sessione',
  })
}

export const register: Register = on => {
  let timer: { cancel: () => void } | null = null

  on('session.start', async ($, e, next) => {
    await registerToken($)
    await refresh($)
    await refreshReplay($)
    await flushPending($)
    timer?.cancel()
    timer = $.clock.every(TICK_MS, () => {
      void refresh($)
      void refreshReplay($)
      void flushPending($)
    })

    return next(e)
  })

  on('session.end', async ($, e, next) => {
    timer?.cancel()
    timer = null
    if (e.reason === 'clear') {
      await update($, totals, () => NO_TOTALS)
      await update($, lastApiAt, () => null)
    }

    return next(e)
  })

  on('session.measure', async ($, e, next) => {
    await refresh($)

    return next(e)
  })

  on('turn.complete', async ($, e, next) => {
    const u = e.usage
    const stamp = await $.clock.now()
    if (u) {
      await update($, totals, t => ({
        input: t.input + u.input_tokens,
        output: t.output + u.output_tokens,
        cacheRead: t.cacheRead + u.cache_read_input_tokens,
        cacheWrite: t.cacheWrite + u.cache_creation_input_tokens,
      }))
      if (e.agentId === undefined) {
        await update($, lastApiAt, () => stamp)
      }
    }
    await refresh($)

    return next(e)
  })

  on('command.run', { command: 'token' }, async $ => {
    await refresh($)
    const s = await read($, snap)
    const t = await read($, totals)
    const at = await read($, lastApiAt)
    const clock = await read($, now)
    const cache = cacheState(clock, at, s?.limits ?? [])
    const lines: string[] = ['Riepilogo sessione', '']

    const ttlText = cache.ttl >= 3_600_000 ? '1 ora (abbonamento)' : '5 minuti (API o oltre il limite)'
    lines.push(
      cache.level === 'none'
        ? `Cache: nessuna risposta ancora. Durata stimata: ${ttlText}.`
        : cache.level === 'expired'
          ? `Cache: scaduta. Durata stimata: ${ttlText}; il prossimo messaggio la riscrive per intero.`
          : `Cache: ancora valida per ${fmtShort(cache.remaining)}. Durata stimata: ${ttlText}.`,
    )

    lines.push(
      s?.tokens === undefined
        ? `Contesto: nessuna misura ancora (finestra ${fmtTokens(s?.window ?? 0)}).`
        : `Contesto: ${fmtTokens(s.tokens)} token occupati su ${fmtTokens(s.window)} (${s.percent ?? 0}%).`,
    )

    if (!s || s.limits.length === 0) {
      lines.push('Limiti: nessun dato (chiave API o nessuna risposta ancora).')
    } else {
      for (const l of s.limits) {
        const when = untilReset(l.resetsAt, clock)
        lines.push(`Limite ${limitLabel(l.kind)}: ${l.percentUsed}% usato${when ? `, rinnovo tra ${when}` : ''}.`)
      }
    }

    lines.push(
      `Token della sessione: ${fmtTokens(sum(t))} totali ` +
        `(input ${fmtTokens(t.input)}, output ${fmtTokens(t.output)}, ` +
        `cache letta ${fmtTokens(t.cacheRead)}, cache scritta ${fmtTokens(t.cacheWrite)}).`,
    )
    lines.push(`Costo a prezzi API: ${fmtUsd(s?.usd)}.`)

    return { text: lines.join('\n') }
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.props.hasSurvey) return next(e)

    const { Box, Button, Text } = $.ui.resolve(e)
    const s = await read($, snap)
    const t = await read($, totals)
    const at = await read($, lastApiAt)
    const clock = await read($, now)
    const replay = await read($, hasReplay)
    const cache = cacheState(clock, at, s?.limits ?? [])

    const color =
      cache.level === 'ok' ? 'green' : cache.level === 'low' ? 'yellow' : cache.level === 'expired' ? 'red' : undefined
    const cacheText =
      cache.level === 'none'
        ? 'Cache —'
        : cache.level === 'expired'
          ? 'Cache scaduta'
          : `Cache ${fmtShort(cache.remaining)}`

    const ctxText =
      s?.tokens === undefined
        ? 'Contesto —'
        : `Contesto ${fmtTokens(s.tokens)} (${s.percent ?? 0}%${s.window ? ` di ${fmtFinestra(s.window)}` : ''})`

    const limits = (s?.limits ?? []).filter(l => l.kind === 'five_hour' || l.kind === 'seven_day')
    const limitsText =
      limits.length === 0
        ? 'Limiti —'
        : limits
            .map(l => {
              const when = untilReset(l.resetsAt, clock)
              const name = l.kind === 'five_hour' ? '5h' : 'Sett.'
              return `${name} ${Math.round(l.percentUsed)}%${when ? ` ↻${when}` : ''}`
            })
            .join(' · ')

    const sep = <Text dimColor>{'  │  '}</Text>

    const handoff = async () => {
      if (e.props.isWorking) {
        $.ui.toast('Handoff: aspetta la fine del turno in corso.')
        return
      }
      $.ui.toast('Handoff: scrivo il riassunto…', { timeoutMs: 8000 })
      const r = await $.model.fork({ prompt: HANDOFF_ASK })
      if (!r.isAnswered) {
        $.ui.toast('Handoff non riuscito: nessun riassunto (serve almeno un turno completato).')
        return
      }
      await $.store.set(PENDING, `Riprendo da una sessione precedente. Ecco il riassunto:\n\n${r.text}`)
      try {
        await $.command.run({ command: 'clear' })
      } catch {
        $.ui.toast('Handoff: non riesco a pulire la chat; il riassunto è pronto, digita /clear.')
      }
      await registerToken($)
      for (let i = 0; i < 8; i++) {
        if (await flushPending($)) {
          $.ui.toast('Handoff pronto: riassunto nella casella come bozza.')
          return
        }
        await $.clock.sleep(750)
      }
    }

    return (
      <Box>
        <Text color={color} dimColor={color === undefined}>
          {cacheText}
        </Text>
        {sep}
        <Text>{ctxText}</Text>
        {sep}
        <Text>{limitsText}</Text>
        {sep}
        <Text>
          {fmtTokens(sum(t))} tok · {fmtUsd(s?.usd)}
        </Text>
        <Text> </Text>
        <Button key="handoff" label="Handoff" onPress={handoff} />
        {replay && <Text> </Text>}
        {replay && (
          <Button
            key="replay"
            label="Replay"
            onPress={() => {
              void $.command.run({ command: 'replay' })
            }}
          />
        )}
      </Box>
    )
  })
}

import { test, expect } from 'claude-code/testing'

import { cacheState, fmtShort, fmtTokens, HOUR, FIVE_MIN } from './format'

test('cache: abbonamento sotto i limiti vale un\'ora', () => {
  const s = cacheState(1000, 0, [{ kind: 'five_hour', percentUsed: 20 }])
  expect(s.ttl).toBe(HOUR)
  expect(s.level).toBe('ok')
})

test('cache: senza limiti (chiave API) o oltre il limite vale cinque minuti', () => {
  expect(cacheState(0, 0, []).ttl).toBe(FIVE_MIN)
  expect(cacheState(0, 0, [{ kind: 'five_hour', percentUsed: 100 }]).ttl).toBe(FIVE_MIN)
})

test('cache: gialla quando manca poco, rossa quando scaduta', () => {
  expect(cacheState(FIVE_MIN - 30_000, 0, []).level).toBe('low')
  expect(cacheState(FIVE_MIN + 1, 0, []).level).toBe('expired')
  expect(cacheState(0, null, []).level).toBe('none')
})

test('formati', () => {
  expect(fmtTokens(1_250_000)).toBe('1.25M')
  expect(fmtTokens(12_300)).toBe('12.3k')
  expect(fmtShort(4 * 60_000 + 5_000)).toBe('4m 05s')
  expect(fmtShort(90_000_000)).toBe('1g 1h')
})

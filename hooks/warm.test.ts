import { expect, test } from 'claude-code/testing'
import { stepValue, warmDue, warmOutcome, WARM_STEPS } from './cache.ts'
import type { Sample, WarmPolicy } from './cache.ts'

const HOUR = 3_600_000
const T0 = 1_000_000_000
const last: Sample = { turnId: 't', index: 0, model: 'claude-opus', startedAt: T0, read: 80_000, write: 1000, fresh: 2, output: 5 }
const warm: WarmPolicy = { on: true, beforeMs: 300_000, max: 3, minTokens: 20_000 }
const at = (leftSec: number) => T0 + HOUR - leftSec * 1000

test('keep-warm: only in the last 5 minutes of a 1-hour cache', async () => {
  expect(warmDue(last, '1h', warm, 0, 0, at(301))).toBe(false)
  expect(warmDue(last, '1h', warm, 0, 0, at(300))).toBe(true)
  expect(warmDue(last, '1h', warm, 0, 0, at(5))).toBe(false)
  expect(warmDue(last, '1h', warm, 0, 0, at(-60))).toBe(false)
  expect(warmDue(last, '5m', warm, 0, 0, T0 + 1000)).toBe(false)
})

test('keep-warm: limit in a row, once per request, the switch, a small conversation', async () => {
  expect(warmDue(last, '1h', warm, 2, 0, at(200))).toBe(true)
  expect(warmDue(last, '1h', warm, 3, 0, at(200))).toBe(false)
  expect(warmDue(last, '1h', warm, 1, T0, at(200))).toBe(false)
  expect(warmDue(last, '1h', { ...warm, on: false }, 0, 0, at(200))).toBe(false)
  expect(warmDue({ ...last, read: 5000 }, '1h', warm, 0, 0, at(200))).toBe(false)
  expect(warmDue(undefined, '1h', warm, 0, 0, at(200))).toBe(false)
})

test('settings: - and + walk the list and stop at its ends', async () => {
  const s = WARM_STEPS.warmMax
  expect(stepValue(s, 16, 1)).toBe(20)
  expect(stepValue(s, 16, -1)).toBe(12)
  expect(stepValue(s, 17, 1)).toBe(20)
  expect(stepValue(s, 36, 1)).toBe(36)
  expect(stepValue(s, 1, -1)).toBe(1)
})

test('keep-warm: what follows a background request', async () => {
  const u = (read: number, wrote: number) => ({ cache_read_input_tokens: read, cache_creation_input_tokens: wrote })
  expect(warmOutcome({ isAnswered: true, usage: u(80_000, 100) }, 81_000)).toBe('warm')
  expect(warmOutcome({ isAnswered: false, reason: 'empty-reply', usage: u(80_000, 100) }, 81_000)).toBe('warm')
  expect(warmOutcome({ isAnswered: true, usage: u(5000, 76_000) }, 81_000)).toBe('cold')
  expect(warmOutcome({ isAnswered: false, reason: 'nothing-to-fork' }, 81_000)).toBe('wait')
  expect(warmOutcome({ isAnswered: false, reason: 'api-error', status: 529, usage: u(0, 0) }, 81_000)).toBe('retry')
  expect(warmOutcome({ isAnswered: false, reason: 'api-error', status: 400, usage: u(0, 0) }, 81_000)).toBe('stop')
})

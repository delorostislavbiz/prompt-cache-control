/**
 * cache.ts — the pure half of prompt-cache-control: no `$`, no engine.
 *
 * What it models, from Anthropic's prompt-caching documentation:
 *   - the cache lives 5 minutes by default, 1 hour when asked for; a read
 *     refreshes the entry at no extra cost, and the lifetime is measured from
 *     the START of the request that wrote or read it
 *   - a request's prompt is `input_tokens` (uncached remainder) +
 *     `cache_read_input_tokens` + `cache_creation_input_tokens`
 *   - writes cost 1.25x base input for 5m and 2x for 1h; reads about 0.1x
 *     (less on some models), so an expired cache on a large context is the
 *     expensive moment
 *   - a prefix change (model, effort/thinking settings, tool set, system
 *     prompt) makes the next request write instead of read
 *
 * Claude Code's own switches (read from the environment):
 *   ENABLE_PROMPT_CACHING_1H=1   ask for the 1-hour TTL
 *   FORCE_PROMPT_CACHING_5M=1    force the 5-minute TTL, beating the above
 *   DISABLE_PROMPT_CACHING=1     no caching; DISABLE_PROMPT_CACHING_{HAIKU,SONNET,OPUS}
 *                                 turn it off for that model family only
 */

import { tr } from './lang.ts'

export type Ttl = '5m' | '1h'

export type CacheEnv = {
  enable1h?: string
  force5m?: string
  /** CLAUDE_CODE_PROMPT_CACHE_TTL: "5m" or "1h" for the main conversation */
  ttlVar?: string
  disableAll?: string
  disableHaiku?: string
  disableSonnet?: string
  disableOpus?: string
}

/** One main-loop request, as the API reported it. */
export type Sample = {
  turnId: string
  index: number
  model: string
  /** ms since the epoch when the request started: the cache's lifetime is counted from here */
  startedAt: number
  read: number
  write: number
  fresh: number
  output: number
}

export type AdviceKind = 'off' | 'cold' | 'uncached' | 'warm' | 'soon' | 'expired' | 'miss'

export type Advice = {
  kind: AdviceKind
  /** one sentence for the band */
  text: string
}

export type Policy = {
  ttl: Ttl
  warnMs: number
  compactAtTokens: number
}

export const isOn = (v: string | undefined) => v === '1' || v?.toLowerCase() === 'true'

/** What the account is billed as, as far as the mod can tell. */
export type Account = 'subscription' | 'credits' | 'other'

export type TtlChoice = { ttl: Ttl; source: string }

const asTtl = (v: unknown): Ttl | undefined => (v === '5m' || v === '1h' ? v : undefined)

/**
 * Which lifetime Claude Code asks for on the main conversation, in the order
 * its documentation gives (https://code.claude.com/docs/en/prompt-caching,
 * "Choose the TTL yourself"), after the mod's own `ttl` option:
 *
 *   FORCE_PROMPT_CACHING_5M, CLAUDE_CODE_PROMPT_CACHE_TTL, the promptCacheTtl
 *   setting, ENABLE_PROMPT_CACHING_1H, then the default of the account: one
 *   hour on a Claude subscription within its plan usage, five minutes on usage
 *   credits, an API key or a cloud provider.
 */
export function decideTtl(option: unknown, env: CacheEnv, setting?: unknown, account?: Account): TtlChoice {
  const pinned = asTtl(option)
  if (pinned) return { ttl: pinned, source: tr().srcOption }
  if (isOn(env.force5m)) return { ttl: '5m', source: 'FORCE_PROMPT_CACHING_5M' }
  const fromVar = asTtl(env.ttlVar)
  if (fromVar) return { ttl: fromVar, source: 'CLAUDE_CODE_PROMPT_CACHE_TTL' }
  const fromSetting = asTtl(setting)
  if (fromSetting) return { ttl: fromSetting, source: tr().srcSetting }
  if (isOn(env.enable1h)) return { ttl: '1h', source: 'ENABLE_PROMPT_CACHING_1H' }
  if (account === 'subscription') return { ttl: '1h', source: tr().srcSubscription }
  if (account === 'credits') return { ttl: '5m', source: tr().srcCredits }
  return { ttl: '5m', source: tr().srcDefault }
}

export const resolveTtl = (option: unknown, env: CacheEnv, setting?: unknown, account?: Account): Ttl =>
  decideTtl(option, env, setting, account).ttl

/**
 * The account, from the rate-limit windows the last response reported: a
 * five-hour or seven-day window means a Claude subscription, and one that is
 * full means the next requests draw on usage credits. No window (an API key,
 * a cloud provider, or no response yet) says nothing.
 */
export function accountOf(windows: readonly { kind: string; percentUsed: number }[]): Account {
  const plan = windows.filter(w => w.kind === 'five_hour' || w.kind === 'seven_day')
  if (plan.length === 0) return 'other'
  return plan.some(w => w.percentUsed >= 100) ? 'credits' : 'subscription'
}

export function ttlMs(ttl: Ttl): number {
  return ttl === '1h' ? 3_600_000 : 300_000
}

/** Caching switched off for this model by the environment. */
export function isCachingDisabled(model: string, env: CacheEnv): boolean {
  if (isOn(env.disableAll)) return true
  const name = model.toLowerCase()
  if (name.includes('haiku')) return isOn(env.disableHaiku)
  if (name.includes('sonnet')) return isOn(env.disableSonnet)
  if (name.includes('opus')) return isOn(env.disableOpus)
  return false
}

export const promptTokens = (s: Sample) => s.read + s.write + s.fresh

/** Share of the prompt the cache served, 0 to 1; 0 for an empty prompt. */
export function hitRatio(s: Sample): number {
  const total = promptTokens(s)
  return total === 0 ? 0 : s.read / total
}

/** When the cache entry the sample touched lapses, ms since the epoch. */
export const expiresAt = (s: Sample, ttl: Ttl) => s.startedAt + ttlMs(ttl)

/** Zero for a request that read and wrote nothing: it created or refreshed no entry, so there is nothing to count down. */
export function remainingMs(s: Sample, ttl: Ttl, now: number): number {
  if (s.read + s.write === 0) return 0
  return Math.max(0, expiresAt(s, ttl) - now)
}

/**
 * Why a request that should have read the cache wrote it instead; undefined
 * when it did not miss. A prompt that shrank is a /compact or /clear, not a
 * miss, and the first request of a session has nothing to read.
 */
export function missReason(prev: Sample | undefined, cur: Sample, ttl: Ttl): string | undefined {
  if (!prev) return undefined
  const before = promptTokens(prev)
  if (before === 0 || promptTokens(cur) < before * 0.7) return undefined
  if (cur.read >= before * 0.5 || cur.write === 0) return undefined
  if (cur.model !== prev.model) return tr().missModel(prev.model, cur.model)
  if (cur.startedAt - prev.startedAt > ttlMs(ttl)) return tr().missLapsed(ttl)
  return tr().missPrefix
}

export function advise(last: Sample | undefined, prev: Sample | undefined, policy: Policy, now: number, disabled: boolean): Advice {
  if (disabled) return { kind: 'off', text: tr().disabled }
  if (!last) return { kind: 'cold', text: tr().cold }
  if (last.read + last.write === 0) {
    return { kind: 'uncached', text: tr().uncached }
  }
  const miss = missReason(prev, last, policy.ttl)
  const left = remainingMs(last, policy.ttl, now)
  const size = promptTokens(last)
  if (left <= 0) {
    const big = size >= policy.compactAtTokens
    return {
      kind: 'expired',
      text: big
        ? tr().expiredBig(fmtTokens(size))
        : tr().expiredSmall(fmtTokens(size)),
    }
  }
  if (left <= policy.warnMs) {
    return { kind: 'soon', text: tr().soon }
  }
  if (miss) return { kind: 'miss', text: tr().miss(miss) }
  return { kind: 'warm', text: tr().warm }
}

export function fmtTokens(n: number): string {
  if (n < 1000) return String(n)
  if (n < 100_000) return `${(n / 1000).toFixed(1).replace(/\.0$/, '')}k`
  if (n < 1_000_000) return `${Math.round(n / 1000)}k`
  return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`
}

/** m:ss, or h:mm:ss from an hour up. */
export function fmtClock(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000))
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  const pad = (n: number) => String(n).padStart(2, '0')
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`
}

export function bar(ratio: number, width: number): string {
  const filled = Math.round(Math.min(1, Math.max(0, ratio)) * width)
  return '█'.repeat(filled) + '░'.repeat(width - filled)
}

export type TurnRow = {
  turnId: string
  steps: number
  read: number
  write: number
  fresh: number
  output: number
}

/** Samples grouped by turn, oldest first, each turn's requests summed. */
export function byTurn(samples: readonly Sample[]): TurnRow[] {
  const rows: TurnRow[] = []
  for (const s of samples) {
    let row = rows[rows.length - 1]
    if (!row || row.turnId !== s.turnId) {
      row = { turnId: s.turnId, steps: 0, read: 0, write: 0, fresh: 0, output: 0 }
      rows.push(row)
    }
    row.steps += 1
    row.read += s.read
    row.write += s.write
    row.fresh += s.fresh
    row.output += s.output
  }
  return rows
}

export const rowRatio = (r: TurnRow) => {
  const total = r.read + r.write + r.fresh
  return total === 0 ? 0 : r.read / total
}

export function fit(text: string, width: number): string {
  return text.length <= width ? text : `${text.slice(0, Math.max(0, width - 1))}…`
}

export function positive(v: unknown, fallback: number): number {
  return typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : fallback
}

/** Share of the cache lifetime left, 0 to 1. */
export function lifeRatio(leftMs: number, ttl: Ttl): number {
  return Math.min(1, Math.max(0, leftMs / ttlMs(ttl)))
}

/**
 * Widths of the three stacked-bar segments (read, wrote, new) over `width`
 * cells: proportional, each non-empty part at least one cell, summing to width.
 */
export function segments(read: number, write: number, fresh: number, width: number): [number, number, number] {
  const total = read + write + fresh
  if (total === 0 || width <= 0) return [0, 0, 0]
  const parts = [read, write, fresh]
  const cells = parts.map(p => (p > 0 ? Math.max(1, Math.round((p / total) * width)) : 0))
  let over = cells.reduce((a, b) => a + b, 0) - width
  while (over !== 0) {
    const i = over > 0 ? cells.indexOf(Math.max(...cells)) : parts.indexOf(Math.max(...parts))
    cells[i] += over > 0 ? -1 : 1
    over += over > 0 ? -1 : 1
  }
  return [cells[0], cells[1], cells[2]]
}

/** Seconds left at which a toast counts down after the one at the warning threshold. */
export const COUNTDOWN_MARKS = [10, 3, 2, 1]

/**
 * The toast mark to fire now, or undefined. `level` is the mark last fired for
 * this cache entry (Infinity before any); a late tick skips straight to the
 * newest mark crossed, so a stalled clock never replays old ones.
 */
export function nextToastMark(secsLeft: number, warnSecs: number, level: number): number | undefined {
  const marks = [warnSecs, ...COUNTDOWN_MARKS].filter(m => m <= warnSecs)
  const due = marks.filter(m => secsLeft <= m && m < level)
  return due.length ? Math.min(...due) : undefined
}

export type LifeColor = 'green' | 'yellow' | 'red'

/** Countdown colour: green while there is plenty, yellow below 40% of the lifetime, red from the warning threshold down. */
export function lifeColor(leftMs: number, ttl: Ttl, warnMs: number): LifeColor {
  if (leftMs <= warnMs) return 'red'
  return leftMs / ttlMs(ttl) <= 0.4 ? 'yellow' : 'green'
}

// requests are timed from their start, so a little slack keeps a hit that
// landed just inside the lifetime from reading as proof of the longer one
const SLACK_MS = 10_000

/**
 * What the traffic says about the cache lifetime, given the request before and
 * `known`, what earlier requests already showed.
 *
 *   - a hit (the cache served at least half of the previous prompt) more than
 *     5 minutes after the previous request began proves the 1-hour lifetime,
 *     and nothing later undoes it: a miss afterwards is more likely a changed
 *     prefix than a lapse
 *   - a miss with the same model and a prompt that did not shrink, 5 minutes to
 *     an hour after the previous request, says the entry lapsed: 5 minutes
 *     (weaker: a changed prefix looks the same, so a later hit overrules it)
 *
 * Needed because the API names the TTL of a write (`cache_creation.ephemeral_*`)
 * but Claude Code's mod API passes on only the four token counts.
 */
export function observeTtl(prev: Sample | undefined, cur: Sample, known: Ttl | undefined): Ttl | undefined {
  if (!prev || prev.read + prev.write === 0 || cur.model !== prev.model) return known
  const gap = cur.startedAt - prev.startedAt
  const before = promptTokens(prev)
  if (gap <= ttlMs('5m') + SLACK_MS) return known
  if (cur.read >= before * 0.5) return '1h'
  if (known === '1h') return known
  const lapsed = cur.write > 0 && promptTokens(cur) >= before * 0.7 && gap < ttlMs('1h') + SLACK_MS
  return lapsed ? '5m' : known
}

/**
 * Idle compaction (Claude Code 2.1.290+): a terminal conversation left idle is
 * compacted shortly before its one-hour cache lapses, so the next message reads
 * a summary instead of rewriting the whole prefix. Claude Code fires it at
 * `fraction` of the cache lifetime (0.9 of an hour: about 54 minutes) when all
 * of these hold, read from the 2.1.299 build:
 *
 *   - the rollout flag is on for the account (a server-side flag Claude Code
 *     caches in ~/.claude.json; `mode: "off"` there means it never runs, and
 *     `idleCompaction: true` does not turn it on)
 *   - auto-compact is on (no DISABLE_COMPACT / DISABLE_AUTO_COMPACT,
 *     autoCompactEnabled not false) and the idleCompaction setting is not false
 *   - the main conversation's cache lives one hour and is still warm
 *   - the prompt is at least minTokens: CLAUDE_CODE_IDLE_COMPACT_MIN_TOKENS,
 *     never below 100K, 200K when unset
 */
export const IDLE_MIN_FLOOR = 100_000
export const IDLE_MIN_DEFAULT = 200_000
export const IDLE_FRACTION = 0.9

export type IdleInputs = {
  /** CLAUDE_CODE_IDLE_COMPACT_MIN_TOKENS */
  minTokensVar?: string
  /** the idleCompaction setting */
  setting?: unknown
  /** the autoCompactEnabled setting */
  autoCompact?: unknown
  /** DISABLE_AUTO_COMPACT */
  disableAuto?: string
  /** DISABLE_COMPACT */
  disableAll?: string
  /** the cached rollout flag, `{ mode, minTokens?, fireAtFraction? }`; undefined when not found */
  flag?: unknown
}

export type IdleCompact = {
  /** whether Claude Code will compact this session while idle */
  on: boolean
  /** false when the rollout flag could not be read (then `on` is false) */
  known: boolean
  minTokens: number
  fraction: number
  /** one phrase: why it is off, or where the threshold came from */
  why: string
}

const finite = (v: unknown): number | undefined => {
  const n = typeof v === 'string' && v.trim() !== '' ? Number(v) : v
  return typeof n === 'number' && Number.isFinite(n) ? n : undefined
}

export function idlePolicy(i: IdleInputs): IdleCompact {
  const flag = i.flag && typeof i.flag === 'object' ? (i.flag as Record<string, unknown>) : undefined
  const fromVar = finite(i.minTokensVar)
  const raw = fromVar ?? finite(flag?.minTokens)
  const minTokens = raw === undefined ? IDLE_MIN_DEFAULT : Math.max(IDLE_MIN_FLOOR, raw)
  const f = finite(flag?.fireAtFraction)
  const fraction = f === undefined ? IDLE_FRACTION : Math.min(0.95, Math.max(0.5, f))
  const base = { minTokens, fraction, known: flag !== undefined }
  if (isOn(i.disableAll) || isOn(i.disableAuto)) return { ...base, on: false, why: tr().idleOffEnv }
  if (i.autoCompact === false) return { ...base, on: false, why: tr().idleOffAuto }
  if (i.setting === false) return { ...base, on: false, why: tr().idleOffSetting }
  // without the cached flag there is no telling: a countdown to something that may never happen is worse than none
  if (!flag) return { ...base, on: false, why: tr().idleNoFlag }
  const mode = flag.mode
  if (mode !== 'compact' && mode !== 'compact_on_return') {
    return { ...base, on: false, why: tr().idleNotRolled(String(mode ?? 'off')) }
  }
  const source = fromVar !== undefined ? 'CLAUDE_CODE_IDLE_COMPACT_MIN_TOKENS' : tr().srcDefault
  return { ...base, on: true, why: tr().idleFrom(fmtTokens(minTokens), source) }
}

/**
 * When Claude Code will compact this conversation if nobody types, ms since
 * the epoch; undefined when it will not (off, a 5-minute cache, a prompt under
 * the threshold, or a cache already lapsed).
 */
export function idleCompactAt(last: Sample | undefined, ttl: Ttl, idle: IdleCompact, now: number): number | undefined {
  if (!last || !idle.on || ttl !== '1h') return undefined
  if (promptTokens(last) < idle.minTokens || remainingMs(last, ttl, now) <= 0) return undefined
  return last.startedAt + ttlMs(ttl) * idle.fraction
}

/** Less than this left and the request may reach the API after the entry lapsed: a full rewrite, not a warm-up. */
export const WARM_MIN_LEFT_MS = 10_000

export type WarmPolicy = { on: boolean; beforeMs: number; max: number; minTokens: number }

/**
 * Whether to send the keep-warm message now. `count` is how many went out since
 * the person last wrote; `sentFor` is the request (its startedAt) the last one
 * was sent for, so each cache entry gets one try. Only for the 1-hour cache:
 * on the 5-minute one the window would be open all the time.
 */
export function warmDue(last: Sample | undefined, ttl: Ttl, warm: WarmPolicy, count: number, sentFor: number, now: number): boolean {
  if (!warm.on || !last || ttl !== '1h' || count >= warm.max || sentFor === last.startedAt) return false
  if (promptTokens(last) < warm.minTokens) return false
  const left = remainingMs(last, ttl, now)
  return left > WARM_MIN_LEFT_MS && left <= warm.beforeMs
}

/** The choices the - and + buttons of the settings step through. */
export const WARM_STEPS = {
  warmMax: [1, 2, 3, 4, 6, 8, 12, 16, 20, 24, 36],
  warmBeforeSeconds: [60, 120, 180, 300, 420, 600, 900],
  warmMinTokens: [20_000, 50_000, 100_000, 150_000, 200_000, 300_000],
} as const

/** The next choice up or down from `value`, which may be none of them; the end of the list stays where it is. */
export function stepValue(steps: readonly number[], value: number, dir: 1 | -1): number {
  const next = dir > 0 ? steps.find(s => s > value) : [...steps].reverse().find(s => s < value)
  return next ?? value
}

/** What a background keep-warm request came to, as `$.model.fork` answered it. */
export type WarmReply = {
  isAnswered: boolean
  reason?: string
  status?: number | null
  usage?: { cache_read_input_tokens: number; cache_creation_input_tokens: number }
}

/**
 * What to do after it. `warm`: the conversation was read from the cache, so its life starts over.
 * `cold`: it had lapsed already. `wait`: Claude Code has no request to repeat until the conversation
 * answers again (a resume). `retry`: the API was busy. `stop`: it refuses this request every time.
 */
export function warmOutcome(r: WarmReply, size: number): 'warm' | 'cold' | 'wait' | 'retry' | 'stop' {
  if (r.reason === 'nothing-to-fork') return 'wait'
  const read = r.usage?.cache_read_input_tokens ?? 0
  const written = r.usage?.cache_creation_input_tokens ?? 0
  if (read >= size * 0.5) return 'warm'
  if (r.isAnswered || read + written > 0) return 'cold'
  const status = r.status ?? 0
  return status >= 400 && status < 500 && status !== 429 ? 'stop' : 'retry'
}

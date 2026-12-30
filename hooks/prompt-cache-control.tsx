/**
 * prompt-cache-control — Claude Mod
 *
 * A prompt-cache meter for Claude Code. Every main-loop request reports how
 * many prompt tokens the cache served (`cache_read_input_tokens`), wrote
 * (`cache_creation_input_tokens`) and sent uncached (`input_tokens`); this mod
 * keeps those per request and per turn, counts down to the moment the cache
 * lapses, and says what to do about it: keep going, /compact or /clear.
 *
 *   - `turn.step` reads each main-loop request's usage (subagents have their
 *     own prefixes and are left out)
 *   - `$.clock.every(1000)` redraws the countdown, and only while its text
 *     changes: an idle, expired session costs nothing
 *   - a row above the prompt (the AbovePrompt component), an optional status
 *     line entry, and `/cache`, a pane with one row per turn
 *   - idle compaction (Claude Code 2.1.290+): when Claude Code will compact
 *     the conversation by itself before the 1-hour cache lapses, the band
 *     counts down to that moment as well as to the expiry, and
 *     `session.compact` (trigger "idle") says when it happened (see idlePolicy
 *     in ./cache.ts for the conditions)
 *
 * The lifetime is counted from the start of the request that last wrote or read
 * the cache, as Anthropic documents it. Which lifetime Claude Code asked for
 * follows its documented rules (see decideTtl in ./cache.ts): FORCE_PROMPT_CACHING_5M,
 * CLAUDE_CODE_PROMPT_CACHE_TTL, the promptCacheTtl setting, ENABLE_PROMPT_CACHING_1H,
 * then the account (1 hour on a Claude subscription, 5 minutes otherwise). The
 * API names the TTL of a write but the mod API passes on only the token counts,
 * so the mod also watches the gaps between requests (a hit after more than 5
 * minutes proves 1 hour; see observeTtl). `ttl: "5m" | "1h"` pins it.
 *
 * Needs Claude Code >= 2.1.287.
 *
 * Options (pluginConfigs["prompt-cache-control@skills-dir"].options):
 *   ttl: "auto" | "5m" | "1h"   cache lifetime (default auto)
 *   warnSeconds: number         countdown threshold for the warning (default 60)
 *   compactAtTokens: number     prompt size that makes an expired cache suggest /compact (default 100000)
 *   band: boolean               row above the prompt (default true)
 *   status: boolean             entry under the prompt (default false)
 *   toast: boolean              toasts near expiry: at warnSeconds, then 10, 3, 2 and 1 s (default true)
 *   idleCompact: boolean        idle compaction countdown and notice (default true)
 *   warm: boolean               background keep-warm request before a 1-hour cache lapses (default true; not in the original mod)
 *   warmBeforeSeconds: number   seconds left at which it is sent (default 300)
 *   warmMax: number             how many in a row without a message from the person (default 16)
 *   warmMinTokens: number       only conversations of this size and up (default 100000)
 *   warmText: string            what the background request asks (empty: a short text in the mod's language)
 *   language: "auto" | "en" | "uk" | "de" | "ru"   the mod's language (default auto: Claude Code's `language` setting, else English)
 */
import type { EngineInterface, Register } from 'claude-code'
import type { Memory } from '../types'
import {
  advise,
  COUNTDOWN_MARKS,
  bar,
  byTurn,
  fit,
  fmtClock,
  fmtTokens,
  hitRatio,
  idleCompactAt,
  idlePolicy,
  isCachingDisabled,
  accountOf,
  decideTtl,
  observeTtl,
  lifeColor,
  lifeRatio,
  nextToastMark,
  positive,
  promptTokens,
  remainingMs,
  rowRatio,
  segments,
  stepValue,
  warmDue,
  warmOutcome,
  WARM_STEPS,
} from './cache.ts'
import { asLangOption, langOf, nextLang, setLang, tr, WORDS } from './lang.ts'
import type { Lang, LangOption } from './lang.ts'
import type { Account, Advice, CacheEnv, IdleCompact, Sample, Ttl, WarmPolicy } from './cache.ts'

const PANE = 'cache'
const COMMAND = 'cache'
const KEEP = 200
// below this a lapsed cache costs too little to interrupt anyone about
const TOAST_MIN_TOKENS = 20_000

let samples: Sample[] = []
let ttl: Ttl = '5m'
let baseTtl: Ttl = '5m'
let pinned = false
let observed: Ttl | undefined
let setting: unknown
let account: Account = 'other'
let ttlSource = tr().srcDefault
let envSource = tr().srcDefault
// the chosen language, and the one "auto" stands for
let langOption: LangOption = 'auto'
let autoLang: Lang = 'en'
// what the texts kept in variables were made from, to say them again in another language
let ttlOption: unknown
let idleInputs: Parameters<typeof idlePolicy>[0] = {}
let env: CacheEnv = {}
let timer: { cancel: () => void } | undefined
let lastKey = ''
let toastedFor = 0
let toastLevel = Infinity
let isPaneOpen = false
let idle: IdleCompact = idlePolicy({})
// the last compaction of the main conversation: a cache entry older than it is gone
let compacted: { at: number; trigger: string; before?: number; after?: number } | undefined

// keep-warm requests sent since the person last wrote, and the request the last one was sent for
let warmCount = 0
let warmedFor = 0
let isWarming = false
let warmRetryAt = 0
const WARM_RETRY_MS = 30_000
let isTabOff = false
// replaced by register from the options; a press changes it at once, ahead of the reload the new setting brings
let warm: WarmPolicy = { on: true, beforeMs: 300_000, max: 16, minTokens: 100_000 }

const MEMORY = { plugin: 'prompt-cache-control', key: 'memory' } as const
const PANE_OPEN = { plugin: 'prompt-cache-control', key: 'isPaneOpen' } as const
const TAB_OFF = { plugin: 'prompt-cache-control', key: 'isTabOff' } as const

// a changed setting reloads this module: what the countdown needs is kept for the session
async function remember($: EngineInterface): Promise<void> {
  const memory: Memory = { samples: samples.slice(-40), warmCount, warmedFor }
  if (observed) memory.observed = observed
  if (compacted) memory.compacted = compacted
  await $.state.set(MEMORY, memory, { lasts: 'transcript' })
  await $.state.set(PANE_OPEN, isPaneOpen)
}

async function recall($: EngineInterface): Promise<void> {
  isTabOff = (await $.state.get(TAB_OFF)).value === true
  const memory = (await $.state.get(MEMORY)).value
  isPaneOpen = (await $.state.get(PANE_OPEN)).value === true
  if (!memory) return
  samples = [...memory.samples]
  observed = memory.observed
  warmCount = memory.warmCount
  warmedFor = memory.warmedFor
  compacted = memory.compacted
}

type Field = 'warm' | 'language' | keyof typeof WARM_STEPS

function useLang(option: LangOption): void {
  langOption = option
  setLang(option === 'auto' ? autoLang : option)
  idle = idlePolicy(idleInputs)
  envSource = decideTtl(ttlOption, env, setting, account).source
  ttlSource = !pinned && observed ? tr().srcObserved(baseTtl, envSource) : envSource
}

// writes one setting where /config writes it, so it holds for every session
async function setOption($: EngineInterface, field: Field, value: boolean | number | LangOption): Promise<void> {
  const before = warm
  const beforeLang = langOption
  if (field === 'language') useLang(asLangOption(value))
  if (field === 'warm') warm = { ...warm, on: value === true }
  if (field === 'warmMax') warm = { ...warm, max: Number(value) }
  if (field === 'warmBeforeSeconds') warm = { ...warm, beforeMs: Number(value) * 1000 }
  if (field === 'warmMinTokens') warm = { ...warm, minTokens: Number(value) }
  $.ui.invalidate('ui.render')
  let deny: string | undefined
  try {
    await remember($)
    deny = (await $.config.set({ key: `${$.plugin.name}.${field}`, value })).deny
  } catch (err) {
    deny = String(err)
  }
  if (deny) {
    warm = before
    useLang(beforeLang)
    $.ui.toast(tr().notSaved(deny))
    $.ui.invalidate('ui.render')
  }
}

async function toggleTab($: EngineInterface): Promise<void> {
  isTabOff = !isTabOff
  await $.state.set(TAB_OFF, isTabOff, { lasts: 'transcript' })
  $.ui.invalidate('ui.render')
}

// repeats the conversation's last request outside the chat: it reads the cache, which starts its life over
async function sendWarm($: EngineInterface, last: Sample, text: string): Promise<void> {
  if (isWarming || Date.now() < warmRetryAt) return
  isWarming = true
  const startedAt = Date.now()
  const before = compacted
  try {
    const r = await $.model.fork({ prompt: text })
    const outcome = warmOutcome(r, promptTokens(last))
    const usage = 'usage' in r ? r.usage : undefined
    $.ui.log(`prompt-cache-control: warm-up ${outcome}, read ${usage?.cache_read_input_tokens ?? 0}, wrote ${usage?.cache_creation_input_tokens ?? 0}`, { to: 'debug' })
    // nothing to repeat yet: a request already on its way will do the job, otherwise only the person can
    const isBusy = outcome === 'wait' && (await $.session.info()).state?.status !== 'idle'
    if (outcome === 'retry' || isBusy) {
      warmRetryAt = Date.now() + WARM_RETRY_MS
      return
    }
    // the conversation went on, or was compacted or cleared, meanwhile: its own request counts
    if (samples[samples.length - 1] !== last || compacted !== before) return
    warmedFor = last.startedAt
    if (outcome === 'warm') {
      samples[samples.length - 1] = { ...last, startedAt }
      warmCount += 1
    } else if (outcome === 'wait') $.ui.toast(tr().warmWait)
    else if (outcome === 'stop') $.ui.toast(tr().warmStop)
    await remember($)
    lastKey = ''
    $.ui.invalidate('ui.render')
  } catch (err) {
    warmRetryAt = Date.now() + WARM_RETRY_MS
    $.ui.log(`prompt-cache-control: keep-warm request not sent: ${err}`, { to: 'debug' })
  } finally {
    isWarming = false
  }
}

type Policy = { warnMs: number; compactAtTokens: number }

function current(policy: Policy, now: number) {
  const last = samples[samples.length - 1]
  const prev = samples[samples.length - 2]
  const disabled = last ? isCachingDisabled(last.model, env) : isCachingDisabled('', env)
  if (last && compacted && compacted.at > last.startedAt) {
    // the conversation the last request cached is gone: the next one starts from the summary
    const sizes = compacted.before && compacted.after ? tr().sizes(fmtTokens(compacted.before), fmtTokens(compacted.after)) : ''
    const how = compacted.trigger === 'idle' ? tr().compactedIdle : tr().compacted
    const advice: Advice = { kind: 'cold', text: tr().fromSummary(`${how}${sizes}`) }
    return { last, advice, left: 0, idleAt: undefined }
  }
  const advice: Advice = advise(last, prev, { ttl, ...policy }, now, disabled)
  const left = last ? remainingMs(last, ttl, now) : 0
  const idleAt = disabled ? undefined : idleCompactAt(last, ttl, idle, now)
  return { last, advice, left, idleAt }
}

// "⇣ 41:12" until Claude Code compacts on its own, "⇣ now" once that moment has come
const idleClock = (idleAt: number, now: number) => (idleAt > now ? `⇣ ${fmtClock(idleAt - now)}` : `⇣ ${tr().idleNow}`)

const COLOR: Record<Advice['kind'], string | undefined> = {
  warm: 'green',
  soon: 'yellow',
  expired: 'red',
  miss: 'red',
  off: undefined,
  cold: undefined,
  uncached: undefined,
}

function shortLine(policy: Policy, now: number): string {
  const { last, advice, left } = current(policy, now)
  if (!last || advice.kind === 'off') return `${tr().cache}: ${advice.text}`
  const clock = left > 0 ? ` · ${fmtClock(left)}` : ''
  return `${tr().cache} ${Math.round(hitRatio(last) * 100)}%${clock}`
}

type Settings = { language?: unknown; promptCacheTtl?: unknown; idleCompaction?: unknown; autoCompactEnabled?: unknown }

// the settings the mod follows, each from the first settings file that sets it (local over project over user)
// Windows sets USERPROFILE; HOME is there only under Git Bash
async function homeDir($: EngineInterface): Promise<string | undefined> {
  const none = () => undefined
  return (await $.env.get('HOME').catch(none)) || (await $.env.get('USERPROFILE').catch(none))
}

async function readSettings($: EngineInterface): Promise<Settings> {
  const home = await homeDir($)
  const cwd = await $.session.cwd().catch(() => undefined)
  const files = [cwd && `${cwd}/.claude/settings.local.json`, cwd && `${cwd}/.claude/settings.json`, home && `${home}/.claude/settings.json`]
  const out: Settings = {}
  for (const file of files) {
    if (!file) continue
    try {
      const json = JSON.parse(await $.fs.read(file))
      if (out.language === undefined && typeof json.language === 'string') out.language = json.language
      if (out.promptCacheTtl === undefined && (json.promptCacheTtl === '5m' || json.promptCacheTtl === '1h')) out.promptCacheTtl = json.promptCacheTtl
      if (out.idleCompaction === undefined && typeof json.idleCompaction === 'boolean') out.idleCompaction = json.idleCompaction
      if (out.autoCompactEnabled === undefined && typeof json.autoCompactEnabled === 'boolean') out.autoCompactEnabled = json.autoCompactEnabled
    } catch {
      // missing or unreadable: the next file
    }
  }
  return out
}

// Claude Code's global config: the cached idle-compaction rollout flag, and autoCompactEnabled as /config saves it.
// Only those two keys are kept; nothing else in the file is held by the mod.
async function readGlobalConfig($: EngineInterface): Promise<{ flag?: unknown; autoCompact?: unknown }> {
  const dir = await $.env.get('CLAUDE_CONFIG_DIR').catch(() => undefined)
  const home = await homeDir($)
  const file = dir ? `${dir}/.claude.json` : home ? `${home}/.claude.json` : undefined
  if (!file) return {}
  try {
    const json = JSON.parse(await $.fs.read(file))
    const flag = json?.cachedGrowthBookFeatures?.tengu_sunny_locket
    return { flag: flag && typeof flag === 'object' ? flag : undefined, autoCompact: json?.autoCompactEnabled }
  } catch {
    return {}
  }
}

export const register: Register = (on, options) => {
  const policy: Policy = {
    warnMs: positive(options.warnSeconds, 60) * 1000,
    compactAtTokens: positive(options.compactAtTokens, 100_000),
  }
  const showBand = options.band !== false
  const showStatus = options.status === true
  const wantToast = options.toast !== false
  const showIdle = options.idleCompact !== false
  warm = {
    on: options.warm !== false,
    beforeMs: positive(options.warmBeforeSeconds, 300) * 1000,
    max: typeof options.warmMax === 'number' && options.warmMax >= 0 ? options.warmMax : 16,
    minTokens: positive(options.warmMinTokens, 100_000),
  }
  const warmText = () => (typeof options.warmText === 'string' && options.warmText.trim() ? options.warmText : tr().warmPrompt)
  ttlOption = options.ttl
  useLang(asLangOption(options.language))

  on('session.start', async ($, e, next) => {
    const r = await next(e)
    samples = []
    lastKey = ''
    toastedFor = 0
    compacted = undefined
    warmCount = 0
    warmedFor = 0
    const none = () => undefined
    env = {
      enable1h: await $.env.get('ENABLE_PROMPT_CACHING_1H').catch(none),
      force5m: await $.env.get('FORCE_PROMPT_CACHING_5M').catch(none),
      ttlVar: await $.env.get('CLAUDE_CODE_PROMPT_CACHE_TTL').catch(none),
      disableAll: await $.env.get('DISABLE_PROMPT_CACHING').catch(none),
      disableHaiku: await $.env.get('DISABLE_PROMPT_CACHING_HAIKU').catch(none),
      disableSonnet: await $.env.get('DISABLE_PROMPT_CACHING_SONNET').catch(none),
      disableOpus: await $.env.get('DISABLE_PROMPT_CACHING_OPUS').catch(none),
    }
    pinned = options.ttl === '5m' || options.ttl === '1h'
    observed = undefined
    await recall($).catch(err => $.ui.log(`prompt-cache-control: recall failed: ${err}`, { to: 'debug' }))
    const settings = await readSettings($)
    setting = settings.promptCacheTtl
    autoLang = langOf(settings.language)
    useLang(langOption)
    const global = await readGlobalConfig($)
    idleInputs = {
      minTokensVar: await $.env.get('CLAUDE_CODE_IDLE_COMPACT_MIN_TOKENS').catch(none),
      disableAuto: await $.env.get('DISABLE_AUTO_COMPACT').catch(none),
      disableAll: await $.env.get('DISABLE_COMPACT').catch(none),
      setting: settings.idleCompaction,
      autoCompact: settings.autoCompactEnabled ?? global.autoCompact,
      flag: global.flag,
    }
    idle = idlePolicy(idleInputs)
    account = accountOf((await $.session.usage().catch(() => undefined))?.rateLimits ?? [])
    const choice = decideTtl(options.ttl, env, setting, account)
    baseTtl = choice.ttl
    ttl = baseTtl
    envSource = choice.source
    ttlSource = envSource
    if (!pinned && observed) {
      ttl = observed
      ttlSource = tr().srcObserved(baseTtl, envSource)
    }

    await $.command
      .register({
        name: COMMAND,
        description: tr().command,
        argumentHint: '[stop]',
        immediate: true,
      })
      .catch(err => $.ui.log(`prompt-cache-control: /${COMMAND} not registered: ${err}`))
    $.ui.log(`prompt-cache-control loaded: ${ttl} cache (${ttlSource}), /${COMMAND} opens the table`, { to: 'debug' })
    $.ui.log(`prompt-cache-control: idle compaction ${idle.on ? 'on' : 'off'}, ${idle.why}${idle.known ? '' : ' (rollout flag not found)'}`, { to: 'debug' })

    timer?.cancel()
    timer = $.clock.every(1000, () => {
      const now = Date.now()
      const { last, advice, left, idleAt } = current(policy, now)
      const key = `${advice.kind}|${advice.text}|${left > 0 ? fmtClock(left) : ''}|${showIdle && idleAt ? idleClock(idleAt, now) : ''}`
      if (key !== lastKey) {
        lastKey = key
        if (showStatus) $.ui.status(shortLine(policy, now))
        $.ui.invalidate('ui.render')
      }
      if (last && !isTabOff && advice.kind !== 'cold' && advice.kind !== 'off' && warmDue(last, ttl, warm, warmCount, warmedFor, now)) void sendWarm($, last, warmText())
      if (wantToast && last && left > 0 && promptTokens(last) >= TOAST_MIN_TOKENS) {
        if (toastedFor !== last.startedAt) {
          toastedFor = last.startedAt
          toastLevel = Infinity
        }
        // the first toast comes at warnSeconds, then 10, 3, 2 and 1 seconds; a late tick skips to the newest one
        const secs = Math.ceil(left / 1000)
        const mark = nextToastMark(secs, policy.warnMs / 1000, toastLevel)
        if (mark !== undefined) {
          toastLevel = mark
          const tail = secs <= COUNTDOWN_MARKS[0] ? tr().sendNow : tr().sendToKeep(fmtTokens(promptTokens(last)))
          $.ui.toast(tr().expiresIn(secs >= 60 ? fmtClock(left) : tr().secs(secs), tail))
        }
      }
    })
    return r
  })

  on('session.end', async ($, e, next) => {
    // /clear starts a new conversation in the same process: its cache is a new one
    if (e.reason === 'clear') {
      samples = []
      lastKey = ''
      toastedFor = 0
      compacted = undefined
      observed = undefined
      warmCount = 0
      warmedFor = 0
      ttl = baseTtl
      ttlSource = envSource
      await remember($).catch(() => undefined)
      $.ui.invalidate('ui.render')
      return next(e)
    }
    timer?.cancel()
    timer = undefined
    return next(e)
  })

  // anything but the mod's own message means the conversation is in use again: the count of warm-ups starts over
  on('prompt.submit', ($, e, next) => {
    if (!(e.origin?.kind === 'plugin' && e.origin.name === $.plugin.name) && warmCount > 0) {
      warmCount = 0
      void remember($).catch(() => undefined)
    }
    return next(e)
  })

  // a compaction of the main conversation replaces what the cache held; "idle" is Claude Code compacting on its own (2.1.290+)
  on('session.compact', async ($, e, next) => {
    const r = await next(e)
    // a precompute only prepares a summary; the conversation is unchanged until it is used.
    // "idle" is newer than the d.ts (2.1.283), hence the string: re-check when it is regenerated
    const trigger = String(e.trigger)
    if (e.agentId || trigger === 'precompute' || 'skip' in r) return r
    compacted = { at: Date.now(), trigger, before: r.tokensBefore, after: r.tokensAfter }
    lastKey = ''
    await remember($).catch(() => undefined)
    if (trigger === 'idle') {
      const sizes = r.tokensBefore && r.tokensAfter ? tr().sizes(fmtTokens(r.tokensBefore), fmtTokens(r.tokensAfter)) : ''
      $.ui.log(`prompt-cache-control: compacted while idle${sizes}, before the ${ttl} cache lapsed`)
      if (showIdle && wantToast) $.ui.toast(tr().fromSummary(`${tr().compactedIdle}${sizes}`))
    }
    if (showStatus) $.ui.status(shortLine(policy, Date.now()))
    $.ui.invalidate('ui.render')
    return r
  })

  // each main-loop request: what the cache did with it
  on('turn.step', async function* ($, e, next) {
    if (e.agentId) return yield* next(e)
    const startedAt = Date.now()
    const r = yield* next(e)
    if (r.usage) {
      samples.push({
        turnId: e.turnId,
        index: e.index,
        model: r.usage.model || e.model,
        startedAt,
        read: r.usage.cache_read_input_tokens,
        write: r.usage.cache_creation_input_tokens,
        fresh: r.usage.input_tokens,
        output: r.usage.output_tokens,
      })
      if (samples.length > KEEP) samples = samples.slice(-KEEP)
      if (!pinned) {
        // the account can change under a session: a subscription running out of plan usage moves to usage credits
        account = accountOf((await $.session.usage().catch(() => undefined))?.rateLimits ?? [])
        const choice = decideTtl(options.ttl, env, setting, account)
        baseTtl = choice.ttl
        envSource = choice.source
        if (observed === undefined) {
          ttl = baseTtl
          ttlSource = envSource
        }
        const seen = observeTtl(samples[samples.length - 2], samples[samples.length - 1], observed)
        if (seen !== observed) {
          observed = seen
          ttl = seen ?? baseTtl
          ttlSource = tr().srcObserved(baseTtl, envSource)
          $.ui.log(`prompt-cache-control: cache lifetime is ${ttl} (${ttlSource})`, { to: 'debug' })
        }
      }
      lastKey = ''
      await remember($).catch(() => undefined)
      if (showStatus) $.ui.status(shortLine(policy, Date.now()))
      $.ui.invalidate('ui.render')
    }
    return r
  })

  on('command.run', { command: COMMAND }, async ($, e) => {
    if (e.args.trim().toLowerCase() === 'stop') {
      await $.ui.close({ id: PANE }).catch(() => undefined)
      isPaneOpen = false
      await remember($).catch(() => undefined)
      return { text: tr().closed }
    }
    isPaneOpen = true
    await remember($).catch(() => undefined)
    await $.ui.open({ id: PANE, title: tr().cache, focus: true, closeOnEscape: true })
    $.ui.invalidate('ui.render')
    const { advice } = current(policy, Date.now())
    return { text: tr().status(ttl, ttlSource, advice.text, COMMAND) }
  })

  on('ui.close', async ($, e, next) => {
    if (e.id !== PANE) return next(e)
    isPaneOpen = false
    await remember($).catch(() => undefined)
    return next(e)
  })

  on('ui.press', async ($, e, next) => {
    if (e.plugin !== $.plugin.name || e.requestId !== PANE) return next(e)
    if (e.element === 'close') await $.ui.close({ id: PANE }).catch(() => undefined)
    return next(e)
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (!showBand || e.props.hasSurvey || isPaneOpen) return next(e)
    const now = Date.now()
    const { last, advice, left, idleAt } = current(policy, now)
    if (!last && advice.kind !== 'off') return next(e)
    const { Box, Text } = $.ui.resolve(e)
    const columns = e.viewport?.columns ?? 100
    const color = COLOR[advice.kind]
    // The band is one instance: whatever the plugins beneath draw (another mod's band) stays, under this line.
    const below = await next(e)
    const stack = (own: ReturnType<typeof Text>) => (
      <Box flexDirection="column">
        {own}
        {below}
      </Box>
    )

    if (!last) return stack(<Text dimColor>{fit(`${tr().cache}: ${advice.text}`, columns)}</Text>)

    const ratio = hitRatio(last)
    const wide = columns >= 90
    return stack(
      <Box flexDirection="row" columnGap={1}>
        <Text bold color={color}>{advice.kind === 'warm' ? '●' : advice.kind === 'soon' ? '▲' : advice.kind === 'off' || advice.kind === 'cold' || advice.kind === 'uncached' ? '○' : '✖'}</Text>
        <Text bold color="cyan">{tr().cache}</Text>
        <Text color={color}>{bar(ratio, wide ? 10 : 6)}</Text>
        <Text bold>{`${Math.round(ratio * 100)}%`}</Text>
        {wide ? (
          <>
            <Text color="green">{tr().read(fmtTokens(last.read))}</Text>
            <Text color="yellow">{tr().wrote(fmtTokens(last.write))}</Text>
            <Text color="cyan">{tr().fresh(fmtTokens(last.fresh))}</Text>
          </>
        ) : (
          <Text dimColor>{tr().tokens(fmtTokens(promptTokens(last)))}</Text>
        )}
        {advice.kind !== 'uncached' && advice.kind !== 'off' && advice.kind !== 'cold' && (
          <Text bold color={left > 0 ? lifeColor(left, ttl, policy.warnMs) : 'red'}>{left > 0 ? `⏱ ${fmtClock(left)}` : '⏱ 0:00'}</Text>
        )}
        {showIdle && idleAt !== undefined && <Text bold color="magenta">{idleClock(idleAt, now)}</Text>}
        <Text dimColor wrap="truncate-end">{`${ttl} · ${showIdle && idleAt !== undefined ? (idleAt > now ? tr().idleWill : tr().idleDoing) : advice.text}${!warm.on ? '' : isTabOff ? ` · ${tr().warmTabOff}` : warmCount > 0 ? ` · ${tr().warmCount(warmCount, warm.max)}` : ''}`}</Text>
      </Box>,
    )
  })

  on('ui.render', { component: 'Pane' }, async ($, e, next) => {
    if (e.requestId !== PANE) return next(e)
    const { Box, Text, Button } = $.ui.resolve(e)
    const t = tr()
    const width = Math.max(30, e.props.bodyColumns - 1)
    // HTML collapses runs of spaces and trims a text's ends; a no-break space keeps them
    const sp = (s: string) => (e.surface === 'terminal' ? s : s.replace(/ /g, ' '))
    const now = Date.now()
    const { last, advice, left, idleAt } = current(policy, now)
    const all = byTurn(samples)
    const counting = !!last && advice.kind !== 'uncached' && advice.kind !== 'off' && advice.kind !== 'cold'
    // the countdown goes green, then yellow, then red as the cache runs out
    const clockColor = counting ? lifeColor(left, ttl, policy.warnMs) : undefined
    const stateColor = advice.kind === 'expired' || advice.kind === 'miss' ? 'red' : (clockColor ?? COLOR[advice.kind])
    const hitColor = (pct: number) => (pct >= 80 ? 'green' : pct >= 40 ? 'yellow' : 'red')
    // solid bars are filled Boxes, not block characters, so HTML draws no seams between cells
    const solid = (key: string, parts: [number, string | undefined][]) => (
      <Box key={key} flexDirection="row" height={1} flexShrink={0}>
        {parts.map(([w, c], i) => (w > 0 ? <Box key={`${key}:${i}`} width={w} height={1} flexShrink={0} backgroundColor={c} /> : null))}
      </Box>
    )
    const cell = (key: string, w: number, text: string, c?: string, bold = false) => (
      <Box key={key} width={w} flexShrink={0} justifyContent="flex-end">
        <Text color={c} bold={bold} dimColor={!c}>{sp(text)}</Text>
      </Box>
    )

    const barW = Math.min(width, 40)
    const life = lifeRatio(left, ttl)
    const lifeFilled = Math.round(life * barW)
    const [sr, sw, sn] = last ? segments(last.read, last.write, last.fresh, barW) : [0, 0, 0]
    const rows = all.slice(-Math.max(3, (e.viewport?.rows ?? 24) - 25))
    // a column is as wide as its heading needs in this language
    const col = { turn: Math.max(4, t.hTurn.length), steps: Math.max(5, t.hSteps.length), read: Math.max(6, t.hRead.length), wrote: Math.max(6, t.hWrote.length), new: Math.max(5, t.hNew.length), hit: Math.max(4, t.hHit.length) }
    // why the idle-compaction line says what it says
    const idleDetail = (at: number | undefined) => {
      if (!idle.on) return `${idle.why}`
      if (at !== undefined) return t.idleAt(Math.round(idle.fraction * 100), idle.why)
      if (ttl !== '1h') return t.idleNeeds1h(ttl)
      if (last && promptTokens(last) < idle.minTokens) return t.idleWaits(fmtTokens(idle.minTokens), fmtTokens(promptTokens(last)))
      return t.idleArmed(idle.why)
    }
    const icon = advice.kind === 'warm' ? '●' : advice.kind === 'soon' ? '▲' : advice.kind === 'expired' || advice.kind === 'miss' ? '✖' : '○'

    // one line of the settings: its name, then a switch or a value between - and +
    const line = (key: string, label: string, control: ReturnType<typeof Box>) => (
      <Box key={`set:${key}`} flexDirection="row" columnGap={1}>
        <Box width={19} flexShrink={0}><Text>{sp(label)}</Text></Box>
        {control}
      </Box>
    )
    const flip = (key: string, isOn: boolean, onPress: () => void) => (
      <Box flexDirection="row"><Button key={key} label={isOn ? t.on : t.off} onPress={onPress} /></Box>
    )
    const pick = (field: keyof typeof WARM_STEPS, value: number, text: string) => (
      <Box flexDirection="row" columnGap={1}>
        <Button key={`${field}:-`} label="-" onPress={() => setOption($, field, stepValue(WARM_STEPS[field], value, -1))} />
        <Box width={9} flexShrink={0} justifyContent="center"><Text bold>{sp(text)}</Text></Box>
        <Button key={`${field}:+`} label="+" onPress={() => setOption($, field, stepValue(WARM_STEPS[field], value, 1))} />
      </Box>
    )

    return (
      <Box flexDirection="column">
        <Box key="title" flexDirection="column">
          <Box flexDirection="row" justifyContent="space-between" width={width}>
            <Text bold color="cyan">{sp('⚡ PROMPT CACHE')}</Text>
            <Button key="close" label={t.close} onPress={() => {}} />
          </Box>
          <Text dimColor>{sp(t.lifetime(ttl, ttlSource))}</Text>
        </Box>

        <Box key="settings" flexDirection="column" marginTop={1}>
          <Text bold color="cyan">{sp(t.warmTitle)}</Text>
          {line('on', t.rowAll, flip('warm', warm.on, () => setOption($, 'warm', !warm.on)))}
          {line('tab', t.rowTab, flip('tab', !isTabOff, () => toggleTab($)))}
          {line('max', t.rowMax, pick('warmMax', warm.max, String(warm.max)))}
          {line('before', t.rowBefore, pick('warmBeforeSeconds', warm.beforeMs / 1000, t.minutes(Math.round(warm.beforeMs / 6000) / 10)))}
          {line('min', t.rowMin, pick('warmMinTokens', warm.minTokens, t.thousands(Math.round(warm.minTokens / 1000))))}
        </Box>

        <Box key="language" marginTop={1}>
          {line('language', t.rowLang, (
            <Box flexDirection="row">
              <Button key="language" label={langOption === 'auto' ? t.auto(WORDS[autoLang].name) : WORDS[langOption].name} onPress={() => setOption($, 'language', nextLang(langOption))} />
            </Box>
          ))}
        </Box>

        <Box key="clock" flexDirection="column" marginTop={1}>
          <Text bold color={clockColor}>{sp(counting ? `⏱ ${left > 0 ? fmtClock(left) : '0:00'}` : '⏱ --:--')}</Text>
          {counting ? (
            <Box flexDirection="row" columnGap={1}>
              {solid('life', [[lifeFilled, clockColor], [barW - lifeFilled, 'gray']])}
              <Text dimColor>{sp(`${Math.round(life * 100)}%`)}</Text>
            </Box>
          ) : null}
        </Box>

        <Box key="advice" marginTop={1} flexDirection="column">
          <Text bold color={stateColor}>{sp(`${icon} ${advice.text}`)}</Text>
          {last ? <Text dimColor>{sp(fit(t.request(last.model, fmtTokens(promptTokens(last))), width))}</Text> : null}
        </Box>

        {showIdle ? (
          <Box key="idle" marginTop={1} flexDirection="column">
            <Text bold color={idleAt !== undefined ? 'magenta' : undefined} dimColor={idleAt === undefined}>
              {sp(idleAt !== undefined ? `${idleClock(idleAt, now)} ${t.idleTitle}` : `⇣ ${t.idleTitle}: ${idle.on ? t.idleOn : t.idleOff}`)}
            </Text>
            <Text dimColor>{sp(fit(idleDetail(idleAt), width))}</Text>
          </Box>
        ) : null}

        {last ? (
          <Box key="stack" flexDirection="column" marginTop={1}>
            <Box flexDirection="row" columnGap={1}>
              {solid('stack', [[sr, 'green'], [sw, 'yellow'], [sn, 'cyan']])}
              <Text bold color={hitColor(Math.round(hitRatio(last) * 100))}>{sp(t.hit(Math.round(hitRatio(last) * 100)))}</Text>
            </Box>
            <Box flexDirection="row" columnGap={2}>
              <Text color="green">{sp(`■ ${t.read(fmtTokens(last.read))}`)}</Text>
              <Text color="yellow">{sp(`■ ${t.wrote(fmtTokens(last.write))}`)}</Text>
              <Text color="cyan">{sp(`■ ${t.fresh(fmtTokens(last.fresh))}`)}</Text>
            </Box>
          </Box>
        ) : null}

        <Box key="table" flexDirection="column" marginTop={1}>
          <Box key="head" flexDirection="row" columnGap={1}>
            {cell('h:turn', col.turn, t.hTurn, 'cyan', true)}
            {cell('h:steps', col.steps, t.hSteps, 'cyan', true)}
            {cell('h:read', col.read, t.hRead, 'green', true)}
            {cell('h:wrote', col.wrote, t.hWrote, 'yellow', true)}
            {cell('h:new', col.new, t.hNew, 'cyan', true)}
            {cell('h:hit', col.hit, t.hHit, 'magenta', true)}
          </Box>
          {rows.length === 0 ? <Text dimColor>{sp(t.none)}</Text> : null}
          {rows.map((row, i) => {
            const n = all.length - rows.length + i + 1
            const pct = Math.round(rowRatio(row) * 100)
            return (
              <Box key={`t:${row.turnId}`} flexDirection="row" columnGap={1}>
                {cell(`c:turn:${row.turnId}`, col.turn, String(n))}
                {cell(`c:steps:${row.turnId}`, col.steps, String(row.steps))}
                {cell(`c:read:${row.turnId}`, col.read, fmtTokens(row.read), 'green')}
                {cell(`c:wrote:${row.turnId}`, col.wrote, fmtTokens(row.write), 'yellow')}
                {cell(`c:new:${row.turnId}`, col.new, fmtTokens(row.fresh), 'cyan')}
                {cell(`c:hit:${row.turnId}`, col.hit, `${pct}%`, hitColor(pct), true)}
              </Box>
            )
          })}
        </Box>

        <Box key="foot" flexDirection="column">
          <Box key="legend" marginTop={1} flexDirection="column">
            <Text color="green">{sp(`■ ${t.legendRead}`)}</Text>
            <Text color="yellow">{sp(`■ ${t.legendWrote}`)}</Text>
            <Text color="cyan">{sp(`■ ${t.legendNew}`)}</Text>
          </Box>
        </Box>
      </Box>
    )
  })
}

/**
 * lang.ts — every word the mod shows, in English, Ukrainian, German and Russian.
 *
 * `language: "auto"` follows Claude Code's own `language` setting; a language
 * the mod does not speak, or none set, reads English.
 */

export type Lang = 'en' | 'uk' | 'de' | 'ru'
export type LangOption = 'auto' | Lang

export type Words = {
  /** the language's own name */
  name: string
  cache: string
  // where the cache lifetime comes from
  srcOption: string
  srcSetting: string
  srcSubscription: string
  srcCredits: string
  srcDefault: string
  srcObserved: (base: string, source: string) => string
  // what to do
  missModel: (from: string, to: string) => string
  missLapsed: (ttl: string) => string
  missPrefix: string
  disabled: string
  cold: string
  uncached: string
  expiredBig: (tokens: string) => string
  expiredSmall: (tokens: string) => string
  soon: string
  miss: (why: string) => string
  warm: string
  // idle compaction
  idleOffEnv: string
  idleOffAuto: string
  idleOffSetting: string
  idleNoFlag: string
  idleNotRolled: (mode: string) => string
  idleFrom: (tokens: string, source: string) => string
  idleNow: string
  idleWill: string
  idleDoing: string
  idleTitle: string
  idleOn: string
  idleOff: string
  idleAt: (percent: number, why: string) => string
  idleNeeds1h: (ttl: string) => string
  idleWaits: (min: string, now: string) => string
  idleArmed: (why: string) => string
  compacted: string
  compactedIdle: string
  fromSummary: (what: string) => string
  sizes: (before: string, after: string) => string
  // toasts and the command
  secs: (n: number) => string
  expiresIn: (time: string, what: string) => string
  sendNow: string
  sendToKeep: (tokens: string) => string
  command: string
  closed: string
  status: (ttl: string, source: string, advice: string, command: string) => string
  notSaved: (why: string) => string
  // the band
  read: (tokens: string) => string
  wrote: (tokens: string) => string
  fresh: (tokens: string) => string
  tokens: (tokens: string) => string
  warmTabOff: string
  warmCount: (n: number, max: number) => string
  // keep-warm
  warmWait: string
  warmStop: string
  warmPrompt: string
  warmTitle: string
  rowAll: string
  rowTab: string
  rowMax: string
  rowBefore: string
  rowMin: string
  rowLang: string
  on: string
  off: string
  minutes: (n: number) => string
  thousands: (n: number) => string
  auto: (name: string) => string
  // the pane
  close: string
  lifetime: (ttl: string, source: string) => string
  request: (model: string, tokens: string) => string
  hit: (percent: number) => string
  hTurn: string
  hSteps: string
  hRead: string
  hWrote: string
  hNew: string
  hHit: string
  none: string
  legendRead: string
  legendWrote: string
  legendNew: string
}

const en: Words = {
  name: 'English',
  cache: 'cache',
  srcOption: 'the ttl option',
  srcSetting: 'the promptCacheTtl setting',
  srcSubscription: 'Claude subscription default',
  srcCredits: 'usage credits default',
  srcDefault: 'default',
  srcObserved: (base, source) => `observed from request timing; ${source} said ${base}`,
  missModel: (from, to) => `model changed (${from} → ${to})`,
  missLapsed: ttl => `the ${ttl} cache had lapsed`,
  missPrefix: 'the prompt prefix changed (effort, tools, system prompt or CLAUDE.md)',
  disabled: 'prompt caching is off for this model (DISABLE_PROMPT_CACHING*)',
  cold: 'no request yet: the first one writes the cache',
  uncached: 'this request was not cached (prompt under the model minimum, or caching off)',
  expiredBig: tokens => `expired: the next message rewrites ${tokens} tokens. /compact first, or /clear if the task is done`,
  expiredSmall: tokens => `expired: only ${tokens} tokens to rebuild, just keep going`,
  soon: 'expires soon: any message refreshes it for free',
  miss: why => `cache missed: ${why}`,
  warm: 'warm: keep going',
  idleOffEnv: 'auto-compact is off (DISABLE_*COMPACT)',
  idleOffAuto: 'auto-compact is off (autoCompactEnabled)',
  idleOffSetting: 'turned off (idleCompaction: false)',
  idleNoFlag: 'rollout flag not found in ~/.claude.json',
  idleNotRolled: mode => `not rolled out to this account (mode ${mode})`,
  idleFrom: (tokens, source) => `from ${tokens} tokens (${source})`,
  idleNow: 'now',
  idleWill: 'left idle, Claude Code compacts it before the cache lapses',
  idleDoing: 'compacting while idle',
  idleTitle: 'idle compaction',
  idleOn: 'on',
  idleOff: 'off',
  idleAt: (percent, why) => `if nobody types, Claude Code compacts at ${percent}% of the 1h cache, ${why}`,
  idleNeeds1h: ttl => `needs the 1h cache; this session's is ${ttl}`,
  idleWaits: (min, now) => `waits for ${min} tokens; the prompt is ${now}`,
  idleArmed: why => `armed while the cache is warm, ${why}`,
  compacted: 'compacted',
  compactedIdle: 'compacted while idle',
  fromSummary: what => `${what}: the next message starts from the summary`,
  sizes: (before, after) => ` (${before} → ${after})`,
  secs: n => `${n}s`,
  expiresIn: (time, what) => `cache expires in ${time}: ${what}`,
  sendNow: 'send a message now',
  sendToKeep: tokens => `send a message to keep ${tokens} tokens warm`,
  command: 'Prompt-cache usage per turn, the time left before it lapses, and keep-warm settings (stop closes)',
  closed: 'cache table closed',
  status: (ttl, source, advice, command) => `${ttl} cache (${source}) · ${advice} · /${command} stop closes`,
  notSaved: why => `the setting was not saved: ${why}`,
  read: tokens => `read ${tokens}`,
  wrote: tokens => `wrote ${tokens}`,
  fresh: tokens => `new ${tokens}`,
  tokens: tokens => `${tokens} tok`,
  warmTabOff: 'keep-warm is off in this tab',
  warmCount: (n, max) => `keep-warm ${n} of ${max}`,
  warmWait: 'the cache expires soon: send any message so that keep-warm can work',
  warmStop: 'keep-warm failed: the cache will expire as usual',
  warmPrompt: 'Cache keep-warm. Reply at once with the single word "ok", without thinking it over. This request has no tools.',
  warmTitle: 'KEEP-WARM',
  rowAll: 'In all tabs',
  rowTab: 'In this tab',
  rowMax: 'In a row, at most',
  rowBefore: 'Time before expiry',
  rowMin: 'Conversations from',
  rowLang: 'Language',
  on: 'on',
  off: 'off',
  minutes: n => `${n} min`,
  thousands: n => `${n}k`,
  auto: name => `auto: ${name}`,
  close: 'close (Esc)',
  lifetime: (ttl, source) => `${ttl} lifetime (${source})`,
  request: (model, tokens) => `${model} · prompt ${tokens} tokens`,
  hit: percent => `${percent}% hit`,
  hTurn: 'turn',
  hSteps: 'steps',
  hRead: 'read',
  hWrote: 'wrote',
  hNew: 'new',
  hHit: 'hit',
  none: 'no requests yet',
  legendRead: 'read: served by the cache, cheap',
  legendWrote: 'wrote: written to the cache, costs more',
  legendNew: 'new: sent uncached',
}

const uk: Words = {
  name: 'Українська',
  cache: 'кеш',
  srcOption: 'налаштування ttl мода',
  srcSetting: 'налаштування promptCacheTtl',
  srcSubscription: 'звичайний термін на підписці Claude',
  srcCredits: 'звичайний термін при оплаті кредитами',
  srcDefault: 'типово',
  srcObserved: (base, source) => `визначено за часом запитів; за налаштуваннями було ${base} (${source})`,
  missModel: (from, to) => `змінилася модель (${from} → ${to})`,
  missLapsed: ttl => `кеш на ${ttl} уже сплив`,
  missPrefix: 'змінився початок запиту (рівень роздумів, інструменти, системний промпт або CLAUDE.md)',
  disabled: 'кеш для цієї моделі вимкнено (DISABLE_PROMPT_CACHING*)',
  cold: 'запитів ще не було: перший запит запише кеш',
  uncached: 'цей запит не потрапив у кеш (запит менший за мінімум моделі або кеш вимкнено)',
  expiredBig: tokens => `кеш сплив: наступне повідомлення заново запише ${tokens} токенів. Спершу /compact, а якщо завдання завершено — /clear`,
  expiredSmall: tokens => `кеш сплив, але розмова невелика (${tokens} токенів): просто продовжуйте`,
  soon: 'скоро спливе: будь-яке повідомлення безкоштовно його подовжить',
  miss: why => `кеш не спрацював: ${why}`,
  warm: 'кеш працює: продовжуйте',
  idleOffEnv: 'автостиснення вимкнено (DISABLE_*COMPACT)',
  idleOffAuto: 'автостиснення вимкнено (autoCompactEnabled)',
  idleOffSetting: 'вимкнено в налаштуваннях (idleCompaction: false)',
  idleNoFlag: 'у ~/.claude.json немає позначки, що функцію ввімкнено',
  idleNotRolled: mode => `для вашого акаунта функцію поки не ввімкнено (mode ${mode})`,
  idleFrom: (tokens, source) => `від ${tokens} токенів (${source})`,
  idleNow: 'зараз',
  idleWill: 'якщо не писати, Claude Code сам стисне розмову, перш ніж кеш спливе',
  idleDoing: 'стискає розмову, поки вас немає',
  idleTitle: 'стиснення без вас',
  idleOn: 'увімкнено',
  idleOff: 'вимкнено',
  idleAt: (percent, why) => `якщо ніхто не пише, Claude Code стисне розмову на ${percent}% терміну годинного кешу, ${why}`,
  idleNeeds1h: ttl => `потрібен кеш на 1h, а в цій сесії ${ttl}`,
  idleWaits: (min, now) => `чекає, доки розмова виросте до ${min} токенів; зараз ${now}`,
  idleArmed: why => `спрацює, поки кеш живий, ${why}`,
  compacted: 'розмову стиснуто',
  compactedIdle: 'розмову стиснуто, поки вас не було',
  fromSummary: what => `${what}: наступне повідомлення почнеться з короткого переказу`,
  sizes: (before, after) => ` (${before} → ${after})`,
  secs: n => `${n} с`,
  expiresIn: (time, what) => `кеш спливе через ${time}: ${what}`,
  sendNow: 'надішліть повідомлення зараз',
  sendToKeep: tokens => `надішліть повідомлення, щоб не втратити кеш на ${tokens} токенів`,
  command: 'Робота кешу по ходах, час до його завершення і налаштування прогріву (stop — закрити)',
  closed: 'таблицю кешу закрито',
  status: (ttl, source, advice, command) => `кеш на ${ttl} (${source}) · ${advice} · /${command} stop — закрити`,
  notSaved: why => `налаштування не збережено: ${why}`,
  read: tokens => `з кешу ${tokens}`,
  wrote: tokens => `записано ${tokens}`,
  fresh: tokens => `нове ${tokens}`,
  tokens: tokens => `${tokens} ток.`,
  warmTabOff: 'прогрів у цій вкладці вимкнено',
  warmCount: (n, max) => `прогрів ${n} з ${max}`,
  warmWait: 'кеш скоро спливе: щоб прогрів запрацював, напишіть будь-яке повідомлення',
  warmStop: 'прогріти кеш не вдалося: він спливе, як звичайно',
  warmPrompt: 'Прогрів кешу. Відповідай одразу одним словом «ок», не розмірковуючи. Інструментів у цього запиту немає.',
  warmTitle: 'ПРОГРІВ КЕШУ',
  rowAll: 'Прогрів усюди',
  rowTab: 'У цій вкладці',
  rowMax: 'Поспіль, не більше',
  rowBefore: 'Починати за',
  rowMin: 'Розмова від',
  rowLang: 'Мова',
  on: 'увімкнено',
  off: 'вимкнено',
  minutes: n => `${n} хв`,
  thousands: n => `${n} тис.`,
  auto: name => `авто: ${name}`,
  close: 'закрити (Esc)',
  lifetime: (ttl, source) => `термін життя ${ttl} (${source})`,
  request: (model, tokens) => `${model} · запит ${tokens} токенів`,
  hit: percent => `${percent}% з кешу`,
  hTurn: 'хід',
  hSteps: 'кроки',
  hRead: 'кеш',
  hWrote: 'запис',
  hNew: 'нове',
  hHit: 'частка',
  none: 'запитів ще не було',
  legendRead: 'кеш: узято з кешу — дешево',
  legendWrote: 'запис: записано в кеш заново — дорожче',
  legendNew: 'нове: надіслано без кешу',
}

const de: Words = {
  name: 'Deutsch',
  cache: 'Cache',
  srcOption: 'Mod-Einstellung ttl',
  srcSetting: 'Einstellung promptCacheTtl',
  srcSubscription: 'Standard im Claude-Abo',
  srcCredits: 'Standard bei Zahlung mit Guthaben',
  srcDefault: 'Standard',
  srcObserved: (base, source) => `aus den Anfragezeiten ermittelt; laut Einstellungen ${base} (${source})`,
  missModel: (from, to) => `Modell gewechselt (${from} → ${to})`,
  missLapsed: ttl => `der ${ttl}-Cache war abgelaufen`,
  missPrefix: 'der Anfang der Anfrage hat sich geändert (Denkaufwand, Werkzeuge, System-Prompt oder CLAUDE.md)',
  disabled: 'der Cache ist für dieses Modell ausgeschaltet (DISABLE_PROMPT_CACHING*)',
  cold: 'noch keine Anfrage: die erste schreibt den Cache',
  uncached: 'diese Anfrage kam nicht in den Cache (kleiner als das Minimum des Modells oder Cache ausgeschaltet)',
  expiredBig: tokens => `abgelaufen: die nächste Nachricht schreibt ${tokens} Tokens neu. Vorher /compact, oder /clear, wenn die Aufgabe fertig ist`,
  expiredSmall: tokens => `abgelaufen, aber das Gespräch ist klein (${tokens} Tokens): einfach weitermachen`,
  soon: 'läuft bald ab: jede Nachricht verlängert ihn kostenlos',
  miss: why => `Cache nicht genutzt: ${why}`,
  warm: 'Cache aktiv: einfach weitermachen',
  idleOffEnv: 'automatisches Komprimieren ist aus (DISABLE_*COMPACT)',
  idleOffAuto: 'automatisches Komprimieren ist aus (autoCompactEnabled)',
  idleOffSetting: 'in den Einstellungen ausgeschaltet (idleCompaction: false)',
  idleNoFlag: 'in ~/.claude.json steht nicht, dass die Funktion aktiv ist',
  idleNotRolled: mode => `für dieses Konto noch nicht freigeschaltet (mode ${mode})`,
  idleFrom: (tokens, source) => `ab ${tokens} Tokens (${source})`,
  idleNow: 'jetzt',
  idleWill: 'ohne neue Nachricht komprimiert Claude Code das Gespräch, bevor der Cache abläuft',
  idleDoing: 'komprimiert das Gespräch, während Sie weg sind',
  idleTitle: 'Komprimieren bei Abwesenheit',
  idleOn: 'ein',
  idleOff: 'aus',
  idleAt: (percent, why) => `schreibt niemand, komprimiert Claude Code bei ${percent}% des Stunden-Caches, ${why}`,
  idleNeeds1h: ttl => `braucht den 1h-Cache, diese Sitzung hat ${ttl}`,
  idleWaits: (min, now) => `wartet auf ${min} Tokens; jetzt sind es ${now}`,
  idleArmed: why => `bereit, solange der Cache lebt, ${why}`,
  compacted: 'Gespräch komprimiert',
  compactedIdle: 'Gespräch in Ihrer Abwesenheit komprimiert',
  fromSummary: what => `${what}: die nächste Nachricht beginnt mit der Zusammenfassung`,
  sizes: (before, after) => ` (${before} → ${after})`,
  secs: n => `${n} s`,
  expiresIn: (time, what) => `Cache läuft in ${time} ab: ${what}`,
  sendNow: 'jetzt eine Nachricht senden',
  sendToKeep: tokens => `eine Nachricht senden, um ${tokens} Tokens im Cache zu halten`,
  command: 'Cache-Nutzung pro Runde, Restzeit und Einstellungen zum Warmhalten (stop schließt)',
  closed: 'Cache-Tabelle geschlossen',
  status: (ttl, source, advice, command) => `${ttl}-Cache (${source}) · ${advice} · /${command} stop schließt`,
  notSaved: why => `Einstellung nicht gespeichert: ${why}`,
  read: tokens => `gelesen ${tokens}`,
  wrote: tokens => `geschrieben ${tokens}`,
  fresh: tokens => `neu ${tokens}`,
  tokens: tokens => `${tokens} Tok.`,
  warmTabOff: 'Warmhalten ist in diesem Tab aus',
  warmCount: (n, max) => `Warmhalten ${n} von ${max}`,
  warmWait: 'der Cache läuft bald ab: senden Sie eine Nachricht, damit das Warmhalten funktioniert',
  warmStop: 'Warmhalten fehlgeschlagen: der Cache läuft wie üblich ab',
  warmPrompt: 'Cache warmhalten. Antworte sofort mit dem einen Wort „ok“, ohne nachzudenken. Diese Anfrage hat keine Werkzeuge.',
  warmTitle: 'CACHE WARMHALTEN',
  rowAll: 'In allen Tabs',
  rowTab: 'In diesem Tab',
  rowMax: 'Höchstens in Folge',
  rowBefore: 'Zeit vor Ablauf',
  rowMin: 'Gespräche ab',
  rowLang: 'Sprache',
  on: 'ein',
  off: 'aus',
  minutes: n => `${n} Min.`,
  thousands: n => `${n} Tsd.`,
  auto: name => `automatisch: ${name}`,
  close: 'schließen (Esc)',
  lifetime: (ttl, source) => `Lebensdauer ${ttl} (${source})`,
  request: (model, tokens) => `${model} · Anfrage ${tokens} Tokens`,
  hit: percent => `${percent}% aus dem Cache`,
  hTurn: 'Runde',
  hSteps: 'Schritte',
  hRead: 'gelesen',
  hWrote: 'geschr.',
  hNew: 'neu',
  hHit: 'Anteil',
  none: 'noch keine Anfragen',
  legendRead: 'gelesen: aus dem Cache, günstig',
  legendWrote: 'geschr.: neu in den Cache geschrieben, teurer',
  legendNew: 'neu: ohne Cache gesendet',
}

const ru: Words = {
  name: 'Русский',
  cache: 'кэш',
  srcOption: 'настройка ttl мода',
  srcSetting: 'настройка promptCacheTtl',
  srcSubscription: 'обычный срок на подписке Claude',
  srcCredits: 'обычный срок при оплате кредитами',
  srcDefault: 'по умолчанию',
  srcObserved: (base, source) => `определено по времени запросов; по настройкам было ${base} (${source})`,
  missModel: (from, to) => `сменилась модель (${from} → ${to})`,
  missLapsed: ttl => `кэш на ${ttl} уже истёк`,
  missPrefix: 'изменилось начало запроса (уровень размышления, инструменты, системный промпт или CLAUDE.md)',
  disabled: 'кэш для этой модели выключен (DISABLE_PROMPT_CACHING*)',
  cold: 'запросов ещё не было: первый запрос запишет кэш',
  uncached: 'этот запрос не попал в кэш (запрос меньше минимума модели или кэш выключен)',
  expiredBig: tokens => `кэш истёк: следующее сообщение заново запишет ${tokens} токенов. Сначала /compact, а если задача закончена — /clear`,
  expiredSmall: tokens => `кэш истёк, но разговор небольшой (${tokens} токенов): просто продолжайте`,
  soon: 'скоро истечёт: любое сообщение бесплатно продлит его',
  miss: why => `кэш не сработал: ${why}`,
  warm: 'кэш работает: продолжайте',
  idleOffEnv: 'автосжатие выключено (DISABLE_*COMPACT)',
  idleOffAuto: 'автосжатие выключено (autoCompactEnabled)',
  idleOffSetting: 'выключено в настройках (idleCompaction: false)',
  idleNoFlag: 'в ~/.claude.json нет отметки, что функция включена',
  idleNotRolled: mode => `для вашего аккаунта функция пока не включена (mode ${mode})`,
  idleFrom: (tokens, source) => `от ${tokens} токенов (${source})`,
  idleNow: 'сейчас',
  idleWill: 'если не писать, Claude Code сам сожмёт разговор до истечения кэша',
  idleDoing: 'сжимает разговор, пока вас нет',
  idleTitle: 'сжатие без вас',
  idleOn: 'включено',
  idleOff: 'выключено',
  idleAt: (percent, why) => `если никто не пишет, Claude Code сожмёт разговор на ${percent}% срока часового кэша, ${why}`,
  idleNeeds1h: ttl => `нужен кэш на 1h, а в этой сессии ${ttl}`,
  idleWaits: (min, now) => `ждёт, пока разговор вырастет до ${min} токенов; сейчас ${now}`,
  idleArmed: why => `сработает, пока кэш жив, ${why}`,
  compacted: 'разговор сжат',
  compactedIdle: 'разговор сжат, пока вас не было',
  fromSummary: what => `${what}: следующее сообщение начнётся с краткого пересказа`,
  sizes: (before, after) => ` (${before} → ${after})`,
  secs: n => `${n} с`,
  expiresIn: (time, what) => `кэш истечёт через ${time}: ${what}`,
  sendNow: 'отправьте сообщение сейчас',
  sendToKeep: tokens => `отправьте сообщение, чтобы не потерять кэш на ${tokens} токенов`,
  command: 'Работа кэша по ходам, время до его истечения и настройки прогрева (stop — закрыть)',
  closed: 'таблица кэша закрыта',
  status: (ttl, source, advice, command) => `кэш на ${ttl} (${source}) · ${advice} · /${command} stop — закрыть`,
  notSaved: why => `настройка не сохранилась: ${why}`,
  read: tokens => `из кэша ${tokens}`,
  wrote: tokens => `записано ${tokens}`,
  fresh: tokens => `новое ${tokens}`,
  tokens: tokens => `${tokens} ток.`,
  warmTabOff: 'прогрев в этой вкладке выключен',
  warmCount: (n, max) => `прогрев ${n} из ${max}`,
  warmWait: 'кэш скоро истечёт: чтобы прогрев заработал, напишите любое сообщение',
  warmStop: 'прогрев кэша не удался: кэш истечёт как обычно',
  warmPrompt: 'Прогрев кэша. Ответь сразу одним словом «ок», не раздумывая. Инструментов у этого запроса нет.',
  warmTitle: 'ПРОГРЕВ КЭША',
  rowAll: 'Прогрев везде',
  rowTab: 'В этой вкладке',
  rowMax: 'Подряд, не больше',
  rowBefore: 'Начинать за',
  rowMin: 'Разговор от',
  rowLang: 'Язык',
  on: 'включён',
  off: 'выключен',
  minutes: n => `${n} мин`,
  thousands: n => `${n} тыс.`,
  auto: name => `авто: ${name}`,
  close: 'закрыть (Esc)',
  lifetime: (ttl, source) => `срок жизни ${ttl} (${source})`,
  request: (model, tokens) => `${model} · запрос ${tokens} токенов`,
  hit: percent => `${percent}% из кэша`,
  hTurn: 'ход',
  hSteps: 'шаги',
  hRead: 'кэш',
  hWrote: 'запись',
  hNew: 'новое',
  hHit: 'доля',
  none: 'запросов ещё не было',
  legendRead: 'кэш: взято из кэша — дёшево',
  legendWrote: 'запись: записано в кэш заново — дороже',
  legendNew: 'новое: отправлено без кэша',
}

export const WORDS: Record<Lang, Words> = { en, uk, de, ru }

/** The order the language button goes through. */
export const LANG_OPTIONS: readonly LangOption[] = ['auto', 'en', 'uk', 'de', 'ru']

export function asLangOption(v: unknown): LangOption {
  return LANG_OPTIONS.find(o => o === v) ?? 'auto'
}

export function nextLang(v: LangOption): LangOption {
  return LANG_OPTIONS[(LANG_OPTIONS.indexOf(v) + 1) % LANG_OPTIONS.length] ?? 'auto'
}

/** Claude Code's `language` setting is free text: "Ukrainian", "українська", "uk", "de-DE"... */
export function langOf(setting: unknown): Lang {
  const s = typeof setting === 'string' ? setting.trim().toLowerCase() : ''
  if (/^(ukrain|украин|україн|uk\b|ua\b)/.test(s)) return 'uk'
  if (/^(russ|русск|рос|ru\b)/.test(s)) return 'ru'
  if (/^(german|deutsch|немец|німец|de\b)/.test(s)) return 'de'
  return 'en'
}

let current: Lang = 'en'

export function setLang(lang: Lang): void {
  current = lang
}

/** The words of the language in use. */
export const tr = (): Words => WORDS[current]

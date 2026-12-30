import { expect, test } from 'claude-code/testing'
import { asLangOption, langOf, nextLang, WORDS } from './lang.ts'

const PANE = {
  plugin: 'prompt-cache-control', component: 'Pane', requestId: 'cache', surface: 'terminal',
  props: { title: 'cache', isFocused: true, bodyColumns: 60, placement: 'dock', scroll: { offset: 0, bodyRows: 40 }, view: {} },
} as const

test('language: follows the Claude Code setting, English when unknown', async () => {
  for (const s of ['Ukrainian', 'українська', 'украинский', 'uk', 'uk-UA']) expect(langOf(s)).toBe('uk')
  for (const s of ['Russian', 'русский', 'ru']) expect(langOf(s)).toBe('ru')
  for (const s of ['German', 'Deutsch', 'de', 'de-DE']) expect(langOf(s)).toBe('de')
  for (const s of ['English', 'French', 'Danish', '', undefined, 5]) expect(langOf(s)).toBe('en')
  expect(asLangOption('fr')).toBe('auto')
  expect(nextLang('auto')).toBe('en')
  expect(nextLang('ru')).toBe('auto')
})

test('language: setting names fit their column', async () => {
  for (const w of Object.values(WORDS)) {
    for (const label of [w.rowAll, w.rowTab, w.rowMax, w.rowBefore, w.rowMin, w.rowLang]) expect(label.length <= 19).toBe(true)
    for (const value of [w.minutes(1.5), w.minutes(15), w.thousands(300)]) expect(value.length <= 9).toBe(true)
  }
})

test('language: the button goes through every language and the pane follows', async ($, on) => {
  const sets: unknown[] = []
  on('config.set', (_, e) => { sets.push(e.value); return { value: e.value } })
  on('session.id', () => ({ value: 's1' }))
  const ui = await $.ui.mount(PANE)
  for (const lang of ['en', 'uk', 'de', 'ru'] as const) {
    await ui.press({ key: 'language' })
    expect((await ui.find({ type: 'Text', text: WORDS[lang].warmTitle }))?.text).toBe(WORDS[lang].warmTitle)
    expect((await ui.find({ type: 'Text', text: WORDS[lang].rowMax }))?.text).toBe(WORDS[lang].rowMax)
    expect((await ui.find({ type: 'Text', text: WORDS[lang].idleNoFlag }))?.text).toBe(WORDS[lang].idleNoFlag)
    expect((await ui.find({ type: 'Text', text: WORDS[lang].lifetime('5m', WORDS[lang].srcDefault) }))?.text).toBe(WORDS[lang].lifetime('5m', WORDS[lang].srcDefault))
  }
  await ui.press({ key: 'language' })
  expect(sets).toEqual(['en', 'uk', 'de', 'ru', 'auto'])
  await ui.unmount()
})

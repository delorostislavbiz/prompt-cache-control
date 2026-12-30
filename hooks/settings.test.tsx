import { expect, test } from 'claude-code/testing'

const PANE = {
  plugin: 'prompt-cache-control', component: 'Pane', requestId: 'cache', surface: 'terminal',
  props: { title: 'cache', isFocused: true, bodyColumns: 60, placement: 'dock', scroll: { offset: 0, bodyRows: 40 }, view: {} },
} as const

test('/cache: the buttons change the settings, the tab switches off on its own', async ($, on) => {
  const sets: unknown[] = []
  on('config.set', (_, e) => { sets.push([e.key, e.value]); return { value: e.value } })
  on('session.id', () => ({ value: 's1' }))
  const ui = await $.ui.mount(PANE)
  expect((await ui.find({ type: 'Text', text: /^16$/ }))?.text).toBe('16')
  await ui.press({ key: 'warmMax:+' })
  await ui.press({ key: 'warmMinTokens:-' })
  await ui.press({ key: 'warmBeforeSeconds:-' })
  await ui.press({ key: 'tab' })
  await ui.press({ key: 'warm' })
  expect(sets).toEqual([
    ['prompt-cache-control.warmMax', 20],
    ['prompt-cache-control.warmMinTokens', 50000],
    ['prompt-cache-control.warmBeforeSeconds', 180],
    ['prompt-cache-control.warm', false],
  ])
  expect((await ui.find({ type: 'Text', text: /^20$/ }))?.text).toBe('20')
  await ui.unmount()
})

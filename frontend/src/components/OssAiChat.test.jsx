// @vitest-environment happy-dom
// The chat sheet, with a fake AI and the real tools on the real store: what the person sees and
// taps (confirm card, Apply / Edit / Cancel, Undo, a chart answer, "Get AI Engine") and what lands
// in their data.
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import OssAiChat from './OssAiChat.jsx'
import OssAiLayer from './OssAiLayer.jsx'
import Modals from './Modals.jsx'
import { DEF, useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'

vi.mock('../lib/api.js', async importOriginal => ({ ...await importOriginal(), api: vi.fn(() => Promise.resolve({})), beacon: vi.fn() }))
globalThis.IS_REACT_ACT_ENVIRONMENT = true
let host, root, original

const flush = () => act(async () => { await new Promise(r => setTimeout(r, 0)) })
const ai = (status, ...answers) => ({
  status: vi.fn(async () => status),
  generate: vi.fn(async () => ({ text: JSON.stringify(answers.shift()), engine: 'apple', ms: 1 })),
  openEngine: vi.fn(async () => {}),
})
const ON = { available: true, engine: 'apple', shared: false }
const mount = async el => { await act(async () => root.render(el)); await flush() }
const type = async text => {
  const ta = host.querySelector('textarea')
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(ta, text)
    ta.dispatchEvent(new Event('input', { bubbles: true }))
  })
}
const send = async text => { await type(text); await act(async () => host.querySelector('.send').click()); await flush() }
const btn = label => [...host.querySelectorAll('button')].find(b => b.textContent.trim() === label)
const S = () => useStore.getState().S

beforeEach(() => {
  original = useStore.getState()
  window.location.hash = '#/home'
  const s = structuredClone(DEF)
  s.weighIn = false
  useStore.setState({ S: s, user: null, ready: true })
  useUI.setState({ sheets: [] })
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})
afterEach(() => { act(() => root.unmount()); host.remove(); useStore.setState(original) })

it('without an AI engine: one plain line and a Get AI Engine button, no message box', async () => {
  const a = ai({ available: false, engine: 'none', shared: false })
  await mount(<OssAiChat close={() => {}} ai={a} />)
  expect(host.querySelector('.oss-ai-unavail p').textContent).toMatch(/Install AI Engine/)
  expect(host.querySelector('textarea')).toBeNull()
  await act(async () => btn('Get AI Engine').click())
  expect(a.openEngine).toHaveBeenCalledTimes(1)
})

it('a logged set: confirm card -> Apply writes it to the data -> Undo takes it out', async () => {
  const a = ai(ON, { reply: 'Logging bench.', actions: [{ name: 'log_set', args: { exercise: 'barbell bench press', weight: 60, reps: 8 } }] })
  await mount(<OssAiChat close={() => {}} ai={a} />)
  await send('bench 60 for 8')
  expect(host.querySelector('.msg.user .bub').textContent).toBe('bench 60 for 8')
  const card = host.querySelector('.oss-ai-card')
  expect(card.dataset.state).toBe('pending')
  expect(card.querySelector('.oss-ai-say').textContent).toBe('Log barbell bench press: 60 x 8 reps')
  expect([...card.querySelectorAll('button')].map(b => b.textContent.trim())).toEqual(['Apply', 'Edit', 'Cancel'])
  expect(S().workouts).toHaveLength(0)
  await act(async () => btn('Apply').click())
  expect(S().workouts[0].entries[0].sets[0]).toMatchObject({ w: 60, r: 8, done: true })
  expect(host.querySelector('.oss-ai-card').dataset.state).toBe('applied')
  await act(async () => btn('Undo').click())
  expect(S().workouts).toHaveLength(0)
  expect(host.querySelector('.oss-ai-card').dataset.state).toBe('undone')
})

it('Edit opens the card\'s fields; Save changes what Apply will do', async () => {
  const a = ai(ON, { reply: '', actions: [{ name: 'log_body_weight', args: { kg: 80 } }] })
  await mount(<OssAiChat close={() => {}} ai={a} />)
  await send('I weigh 80')
  await act(async () => btn('Edit').click())
  const kg = host.querySelector('.oss-ai-form input[type=number]')
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(kg, '79.5')
    kg.dispatchEvent(new Event('input', { bubbles: true }))
  })
  await act(async () => btn('Save').click())
  expect(host.querySelector('.oss-ai-say').textContent).toBe('Log body weight 79.5 kg')
  await act(async () => btn('Apply').click())
  expect(S().bodyweight[0].w).toBe(79.5)
})

it('Cancel leaves the data alone', async () => {
  const a = ai(ON, { reply: '', actions: [{ name: 'log_body_weight', args: { kg: 80 } }] })
  await mount(<OssAiChat close={() => {}} ai={a} />)
  await send('80')
  await act(async () => btn('Cancel').click())
  expect(host.querySelector('.oss-ai-card').dataset.state).toBe('cancelled')
  expect(S().bodyweight).toHaveLength(0)
})

it('a progress question draws a chart and stat cards in the chat, with no confirm card', async () => {
  const s = structuredClone(DEF)
  s.workouts = [[20, 60], [10, 65], [2, 70]].map(([ago, w], i) => {
    const d = new Date(); d.setDate(d.getDate() - ago)
    const iso = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0')
    return { id: 'w' + i, d: iso, start: d.getTime(), end: d.getTime() + 3600000, entries: [{ id: '0025', sets: [{ w, r: 5, done: true }] }] }
  })
  useStore.setState({ S: s })
  const a = ai(ON, { reply: 'Going up.', actions: [{ name: 'show_progress', args: { exercise: '0025', days: 90 } }] })
  await mount(<OssAiChat close={() => {}} ai={a} />)
  await send('how has it been going?')
  expect(host.querySelector('.oss-ai-card')).toBeNull()
  const viz = host.querySelector('.oss-ai-viz[data-kind="progress"]')
  expect(viz.querySelector('svg')).toBeTruthy()
  expect(viz.textContent).toMatch(/Estimated 1RM/)
  expect(viz.querySelectorAll('.oss-ai-stat')).toHaveLength(3)
})

it('an activity question shows stat cards and a bar per week', async () => {
  const a = ai(ON, { reply: '', actions: [{ name: 'show_activity', args: { days: 30 } }] })
  await mount(<OssAiChat close={() => {}} ai={a} />)
  await send('how often did I train?')
  const viz = host.querySelector('.oss-ai-viz[data-kind="activity"]')
  expect(viz.querySelectorAll('.oss-ai-stat')).toHaveLength(3)
  expect(viz.querySelectorAll('.sbar-row').length).toBeGreaterThanOrEqual(4)
})

it('an answer that is not JSON shows one plain error line', async () => {
  const a = { status: async () => ON, generate: vi.fn(async () => ({ text: 'no json here', engine: 'apple', ms: 1 })), openEngine: vi.fn() }
  await mount(<OssAiChat close={() => {}} ai={a} />)
  await send('hello')
  expect(host.querySelector('.bub.err').textContent).toMatch(/could not be read/)
})

it('the screen the person is on goes to the model as context', async () => {
  window.location.hash = '#/stats'
  const a = ai(ON, { reply: 'ok', actions: [] })
  await mount(<OssAiChat close={() => {}} ai={a} />)
  await send('hi')
  expect(a.generate.mock.calls[0][0].system).toMatch(/Screen: Stats, no workout running, weights in kg/)
})

it('the Ask button opens the chat sheet, and steps aside while a sheet is open', async () => {
  await mount(<><OssAiLayer pathname="/home" /><Modals /></>)
  const ask = host.querySelector('#oss-ai-ask')
  expect(ask.getAttribute('aria-label')).toBe('Ask Gym')
  await act(async () => ask.click())
  await flush()
  expect(useUI.getState().sheets).toHaveLength(1)
  expect(host.querySelector('#oss-ai-ask')).toBeNull()
  expect(host.querySelector('.sheet .oss-ai')).toBeTruthy()
})

it('the Ask button hides while a timed set counts down', async () => {
  useUI.setState({ work: { left: 30, total: 30, endsAt: Date.now() + 30000 } })
  await mount(<OssAiLayer pathname="/workout" />)
  expect(host.querySelector('#oss-ai-ask')).toBeNull()
  useUI.setState({ work: null })
})

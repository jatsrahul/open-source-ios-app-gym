// @vitest-environment happy-dom
// The "Ask" button belongs to the Open Source App Store's phone build only (lib/oss-ai-env.js):
// the web app, the server build and a phone build made without the store feed never show it.
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ossAiEnabled } from './lib/oss-ai-env.js'

vi.mock('./lib/sound.js', () => ({ prepareAudio: vi.fn(),
  setPlayOnSilent: vi.fn(), setVibrate: vi.fn(), setAlarmBuzzer: vi.fn(),
  beep: vi.fn(), chime: vi.fn(), vibrate: vi.fn(), alertBuzz: vi.fn(), unlock: vi.fn(),
}))
vi.mock('./lib/api.js', async importOriginal => ({
  ...await importOriginal(), api: vi.fn(() => Promise.resolve({})), beacon: vi.fn(),
}))
globalThis.IS_REACT_ACT_ENVIRONMENT = true

describe('which builds get the AI chat', () => {
  it.each([
    [{ VITE_MOBILE: '1', VITE_OSS_STORE_SOURCE: 'https://x/source.json' }, true],
    [{ VITE_MOBILE: '1' }, false],                                   // a phone build with no store feed (upstream's)
    [{ VITE_OSS_STORE_SOURCE: 'https://x/source.json' }, false],     // not the phone build
    [{}, false],
    [undefined, false],
  ])('%j -> %s', (env, on) => expect(ossAiEnabled(env)).toBe(on))
})

let host, root
const mountApp = async (waitMs = 1500) => {
  const { default: App } = await import('./App.jsx')
  const { DEF, useStore } = await import('./store/useStore.js')
  const { useUI } = await import('./store/useUI.js')
  const S = structuredClone(DEF)
  S.sound = false
  useStore.setState({ S, user: null, ready: true, boot: vi.fn(), needsMobileOnboarding: false, permSteps: false })
  useUI.setState({ sheets: [], work: null, timer: null })
  await act(async () => root.render(<App />))
  // The button's chunk is a lazy import: give it time to arrive (or, in a build without it, to not).
  for (let i = 0; i < waitMs / 100 && !document.querySelector('#oss-ai-ask'); i++) await act(async () => { await new Promise(r => setTimeout(r, 100)) })
}

beforeEach(() => {
  vi.resetModules()
  localStorage.setItem('gym_guest', '1')
  window.location.hash = '#/home'
  window.scrollTo = vi.fn()
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})
afterEach(() => { act(() => root.unmount()); host.remove(); localStorage.clear(); vi.unstubAllEnvs() })

describe('the Ask button in the app', { timeout: 60000 }, () => {
  it('is not there in the web / server build', async () => {
    await mountApp()
    expect(host.querySelector('#app')).toBeTruthy()
    expect(document.querySelector('#oss-ai-ask')).toBeNull()
  })

  it('is not there in a phone build made without the store feed', async () => {
    vi.stubEnv('VITE_MOBILE', '1')
    await mountApp()
    expect(host.querySelector('#app')).toBeTruthy()
    expect(document.querySelector('#oss-ai-ask')).toBeNull()
  })

  it('is there in the store\'s phone build', async () => {
    vi.stubEnv('VITE_MOBILE', '1')
    vi.stubEnv('VITE_OSS_STORE_SOURCE', 'https://example.test/source.json')
    await mountApp(15000)
    expect(host.querySelector('#app')).toBeTruthy()
    expect(document.querySelector('#oss-ai-ask')).toBeTruthy()
  })
})

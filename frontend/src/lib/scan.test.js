import { describe, it, expect } from 'vitest'
import { scanCode, importCodeFromImage, webScanner } from './scan.js'

// In the test environment VITE_MOBILE is unset, so MOBILE is false — the same as a web build.
// There is no native scanner in any build (no ML Kit); the view opens the in-app camera sheet.
// The decoder has its own round-trip test in scan-web.test.js.

describe('scan off mobile', () => {
  it('scanCode rejects — the native scanner is app-only', async () => {
    await expect(scanCode()).rejects.toThrow(/only available in the app/)
  })

  it('importCodeFromImage takes the browser path and is a no-op without a file', async () => {
    expect(await importCodeFromImage(null)).toBeNull()
  })

  it('scans with the in-app camera sheet, in every build', async () => {
    expect(await webScanner()).toBe(true)
  })
})

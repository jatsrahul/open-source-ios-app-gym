// @oss/ai: JS-only stub of the OssAI plugin (Open Source App Store, AI contract v1, section 3).
//
// Every method answers "no AI here", which is exactly what the web build, the tests and a phone
// without AI Engine must see. The native plugin replaces this package at integration; the apps
// code only against the section 3 API below and never look at which one they got.
const UNAVAILABLE = 'AI Engine is not installed on this device.'
const reject = what => Promise.reject(new Error(`OssAI.${what}: ${UNAVAILABLE}`))

export const OssAI = {
  /** { available, engine: 'apple' | 'gguf' | 'none', modelId?, modelName?, appleState?, reason?, shared, sharedDir? } */
  status: () => Promise.resolve({ available: false, engine: 'none', reason: UNAVAILABLE, shared: false }),
  /** ({ system, prompt, maxTokens?, temperature? }) => { text, engine, ms } */
  generate: () => reject('generate'),
  /** ({ base64 }) => { text } (Apple Vision) */
  ocr: () => reject('ocr'),
  /** Opens AI Engine (ossaiengine://); the native plugin falls back to the store page. */
  openEngine: () => {
    try { if (typeof window !== 'undefined' && window.open) window.open('ossaiengine://', '_blank', 'noopener') } catch { /* no way to open it here */ }
    return Promise.resolve()
  },
  // AI Engine only (apps never call these)
  listInstalled: () => Promise.resolve({ models: [] }),
  download: () => reject('download'),
  cancelDownload: () => Promise.resolve(),
  activate: () => reject('activate'),
  remove: () => reject('remove'),
  getPrefs: () => Promise.resolve({ mode: 'auto' }),
  setPrefs: () => Promise.resolve(),
  deviceInfo: () => Promise.resolve({ ramGB: 0, freeDiskGB: 0, iosVersion: '', model: '' }),
  addListener: () => Promise.resolve({ remove: () => Promise.resolve() }),
}

export default OssAI

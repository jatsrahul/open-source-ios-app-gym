// Capturing a gym check-in code (see views/CheckIn.jsx). Three ways in:
//   1. type it            — no plugin, handled entirely in the view
//   2. import a photo      — importCodeFromImage(file): decode a picture the user already has
//   3. scan with camera    — the view opens components/CameraScan.jsx (the in-app camera sheet)
//
// Everything is decoded on the phone by lib/scan-web.js (BarcodeDetector where the WebView has
// one, jsQR and lib/barcode.js otherwise). This fork has no native scanner plugin: Google's ML Kit
// is left out of every build, so nothing about a scan leaves the phone.
//
// What comes back is a normalized { value, fmt } (or null when the user cancels / nothing was
// found). `value` is the code's machine-readable content; `fmt` is a lower-cased symbology token
// matching lib/qr.js's normalizeFmt. The caller checks canRenderFmt(fmt) before saving — we can
// read many barcode kinds but only redraw QR and a few 1D ones, so any other code is reported and
// refused there, not silently stored.

/** True where scanning goes through the in-app camera sheet: every build of this fork. */
export async function webScanner() {
  return true
}

/** scanCode() threw this: there is no native scanner; scan with CameraScan instead. */
export const MODULE_MISSING = 'module-missing'

// Kept for callers that try a native scanner first: there is none, so they fall back to the
// in-app camera sheet. Off the phone it says so, as before.
export async function scanCode() {
  const { MOBILE } = await import('./mobile.js')
  if (!MOBILE) throw new Error('Scanning is only available in the app')
  throw new Error(MODULE_MISSING)
}

// Decode a barcode out of an image the user picked, on the phone. Returns the first barcode, or
// null if none was found.
export async function importCodeFromImage(file) {
  if (!file) return null
  return (await import('./scan-web.js')).importCodeFromImageWeb(file)
}

// Open Source App Store build (this fork's sideloaded iPhone app): checks the store's feed for a
// newer version of this app and hands the update to SideStore or LiveContainer.
//
// Only a build made with VITE_OSS_STORE_SOURCE does anything here; every other build (the web
// app, upstream openGym's store apps) folds this away to nothing. One small JSON file is read once
// per app start. No data from the phone is ever sent: the training log stays on the device.
import { compareSemver } from './update.js'

const ENV = import.meta.env || {}
export const STORE_SOURCE = ENV.VITE_OSS_STORE_SOURCE || ''
export const STORE_BUNDLE_ID = ENV.VITE_OSS_BUNDLE_ID || ''
export const STORE_PAGE = ENV.VITE_OSS_STORE_PAGE || ''

/** The newest version of `bundleId` in an AltStore/SideStore source feed, or null. */
export function latestFromFeed(feed, bundleId) {
  const app = (feed && Array.isArray(feed.apps) ? feed.apps : []).find(a => a && a.bundleIdentifier === bundleId)
  if (!app) return null
  const v = (Array.isArray(app.versions) && app.versions[0]) ||
    (app.version ? { version: app.version, downloadURL: app.downloadURL, localizedDescription: app.versionDescription } : null)
  if (!v || !v.version) return null
  return { version: String(v.version), notes: v.localizedDescription || '', ipa: v.downloadURL || null }
}

/** Where an update can be installed from. Apps install only inside LiveContainer (with the .ipa);
 *  the store page is the fallback. `sidestore` is kept for older callers and is not offered. */
export function updateLinks(ipa, page = STORE_PAGE) {
  return {
    sidestore: 'sidestore://',
    livecontainer: ipa ? 'livecontainer://install?url=' + encodeURIComponent(ipa) : null,
    ipa: ipa || null,
    page: page || null
  }
}

/** Resolves to { version, notes, ipa, links } when the store has a newer version, else null. */
export async function checkStore(current, fetchImpl) {
  if (!STORE_SOURCE || !STORE_BUNDLE_ID) return null
  const running = current || (typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '0.0.0')
  const get = fetchImpl || fetch
  const url = STORE_SOURCE + (STORE_SOURCE.includes('?') ? '&' : '?') + 't=' + Date.now()
  const res = await get(url, { cache: 'no-store' })
  if (!res || !res.ok) return null
  const latest = latestFromFeed(await res.json(), STORE_BUNDLE_ID)
  if (!latest || compareSemver(latest.version, running) <= 0) return null
  return { ...latest, links: updateLinks(latest.ipa) }
}

import { useEffect, useState } from 'react'
import { checkStore, STORE_SOURCE } from '../lib/oss-store.js'
import { t } from '../lib/i18n.js'

// Open Source App Store build only (lib/oss-store.js): when the store has a newer version, a card
// under the status bar offers it. "Update" opens SideStore, which installs it over this copy and
// keeps every workout; "LiveContainer" hands the new .ipa to LiveContainer for a copy kept there.
// "Later" hides the card until the next version comes out. Never over a running workout.
const DISMISS_KEY = 'oss-store-dismissed-version'

const readDismissed = () => { try { return localStorage.getItem(DISMISS_KEY) } catch { return null } }
const writeDismissed = v => { try { localStorage.setItem(DISMISS_KEY, v) } catch { /* storage full or off */ } }
const openOut = url => { if (url) window.open(url, '_blank', 'noopener') }

export default function StoreUpdateBanner({ hidden }) {
  const [update, setUpdate] = useState(null)
  useEffect(() => {
    if (!STORE_SOURCE) return
    let gone = false
    checkStore().then(u => {
      if (!gone && u && readDismissed() !== u.version) setUpdate(u)
    }, () => { /* offline or the store is down: nothing to say */ })
    return () => { gone = true }
  }, [])
  if (!update || hidden) return null
  const later = () => { writeDismissed(update.version); setUpdate(null) }
  const btn = {
    border: 0, borderRadius: 999, padding: '7px 14px', font: 'inherit', fontWeight: 600,
    fontSize: 'var(--fs-subhead, 15px)', cursor: 'pointer'
  }
  return (
    <div role="status" aria-live="polite" style={{
      position: 'fixed', left: 12, right: 12, top: 'calc(var(--sat, 0px) + 8px)', zIndex: 900,
      background: 'var(--surface-raised, #1c1f26)', color: 'var(--label, #fff)',
      border: '1px solid var(--hair, rgba(255,255,255,.12))', borderRadius: 16,
      padding: '12px 14px', boxShadow: '0 8px 28px rgba(0,0,0,.35)'
    }}>
      <div style={{ fontWeight: 700 }}>{t('Update available')}: {update.version}</div>
      <div style={{ fontSize: 'var(--fs-footnote, 13px)', opacity: 0.8, marginTop: 2 }}>
        {t('Installing it keeps all your workouts on this phone.')}
      </div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 10 }}>
        <button type="button" style={{ ...btn, background: 'var(--acc, #3b82f6)', color: 'var(--on-acc, #fff)' }}
          onClick={() => openOut(update.links.sidestore)}>{t('Update')}</button>
        {update.links.livecontainer && <button type="button"
          style={{ ...btn, background: 'var(--surface-3, rgba(255,255,255,.1))', color: 'inherit' }}
          onClick={() => openOut(update.links.livecontainer)}>LiveContainer</button>}
        <button type="button" style={{ ...btn, background: 'transparent', color: 'inherit', opacity: 0.75 }}
          onClick={later}>{t('Later')}</button>
      </div>
    </div>
  )
}

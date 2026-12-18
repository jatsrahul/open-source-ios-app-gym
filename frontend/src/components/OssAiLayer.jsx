import { useUI } from '../store/useUI.js'
import { t } from '../lib/i18n.js'
import OssAiChat from './OssAiChat.jsx'
import Icon from './Icon.jsx'
import '../oss-ai.css'

// Open Source App Store build only (lib/oss-ai-env.js; mounted in App.jsx): a small "Ask" button on
// every screen that opens the on-device AI chat (OssAiChat.jsx), aware of the screen and the
// workout in front of the person. It steps aside while a sheet is open (the chat itself is one)
// and during a timed set's countdown, and sits above the tab bar and the rest bar.
export default function OssAiLayer({ pathname }) {
  const sheetOpen = useUI(s => s.sheets.length > 0)
  const working = useUI(s => !!s.work)
  if (sheetOpen || working) return null
  const open = () => useUI.getState().openSheet(close => <OssAiChat close={close} pathname={pathname} />)
  return <button type="button" id="oss-ai-ask" onClick={open} aria-label={t('Ask Gym')}><Icon name="sparkles" />{t('Ask')}</button>
}

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { OssAI } from '@oss/ai'
import { useStore } from '../store/useStore.js'
import { t } from '../lib/i18n.js'
import { useSheetKeyboard } from '../lib/use-sheet-keyboard.js'
import { createChat } from '../lib/oss-ai-chat.js'
import { GYM_TOOLS, runAction } from '../lib/oss-ai-tools.js'
import { screenContext } from '../lib/oss-ai-context.js'
import ChatInput from './ChatInput.jsx'
import OssAiView from './OssAiCharts.jsx'
import Icon from './Icon.jsx'

// The chat sheet of the on-device AI (Open Source App Store build). It asks the model through
// oss-ai-core (lib/oss-ai-chat.js), shows what the model proposes as a card (Apply / Edit / Cancel),
// applies it through the app's own data layer (lib/oss-ai-tools.js), and keeps an Undo for the
// last change. Without an AI engine on the phone it says so in one line and offers "Get AI Engine".

// The screen now (the hash router's path), not the one the sheet opened on: a start navigates on.
const hashPath = () => String(globalThis.location?.hash || '').replace(/^#/, '').split('?')[0]

const SUGGESTIONS = [
  'Log bench press 60 kg for 8 reps',
  'How has my bench press been going?',
  'How many times did I train this month?',
]

// A card's own arguments as a small form: one field per parameter (a list as JSON).
function EditForm({ tool, action, onSave, onCancel }) {
  const [vals, setVals] = useState(() => Object.fromEntries(Object.entries(tool.params || {}).map(([k, p]) => {
    const v = action.args[k]
    return [k, v == null ? '' : p.type === 'array' || p.type === 'object' ? JSON.stringify(v) : String(v)]
  })))
  const [bad, setBad] = useState(null)
  const save = () => {
    const args = {}
    for (const [k, p] of Object.entries(tool.params || {})) {
      const raw = vals[k]
      if (raw === '' || raw == null) continue
      if (p.type === 'array' || p.type === 'object') { try { args[k] = JSON.parse(raw) } catch { setBad(k); return } } else args[k] = raw
    }
    onSave(args)
  }
  return <div className="oss-ai-form">
    {Object.entries(tool.params || {}).map(([k, p]) => <label key={k}>
      <span>{k}{p.required ? ' *' : ''}</span>
      {p.type === 'array' || p.type === 'object'
        ? <textarea value={vals[k]} onChange={e => setVals({ ...vals, [k]: e.target.value })} aria-invalid={bad === k} />
        : p.enum
          ? <select value={vals[k]} onChange={e => setVals({ ...vals, [k]: e.target.value })}><option value="" />{p.enum.map(o => <option key={o} value={o}>{o}</option>)}</select>
          : <input type={p.type === 'date' ? 'date' : p.type === 'number' || p.type === 'integer' ? 'number' : 'text'} inputMode={p.type === 'number' ? 'decimal' : undefined}
            step={p.type === 'number' ? 'any' : undefined} value={vals[k]} onChange={e => setVals({ ...vals, [k]: e.target.value })} />}
    </label>)}
    <div className="oss-ai-btns">
      <button type="button" className="btn primary" onClick={save}>{t('Save')}</button>
      <button type="button" className="btn tinted" onClick={onCancel}>{t('Cancel')}</button>
    </div>
  </div>
}

function ActionCard({ card, chat }) {
  const [editing, setEditing] = useState(false)
  const tool = GYM_TOOLS.find(x => x.name === card.action.name)
  const { state } = card
  if (tool?.readOnly) return <>
    {card.error && <div className="oss-ai-err">{card.error}</div>}
    {state === 'applied' && !card.view && <div className="oss-ai-res">{card.result}</div>}
    <OssAiView view={card.view} />
  </>
  return <div className="oss-ai-card" data-state={state} data-action={card.action.name}>
    <div className="oss-ai-say">{card.say}</div>
    {state === 'pending' && !editing && <>
      {card.error && <div className="oss-ai-err" role="alert">{card.error}</div>}
      <div className="oss-ai-btns">
        <button type="button" className="btn primary" onClick={() => chat.apply(card.id)}>{t('Apply')}</button>
        <button type="button" className="btn tinted" onClick={() => setEditing(true)}>{t('Edit')}</button>
        <button type="button" className="btn tinted" onClick={() => chat.cancel(card.id)}>{t('Cancel')}</button>
      </div>
    </>}
    {state === 'pending' && editing && <>
      {card.error && <div className="oss-ai-err" role="alert">{card.error}</div>}
      <EditForm tool={tool} action={card.action} onCancel={() => setEditing(false)}
        onSave={args => { if (chat.edit(card.id, args).ok) setEditing(false) }} />
    </>}
    {state === 'applied' && <>
      <div className="oss-ai-res"><Icon name="check" />{card.result}</div>
      {card.canUndo && <div className="oss-ai-btns"><button type="button" className="btn tinted sm" onClick={() => chat.undo(card.id)}><Icon name="undo" />{t('Undo')}</button></div>}
      {card.error && <div className="oss-ai-err">{card.error}</div>}
    </>}
    {state === 'cancelled' && <div className="oss-ai-res">{t('Cancelled')}</div>}
    {state === 'undone' && <div className="oss-ai-res">{t('Undone')}</div>}
  </div>
}

export default function OssAiChat({ close, pathname, ai = OssAI, tools = GYM_TOOLS, run = runAction }) {
  const [status, setStatus] = useState(null)       // null while asking, then OssAI.status()
  const [text, setText] = useState('')
  const [expanded, setExpanded] = useState(false)
  const root = useRef(null)
  const log = useRef(null)
  const syncKeyboard = useSheetKeyboard(root)
  useEffect(() => { let on = true; Promise.resolve(ai.status()).then(s => on && setStatus(s), () => on && setStatus({ available: false })); return () => { on = false } }, [ai])
  const chat = useMemo(() => createChat({
    ai, tools, run,
    getContext: () => screenContext(useStore.getState().S, hashPath() || pathname),
  }), [ai, tools, run, pathname])
  const { messages, busy } = useSyncExternalStore(chat.subscribe, chat.getState)
  useEffect(() => { const el = log.current; if (el) el.scrollTop = el.scrollHeight }, [messages, busy])
  const send = text => { const v = String(text ?? '').trim(); if (!v) return; setText(''); chat.send(v) }
  const available = status && status.available

  return <div className="oss-ai kb-lift" ref={root} onFocus={syncKeyboard}>
    <div className="oss-ai-hd">
      <h3><Icon name="sparkles" />{t('Ask')}{available && <span className="oss-ai-eng">{status.engine === 'apple' ? 'Apple Intelligence' : (status.modelName || t('On-device'))}</span>}</h3>
      <button type="button" className="iconbtn" aria-label={t('Close')} onClick={close}><Icon name="xmark" /></button>
    </div>
    {status && !available ? <div className="oss-ai-unavail">
      <p>{t('Install AI Engine to chat with Gym on your iPhone. It runs on the phone and nothing leaves it.')}</p>
      <button type="button" className="btn primary" onClick={() => { Promise.resolve(ai.openEngine()).catch(() => {}) }}>{t('Get AI Engine')}</button>
    </div> : <>
      <div className="oss-ai-log" ref={log} aria-live="polite">
        {!messages.length && <div className="oss-ai-empty">
          {t('Ask about your training, or tell me what to log. Nothing changes until you tap Apply.')}
          <div className="oss-ai-sugg">{SUGGESTIONS.map(s => <button type="button" key={s} className="qchip" disabled={!available} onClick={() => send(s)}>{t(s)}</button>)}</div>
        </div>}
        <div className="msgs">
          {messages.map(m => m.role === 'user'
            ? <div key={m.id} className="msg user"><div className="bub">{m.text}</div></div>
            : <div key={m.id} className="msg coach">
              {m.text ? <div className={'bub' + (m.error ? ' err' : '')}>{m.text}</div> : null}
              {m.cards.map(c => <ActionCard key={c.id} card={c} chat={chat} />)}
              {m.skipped?.length ? <div className="oss-ai-skip">{t('Skipped')}: {m.skipped.join(' ')}</div> : null}
            </div>)}
          {busy && <div className="msg coach"><div className="bub typing" role="status" aria-label={t('Thinking')}><i /><i /><i /></div></div>}
        </div>
      </div>
      <div className="oss-ai-compose">
        <ChatInput value={text} onChange={setText} onSend={() => send(text)} placeholder={t('Ask or log something')} disabled={!available || busy}
          maxLength={400} expanded={expanded} setExpanded={setExpanded} />
        <button type="button" className="send" onClick={() => send(text)} disabled={!available || busy || !text.trim()} aria-label={t('Send')}><Icon name="arrowUp" /></button>
      </div>
    </>}
  </div>
}

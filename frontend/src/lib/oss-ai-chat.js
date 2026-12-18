// The chat's brain, with no screen in it: what was said, what the model proposed, what was
// applied. components/OssAiChat.jsx only draws it. Kept apart so the whole flow (valid action ->
// confirm -> apply -> undo, an invalid action, an answer that is not JSON) is tested with a fake AI.
//
// Rules the chat keeps, whatever the model says:
//   - Nothing changes until the person taps Apply on a card. (Edit changes the card, Cancel drops
//     it.) The show_* tools only draw a chart or a stat card, so they run at once, with no card.
//   - Every action is validated against the tool list (oss-ai-core validateAction) before a card
//     exists; an invalid one is reported and does nothing.
//   - Only the latest applied change can be undone, and only until another change is applied.
import { ask, describe, validateAction } from './oss-ai-core.js'

let seq = 0
const nid = p => `${p}${++seq}`

/**
 * @param {{ ai: {generate: Function}, tools: Array, app?: string, getContext?: () => string,
 *           run: (action) => ({ok, message, undo?, view?}), now?: () => Date }} o
 */
export function createChat({ ai, tools, app = 'Gym', getContext = () => '', run, now = () => new Date() }) {
  let state = { messages: [], busy: false }
  const undos = new Map()          // card id -> undo function
  const listeners = new Set()
  const emit = next => { state = next; listeners.forEach(f => f()) }
  const setCard = (cardId, patch) => emit({
    ...state,
    messages: state.messages.map(m => (m.cards && m.cards.some(c => c.id === cardId)
      ? { ...m, cards: m.cards.map(c => (c.id === cardId ? { ...c, ...patch } : c)) } : m)),
  })
  const cardOf = id => { for (const m of state.messages) for (const c of m.cards || []) if (c.id === id) return c; return null }
  const toolOf = name => tools.find(t => t.name === name)
  const push = m => emit({ ...state, messages: [...state.messages, { id: nid('m'), ...m }] })

  function execute(card) {
    const res = run(card.action)
    if (!res.ok) return setCard(card.id, { state: 'pending', error: res.message })
    // A new change takes the Undo of the one before it.
    if (res.undo) {
      for (const id of [...undos.keys()]) { undos.delete(id); setCard(id, { canUndo: false }) }
      undos.set(card.id, res.undo)
    }
    setCard(card.id, { state: 'applied', error: null, result: res.message, view: res.view || null, canUndo: !!res.undo })
  }

  return {
    getState: () => state,
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn) },

    async send(text) {
      const prompt = String(text || '').trim()
      if (!prompt || state.busy) return
      push({ role: 'user', text: prompt })
      emit({ ...state, busy: true })
      let res
      try {
        res = await ask(ai, { app, tools, prompt, context: getContext(), today: now() })
      } catch (e) {
        push({ role: 'ai', text: 'The AI could not answer right now. ' + (e && e.message ? e.message : ''), error: true })
        emit({ ...state, busy: false })
        return
      }
      const cards = res.actions.map(action => ({ id: nid('c'), action, say: describe(action, tools), state: 'pending', error: null, canUndo: false, view: null }))
      const unreadable = !res.actions.length && !res.reply
      push({
        role: 'ai', cards, error: unreadable || undefined,
        text: res.reply || (unreadable ? (res.errors[0] || 'I could not work that out. Try saying it another way.') : ''),
        skipped: res.actions.length || res.reply ? res.errors : [],
      })
      emit({ ...state, busy: false })
      for (const c of cards) if (toolOf(c.action.name)?.readOnly) execute(c)
    },

    apply(cardId) {
      const c = cardOf(cardId)
      if (!c || c.state !== 'pending') return
      execute(c)
    },

    cancel(cardId) {
      const c = cardOf(cardId)
      if (c && c.state === 'pending') setCard(cardId, { state: 'cancelled', error: null })
    },

    /** New arguments for a pending card; they are validated like the model's own. */
    edit(cardId, args) {
      const c = cardOf(cardId)
      if (!c || c.state !== 'pending') return { ok: false, error: 'This card is not waiting any more.' }
      const r = validateAction({ name: c.action.name, args }, tools)
      if (!r.ok) { setCard(cardId, { error: r.error }); return { ok: false, error: r.error } }
      setCard(cardId, { action: r.action, say: describe(r.action, tools), error: null })
      return { ok: true }
    },

    undo(cardId) {
      const c = cardOf(cardId), fn = undos.get(cardId)
      if (!c || !fn || c.state !== 'applied') return false
      undos.delete(cardId)
      let ok = false
      try { ok = fn() !== false } catch { ok = false }
      setCard(cardId, ok ? { state: 'undone', canUndo: false } : { canUndo: false, error: 'Could not undo that.' })
      return ok
    },
  }
}

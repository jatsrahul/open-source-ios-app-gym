import { describe, expect, it, vi } from 'vitest'
import { createChat } from './oss-ai-chat.js'
import { GYM_TOOL_DEFS } from './oss-ai-tool-defs.js'

const tools = GYM_TOOL_DEFS.map(t => ({ ...t, readOnly: ['show_progress', 'show_activity'].includes(t.name) }))
const fakeAi = (...answers) => {
  const generate = vi.fn(async () => { const a = answers.shift(); if (a instanceof Error) throw a; return { text: typeof a === 'string' ? a : JSON.stringify(a), engine: 'gguf', ms: 5 } })
  return { generate }
}
const make = (ai, run, extra = {}) => createChat({ ai, tools, run, getContext: () => 'Home, no workout running', now: () => new Date(2026, 11, 18), ...extra })
const last = chat => chat.getState().messages.at(-1)

describe('the chat flow', () => {
  it('valid action -> confirm card -> Apply runs it -> Undo puts it back', async () => {
    const undo = vi.fn(() => true)
    const run = vi.fn(() => ({ ok: true, message: 'Logged.', undo }))
    const ai = fakeAi({ reply: 'Logging it.', actions: [{ name: 'log_set', args: { exercise: 'bench press', weight: '60', reps: 8 } }] })
    const chat = make(ai, run)
    await chat.send('bench 60 x 8')
    const card = last(chat).cards[0]
    expect(last(chat).text).toBe('Logging it.')
    expect(card).toMatchObject({ state: 'pending', say: 'Log bench press: 60 x 8 reps' })
    expect(card.action.args.weight).toBe(60)          // coerced to a number by the core's validation
    expect(run).not.toHaveBeenCalled()                // nothing happens before Apply
    chat.apply(card.id)
    expect(run).toHaveBeenCalledWith(card.action)
    expect(last(chat).cards[0]).toMatchObject({ state: 'applied', result: 'Logged.', canUndo: true })
    expect(chat.undo(card.id)).toBe(true)
    expect(undo).toHaveBeenCalledTimes(1)
    expect(last(chat).cards[0]).toMatchObject({ state: 'undone', canUndo: false })
  })

  it('sends the screen context and today\'s date to the model', async () => {
    const ai = fakeAi({ reply: 'ok', actions: [] })
    await make(ai, vi.fn()).send('hello')
    const { system, prompt } = ai.generate.mock.calls[0][0]
    expect(prompt).toBe('hello')
    expect(system).toContain('You are the assistant inside the Gym app')
    expect(system).toContain('Today is 2026-12-18 (Friday)')
    expect(system).toContain('Screen: Home, no workout running')
    expect(system).toContain('- log_set(exercise:string, reps:integer, weight?:number')
  })

  it('Cancel drops the card and changes nothing', async () => {
    const run = vi.fn()
    const chat = make(fakeAi({ reply: 'ok', actions: [{ name: 'finish_workout', args: {} }] }), run)
    await chat.send('done')
    chat.cancel(last(chat).cards[0].id)
    expect(last(chat).cards[0].state).toBe('cancelled')
    chat.apply(last(chat).cards[0].id)               // a cancelled card cannot be applied afterwards
    expect(run).not.toHaveBeenCalled()
  })

  it('Edit changes the card (validated like the model\'s own), then Apply runs the edited action', async () => {
    const run = vi.fn(() => ({ ok: true, message: 'ok' }))
    const chat = make(fakeAi({ reply: 'ok', actions: [{ name: 'log_set', args: { exercise: 'squat', weight: 100, reps: 5 } }] }), run)
    await chat.send('squat 100 x 5')
    const id = last(chat).cards[0].id
    expect(chat.edit(id, { exercise: 'squat', weight: '102.5', reps: '5' })).toEqual({ ok: true })
    expect(last(chat).cards[0].say).toBe('Log squat: 102.5 x 5 reps')
    expect(chat.edit(id, { exercise: 'squat', reps: '0' }).ok).toBe(false)      // out of range
    expect(last(chat).cards[0].error).toMatch(/out of range/)
    expect(last(chat).cards[0].action.args.reps).toBe(5)                         // the card kept the last good one
    chat.apply(id)
    expect(run.mock.calls[0][0].args).toEqual({ exercise: 'squat', weight: 102.5, reps: 5 })
  })

  it('a failed apply leaves the card pending with the reason, so it can be edited and retried', async () => {
    const run = vi.fn().mockReturnValueOnce({ ok: false, message: 'No workout is running.' }).mockReturnValueOnce({ ok: true, message: 'Done.' })
    const chat = make(fakeAi({ reply: '', actions: [{ name: 'add_exercise_to_workout', args: { exercise: 'curl' } }] }), run)
    await chat.send('add curls')
    const id = last(chat).cards[0].id
    chat.apply(id)
    expect(last(chat).cards[0]).toMatchObject({ state: 'pending', error: 'No workout is running.' })
    chat.apply(id)
    expect(last(chat).cards[0]).toMatchObject({ state: 'applied', error: null })
  })

  it('only the latest change can be undone', async () => {
    const u1 = vi.fn(() => true), u2 = vi.fn(() => true)
    const run = vi.fn().mockReturnValueOnce({ ok: true, message: 'a', undo: u1 }).mockReturnValueOnce({ ok: true, message: 'b', undo: u2 })
    const chat = make(fakeAi({ reply: '', actions: [{ name: 'log_set', args: { exercise: 'a', reps: 1 } }, { name: 'log_set', args: { exercise: 'b', reps: 1 } }] }), run)
    await chat.send('two sets')
    const [c1, c2] = last(chat).cards
    chat.apply(c1.id); chat.apply(c2.id)
    expect(last(chat).cards.map(c => c.canUndo)).toEqual([false, true])
    expect(chat.undo(c1.id)).toBe(false)
    expect(u1).not.toHaveBeenCalled()
  })

  it('show_* actions run at once with no confirm card and carry their view', async () => {
    const run = vi.fn(() => ({ ok: true, message: 'x', view: { kind: 'activity' } }))
    const chat = make(fakeAi({ reply: 'Here you go.', actions: [{ name: 'show_activity', args: { days: 30 } }] }), run)
    await chat.send('how many times did I train this month?')
    expect(run).toHaveBeenCalledTimes(1)
    expect(last(chat).cards[0]).toMatchObject({ state: 'applied', view: { kind: 'activity' }, canUndo: false })
  })

  it('a question with actions [] is just the reply', async () => {
    const run = vi.fn()
    const chat = make(fakeAi({ reply: 'Rest days help you recover.', actions: [] }), run)
    await chat.send('do I need rest days?')
    expect(last(chat)).toMatchObject({ text: 'Rest days help you recover.', cards: [] })
    expect(run).not.toHaveBeenCalled()
  })
})

describe('what the model gets wrong', () => {
  it('an invalid action never becomes a card; the reason is shown and nothing runs', async () => {
    const run = vi.fn()
    const chat = make(fakeAi({ reply: 'Deleting.', actions: [{ name: 'delete_everything', args: {} }, { name: 'log_set', args: { exercise: 'x' } }] }), run)
    await chat.send('wipe it')
    expect(last(chat).cards).toEqual([])
    expect(last(chat).text).toBe('Deleting.')
    expect(last(chat).skipped).toEqual(['unknown tool delete_everything', 'log_set: reps is required'])
    expect(run).not.toHaveBeenCalled()
  })

  it('keeps the valid actions when another one is invalid', async () => {
    const chat = make(fakeAi({ reply: 'ok', actions: [{ name: 'finish_workout', args: {} }, { name: 'log_body_weight', args: { kg: 5 } }] }), vi.fn())
    await chat.send('x')
    expect(last(chat).cards.map(c => c.action.name)).toEqual(['finish_workout'])
    expect(last(chat).skipped[0]).toMatch(/out of range/)
  })

  it('an answer that is not JSON is retried once, then reported plainly', async () => {
    const ai = fakeAi('I am sorry, I cannot do that.', 'Still no JSON here')
    const chat = make(ai, vi.fn())
    await chat.send('hmm')
    expect(ai.generate).toHaveBeenCalledTimes(2)
    expect(ai.generate.mock.calls[1][0].prompt).toContain('JSON object only')
    expect(last(chat)).toMatchObject({ error: true, cards: [], text: 'The AI answer could not be read. Try rephrasing.' })
    expect(chat.getState().busy).toBe(false)
  })

  it('JSON the model wrapped in chatter or a code fence still works', async () => {
    const chat = make(fakeAi('Sure!\n```json\n{"reply":"Done","actions":[{"name":"finish_workout","args":{}}]}\n```'), vi.fn())
    await chat.send('finish')
    expect(last(chat).cards).toHaveLength(1)
  })

  it('a model that throws is a plain message and the chat carries on', async () => {
    const chat = make(fakeAi(new Error('engine busy'), { reply: 'back', actions: [] }), vi.fn())
    await chat.send('one')
    expect(last(chat)).toMatchObject({ error: true })
    expect(last(chat).text).toContain('engine busy')
    expect(chat.getState().busy).toBe(false)
    await chat.send('two')
    expect(last(chat).text).toBe('back')
  })

  it('ignores an empty message and a second one while the first is still being answered', async () => {
    let release
    const ai = { generate: vi.fn(() => new Promise(r => { release = () => r({ text: '{"reply":"hi","actions":[]}' }) })) }
    const chat = make(ai, vi.fn())
    await chat.send('   ')
    expect(ai.generate).not.toHaveBeenCalled()
    const first = chat.send('one')
    await chat.send('two')
    expect(ai.generate).toHaveBeenCalledTimes(1)
    release(); await first
    expect(chat.getState().messages.map(m => m.role)).toEqual(['user', 'ai'])
  })
})

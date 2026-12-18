// @vitest-environment happy-dom
// Gym's AI tools against the real data layer: the real store (`update`, stamps, persistence), the
// app's own log / routine / weigh-in helpers and the real session actions. Only the clock is fixed.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEF, useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { runAction } from './oss-ai-tools.js'
import { todayISO } from './format.ts'

vi.mock('./api.js', async importOriginal => ({ ...await importOriginal(), api: vi.fn(() => Promise.resolve({})), beacon: vi.fn() }))

let original
const S = () => useStore.getState().S
const act = (name, args) => runAction({ name, args })
const BENCH = 'barbell bench press'
const day = n => { const d = new Date(); d.setDate(d.getDate() - n); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0') }

beforeEach(() => {
  original = useStore.getState()
  window.location.hash = '#/home'
  window.scrollTo = vi.fn()
  const s = structuredClone(DEF)
  s.weighIn = false
  s.sound = false
  s.routines = [{ id: 'push', name: 'Push Day', ex: [{ id: '0025', sets: 3, reps: 8, w: 60 }] }]
  useStore.setState({ S: s, user: null, ready: true })
  useUI.setState({ sheets: [] })
})
afterEach(() => { useStore.setState(original) })

describe('log_set', () => {
  it('with no workout running, files a workout for today with the set', () => {
    const r = act('log_set', { exercise: BENCH, weight: 60, reps: 8, rpe: 8 })
    expect(r.ok).toBe(true)
    expect(S().workouts).toHaveLength(1)
    const w = S().workouts[0]
    expect(w.d).toBe(todayISO())
    expect(w.entries[0].sets[0]).toMatchObject({ w: 60, r: 8, rpe: 8, done: true })
    expect(w.vol).toBe(480)
  })

  it('a second set the same day joins that workout instead of making another', () => {
    act('log_set', { exercise: BENCH, weight: 60, reps: 8 })
    act('log_set', { exercise: BENCH, weight: 62.5, reps: 6 })
    expect(S().workouts).toHaveLength(1)
    expect(S().workouts[0].entries).toHaveLength(1)
    expect(S().workouts[0].entries[0].sets.map(s => s.w)).toEqual([60, 62.5])
  })

  it('a date in the past is filed on that day', () => {
    expect(act('log_set', { exercise: BENCH, weight: 50, reps: 10, date: day(3) }).ok).toBe(true)
    expect(S().workouts[0].d).toBe(day(3))
  })

  it('converts a weight given in the other unit to the profile unit', () => {
    act('log_set', { exercise: BENCH, weight: 135, reps: 5, unit: 'lb' })
    expect(S().workouts[0].entries[0].sets[0].w).toBeCloseTo(61.2, 1)
  })

  it('refuses a future date, an unknown exercise and changes nothing', () => {
    const before = S()
    expect(act('log_set', { exercise: BENCH, reps: 5, date: '2999-01-01' }).ok).toBe(false)
    const r = act('log_set', { exercise: 'qqqzzz xxyy', reps: 5 })
    expect(r.ok).toBe(false)
    expect(r.message).toMatch(/don't know/)
    expect(S()).toBe(before)
  })

  it('in a running workout it ticks the next open set of that exercise', () => {
    act('start_workout', {})
    act('add_exercise_to_workout', { exercise: BENCH })
    const A0 = S().active
    expect(A0.entries).toHaveLength(1)
    const openBefore = A0.entries[0].sets.filter(s => !s.done).length
    expect(act('log_set', { exercise: BENCH, weight: 70, reps: 5 }).ok).toBe(true)
    const e = S().active.entries[0]
    expect(e.sets.filter(s => !s.done).length).toBe(openBefore - 1)
    expect(e.sets.find(s => s.done)).toMatchObject({ w: 70, r: 5, done: true })
    expect(S().workouts).toHaveLength(0)
  })

  it('in a running workout it adds an exercise that is not there yet', () => {
    act('start_workout', {})
    expect(act('log_set', { exercise: BENCH, weight: 40, reps: 10 }).ok).toBe(true)
    expect(S().active.entries.some(e => e.sets.some(s => s.done && s.w === 40))).toBe(true)
  })

  it('Undo puts the profile back exactly', () => {
    const before = S()
    const r = act('log_set', { exercise: BENCH, weight: 60, reps: 8 })
    expect(S().workouts).toHaveLength(1)
    r.undo()
    expect(S().workouts).toEqual(before.workouts)
  })
})

describe('edit_set and delete_set', () => {
  beforeEach(() => {
    act('log_set', { exercise: BENCH, weight: 60, reps: 8 })
    act('log_set', { exercise: BENCH, weight: 62.5, reps: 6 })
  })
  const sets = () => S().workouts[0].entries[0].sets

  it('edit_set changes the last set by default and re-works the volume', () => {
    expect(act('edit_set', { exercise: BENCH, weight: 65 }).ok).toBe(true)
    expect(sets().map(s => s.w)).toEqual([60, 65])
    expect(S().workouts[0].vol).toBe(60 * 8 + 65 * 6)
  })
  it('edit_set can pick the set number and the reps', () => {
    act('edit_set', { exercise: BENCH, set: 1, reps: 10 })
    expect(sets()[0].r).toBe(10)
  })
  it('edit_set by date edits that day', () => {
    act('log_set', { exercise: BENCH, weight: 50, reps: 12, date: day(2) })
    act('edit_set', { exercise: BENCH, weight: 52, date: day(2) })
    expect(S().workouts.find(w => w.d === day(2)).entries[0].sets[0].w).toBe(52)
  })
  it('edit_set needs something to change and a set that exists', () => {
    expect(act('edit_set', { exercise: BENCH }).ok).toBe(false)
    expect(act('edit_set', { exercise: BENCH, weight: 5, set: 9 }).message).toMatch(/2 sets/)
  })
  it('delete_set removes the last set; Undo brings it back', () => {
    const r = act('delete_set', { exercise: BENCH })
    expect(sets()).toHaveLength(1)
    expect(S().workouts[0].vol).toBe(480)
    r.undo()
    expect(sets()).toHaveLength(2)
  })
  it('delete_set will not empty a workout; History does that', () => {
    act('delete_set', { exercise: BENCH })
    expect(act('delete_set', { exercise: BENCH }).ok).toBe(false)
    expect(sets()).toHaveLength(1)
  })
  it('both say so when the exercise was never logged', () => {
    expect(act('delete_set', { exercise: 'barbell squat', date: day(1) }).ok).toBe(false)
  })
})

describe('start_workout, add_exercise_to_workout, finish_workout, add_note', () => {
  it('starts from a routine by (part of) its name, and not twice', () => {
    expect(act('start_workout', { routine: 'push' }).ok).toBe(true)
    expect(S().active.routineIds).toEqual(['push'])
    expect(S().active.entries).toHaveLength(1)
    expect(act('start_workout', {}).ok).toBe(false)
  })
  it('an unknown routine says which ones exist', () => {
    const r = act('start_workout', { routine: 'legs' })
    expect(r.ok).toBe(false)
    expect(r.message).toContain('Push Day')
    expect(S().active).toBeFalsy()
  })
  it('Undo of a start drops the new session', () => {
    const r = act('start_workout', {})
    expect(S().active).toBeTruthy()
    r.undo()
    expect(S().active).toBeFalsy()
  })
  it('add_exercise_to_workout needs a running workout', () => {
    expect(act('add_exercise_to_workout', { exercise: BENCH }).ok).toBe(false)
    act('start_workout', {})
    expect(act('add_exercise_to_workout', { exercise: BENCH }).ok).toBe(true)
    expect(S().active.entries).toHaveLength(1)
  })
  it('finish_workout saves what was logged and Undo reopens it', () => {
    act('start_workout', {})
    act('log_set', { exercise: BENCH, weight: 60, reps: 8 })
    const r = act('finish_workout', {})
    expect(r.ok).toBe(true)
    expect(S().active).toBeFalsy()
    expect(S().workouts).toHaveLength(1)
    expect(S().workouts[0].entries[0].sets.some(s => s.done && s.w === 60)).toBe(true)
    r.undo()
    expect(S().active).toBeTruthy()
    expect(S().workouts).toHaveLength(0)
  })
  it('finish_workout with nothing running says so', () => { expect(act('finish_workout', {}).ok).toBe(false) })
  it('add_note goes on the running workout, or on one of its exercises', () => {
    act('start_workout', {})
    act('add_exercise_to_workout', { exercise: BENCH })
    expect(act('add_note', { text: 'felt strong' }).ok).toBe(true)
    expect(act('add_note', { text: 'shoulder tight', exercise: BENCH }).ok).toBe(true)
    expect(S().active.note).toBe('felt strong')
    expect(S().active.entries[0].note).toBe('shoulder tight')
    expect(act('add_note', { text: 'x', exercise: 'barbell squat' }).ok).toBe(false)
  })
  it('add_note with no workout running goes on today\'s saved one, else says there is none', () => {
    expect(act('add_note', { text: 'hi' }).ok).toBe(false)
    act('log_set', { exercise: BENCH, weight: 60, reps: 8 })
    expect(act('add_note', { text: 'hi' }).ok).toBe(true)
    expect(S().workouts[0].note).toBe('hi')
  })
})

describe('log_body_weight and create_routine', () => {
  it('log_body_weight adds a reading for today or a day, in the profile unit', () => {
    expect(act('log_body_weight', { kg: 81.4 }).ok).toBe(true)
    expect(act('log_body_weight', { kg: 82, date: day(2) }).ok).toBe(true)
    expect(S().bodyweight.map(b => [b.d, b.w])).toEqual([[day(2), 82], [todayISO(), 81.4]])
  })
  it('converts to lb on an lb profile', () => {
    useStore.getState().update(s => { s.unit = 'lb' }, false)
    act('log_body_weight', { kg: 80 })
    expect(S().bodyweight[0].w).toBeCloseTo(176.4, 1)
  })
  it('log_body_weight Undo removes the reading', () => {
    const r = act('log_body_weight', { kg: 81 })
    r.undo()
    expect(S().bodyweight).toHaveLength(0)
  })
  it('create_routine saves a routine with its exercises, Undo removes it', () => {
    const r = act('create_routine', { name: 'Pull Day', exercises: [{ exercise: 'deadlift', sets: 3, reps: 5 }, { exercise: 'barbell row', sets: 3, reps: 8 }] })
    expect(r.message).toBe('Routine "Pull Day" saved.')
    expect(r.ok).toBe(true)
    const rt = S().routines.find(x => x.name === 'Pull Day')
    expect(rt.ex).toHaveLength(2)
    expect(rt.ex[0]).toMatchObject({ sets: 3, reps: 5 })
    r.undo()
    expect(S().routines.map(x => x.name)).toEqual(['Push Day'])
  })
  it('create_routine reports a name that is taken or an exercise it does not know', () => {
    expect(act('create_routine', { name: 'push day', exercises: [{ exercise: 'deadlift' }] }).ok).toBe(false)
    expect(act('create_routine', { name: 'Pulls', exercises: [{ exercise: 'pull up' }] }).message).toMatch(/could mean pull-up/)
    const r = act('create_routine', { name: 'Odd', exercises: [{ exercise: 'qqqzzz xxyy' }] })
    expect(r.ok).toBe(false)
    expect(S().routines).toHaveLength(1)
    expect(act('create_routine', { name: 'Empty', exercises: [] }).ok).toBe(false)
  })
})

describe('show_progress and show_activity', () => {
  beforeEach(() => {
    for (const [n, w, r] of [[40, 60, 8], [28, 62.5, 8], [20, 65, 6], [10, 67.5, 5], [1, 70, 5]]) act('log_set', { exercise: BENCH, weight: w, reps: r, date: day(n) })
    act('log_set', { exercise: BENCH, weight: 30, reps: 10, date: day(400) })
  })
  it('show_progress draws an e1RM curve for the days asked and changes nothing', () => {
    const before = S()
    const r = act('show_progress', { exercise: BENCH, days: 30 })
    expect(r.ok).toBe(true)
    expect(r.undo).toBeUndefined()
    expect(r.view.kind).toBe('progress')
    expect(r.view.points).toHaveLength(4)
    expect(r.view.points.every(p => p.y > 60)).toBe(true)
    expect(r.view.stats.change).toBeGreaterThan(0)
    expect(S()).toBe(before)
  })
  it('top_set and volume work, and 365 days still leaves out a set from 400 days ago', () => {
    expect(act('show_progress', { exercise: BENCH, metric: 'top_set', days: 365 }).view.points.map(p => p.y)).toEqual([60, 62.5, 65, 67.5, 70])
    expect(act('show_progress', { exercise: BENCH, metric: 'volume', days: 90 }).view.points[0].y).toBe(480)
  })
  it('says so when there is nothing in the period', () => {
    const r = act('show_progress', { exercise: 'barbell squat' })
    expect(r.ok).toBe(true)
    expect(r.view).toBeUndefined()
    expect(r.message).toMatch(/No .* sets logged/)
  })
  it('show_activity counts workouts, active days and weekly bars', () => {
    const r = act('show_activity', { days: 30 })
    expect(r.view.kind).toBe('activity')
    expect(r.view.stats.workouts).toBe(4)       // not the one 40 days ago
    expect(r.view.stats.activeDays).toBe(4)
    expect(r.view.weeks.reduce((n, w) => n + w.n, 0)).toBe(4)
    expect(act('show_activity', { days: 365 }).view.stats.workouts).toBe(5)
    expect(act('show_activity', {}).view.days).toBe(30)
  })
})

it('an unknown action or a handler that throws is a plain failure, never an exception', () => {
  expect(runAction({ name: 'drop_database', args: {} }).ok).toBe(false)
  const r = runAction({ name: 'log_set', args: { exercise: BENCH, reps: 5 } }, { getS: () => { throw new Error('boom') } })
  expect(r.ok).toBe(false)
  expect(r.message).toMatch(/boom/)
})

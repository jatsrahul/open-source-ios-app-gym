// What Gym's AI tools do (the tool list itself is oss-ai-tool-defs.js). Every handler goes through
// the app's own data layer, the one the screens use: `useStore().update(mut)` with the profile's
// own helpers (log-workout.ts for a logged set, routine-write.ts for a routine, weigh-ins.js for
// body weight, beginWorkout / finishWorkoutNow for a running session), so a change made here
// shows on Home, History, Stats and the workout screen like any tap would, is stamped for backup
// and merge the same way, and needs no second copy of the rules.
//
// A handler is `run(args, env) -> { ok, message, undo?, view? }`:
//   ok:false  nothing changed; `message` says why in one plain sentence.
//   undo      a function that puts the profile back (snapshotUndo). Only changes have one.
//   view      what a show_* tool draws in the chat: { kind: 'progress' | 'activity', ... }.
// `env` is injectable for tests; the defaults are the real store and the real session actions.
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { beginWorkout, finishWorkoutNow } from '../sheets.jsx'
import { addExerciseToSession } from '../components/Nfc.jsx'
import { resolveExercise, buildLoggedWorkout, appendLoggedWorkout } from './log-workout.ts'
import { createRoutine } from './routine-write.ts'
import { addWeighIn } from './weigh-ins.js'
import { removeRowAt, workoutVolume, workoutAt, workoutDuration, bestWeightForEntry, entriesForExercise } from './history.ts'
import { e1rmSeries } from './onerm.ts'
import { isWarmupRow, isSideSet } from './workout-model.ts'
import { rebuildPrHistory } from './workout-date.ts'
import { stampWorkout } from './sync-merge.ts'
import { exerciseNameText, todayISO, isoOf, weekKey } from './format.ts'
import { EXIDX } from './exercises.ts'
import { GYM_TOOL_DEFS, READ_ONLY } from './oss-ai-tool-defs.js'

const LB = 0.45359237
// The parts of the profile a tool here can change. Undo puts back exactly these, as they were.
const TOUCHED = ['workouts', 'active', 'bodyweight', 'routines', 'customEx', 'exWeights', 'week', 'dayPlan', 'queue']

export const defaultEnv = () => ({
  getS: () => useStore.getState().S,
  update: mut => useStore.getState().update(mut),
  now: () => Date.now(),
  beginWorkout, finishWorkout: () => finishWorkoutNow(), addExercise: addExerciseToSession,
  stopRest: () => useUI.getState().stopRest?.(),
})

const fail = message => ({ ok: false, message })
const nameOf = id => (EXIDX[id] ? exerciseNameText(EXIDX[id]) : id)
const inProfileUnit = (v, unit, S) => {
  if (v == null || !unit || unit === (S.unit === 'lb' ? 'lb' : 'kg')) return v
  return Math.round((unit === 'lb' ? v * LB : v / LB) * 10) / 10
}

/** Snapshot the parts of the profile a tool touches; the returned function puts them back. */
function snapshotUndo(env) {
  const before = env.getS()
  return () => {
    // By reference against the profile as it is now: the update's own draft copies on first read.
    const now = env.getS()
    const keys = TOUCHED.filter(k => now[k] !== before[k])
    if (keys.length) env.update(S => { for (const k of keys) S[k] = before[k] })
    return true
  }
}

/** The change `mut` makes to the profile, with its Undo; `mut` returns an error string to refuse. */
function change(env, mut, message, undo = snapshotUndo(env)) {
  let refused = null
  env.update(S => { refused = mut(S) || null })
  if (refused) { undo(); return fail(refused) }
  return { ok: true, message, undo }
}

function resolve(env, ref) {
  const hit = resolveExercise(env.getS(), ref)
  if (hit.id) return { id: hit.id, name: hit.name }
  const cands = (hit.candidates || []).slice(0, 4).map(c => c.name).filter(Boolean)
  return { problem: hit.problem === 'no exercise in the library matches'
    ? `I don't know an exercise called "${ref}".`
    : `"${ref}" could mean several exercises${cands.length ? ': ' + cands.join(', ') : ''}. Name one of them.` }
}

const latestOn = (S, d, exId) => [...(S.workouts || [])].reverse()
  .find(w => w && w.d === d && (!exId || (w.entries || []).some(e => e.id === exId)))

// The set a described edit points at: { owner: workout or active, entry, i } or a reason it can't.
// Order: a given day's saved workout; else the running session; else the latest saved one.
function findSet(S, exId, { date, set }) {
  const A = S.active
  const pick = w => {
    const ents = (w.entries || []).map(e => e).filter(e => e.id === exId)
    const entry = ents[ents.length - 1]
    if (!entry) return null
    const rows = entry.sets || []
    let i = set ? set - 1 : (() => { for (let k = rows.length - 1; k >= 0; k--) if (rows[k].done !== false && !isWarmupRow(rows[k])) return k; return rows.length - 1 })()
    if (i < 0 || i >= rows.length) return { problem: `That exercise has ${rows.length} sets${set ? `, not ${set}` : ''}.` }
    return { owner: w, entry, i }
  }
  let w = null
  if (date) w = latestOn(S, date, exId)
  else if (A && (A.entries || []).some(e => e.id === exId)) w = A
  else w = [...(S.workouts || [])].reverse().find(x => x && (x.entries || []).some(e => e.id === exId))
  if (!w) return { problem: date ? `No ${nameOf(exId)} logged on ${date}.` : `No logged ${nameOf(exId)} sets found.` }
  return pick(w) || { problem: `No ${nameOf(exId)} sets found.` }
}

const finishSaved = (S, w, exId, now) => {
  w.vol = workoutVolume(w)
  stampWorkout(w, now)
  S.workouts = rebuildPrHistory(S.workouts, [exId], w)
}

export const HANDLERS = {
  start_workout(a, env) {
    const S = env.getS()
    if (S.active) return fail('A workout is already running. Finish it first.')
    let ids = []
    if (a.routine) {
      const q = a.routine.toLowerCase().trim()
      const rs = (S.routines || []).filter(r => r && r.name)
      const hit = rs.find(r => r.name.toLowerCase() === q) || rs.find(r => r.name.toLowerCase().includes(q) || q.includes(r.name.toLowerCase()))
      if (!hit) return fail(`No routine called "${a.routine}".` + (rs.length ? ` You have: ${rs.slice(0, 5).map(r => r.name).join(', ')}.` : ''))
      ids = [hit.id]
    }
    const undo = snapshotUndo(env)
    env.beginWorkout(ids, null)
    return { ok: true, message: ids.length ? 'Workout started.' : 'Freestyle workout started.', undo: () => { const r = undo(); env.stopRest(); return r } }
  },

  add_exercise_to_workout(a, env) {
    if (!env.getS().active) return fail('No workout is running. Say "start a workout" first.')
    const ex = resolve(env, a.exercise)
    if (ex.problem) return fail(ex.problem)
    const undo = snapshotUndo(env)
    const at = env.addExercise(ex.id)
    if (!(at >= 0)) return fail('Could not add it to the workout.')
    return { ok: true, message: `${ex.name} added to the workout.`, undo }
  },

  log_set(a, env) {
    const S = env.getS()
    const today = todayISO()
    const ex = resolve(env, a.exercise)
    if (ex.problem) return fail(ex.problem)
    const date = a.date || today
    if (date > today) return fail('That date is in the future.')
    // One set, built by the same code that files a described workout, so the limits, units and
    // the row's shape are the app's own.
    const built = buildLoggedWorkout(S, {
      date, unit: a.unit, exercises: [{ exercise: ex.id, sets: [{ reps: a.reps, ...(a.weight != null ? { weight: a.weight } : {}), ...(a.rpe != null ? { rpe: a.rpe } : {}) }] }],
    }, { now: env.now() })
    if (built.problems) return fail(`${built.problems[0].field}: ${built.problems[0].problem}`)
    const made = built.workout.entries[0]
    if (!made.sets[0] || made.sets[0].min != null) return fail('Logging cardio sets by chat is not supported yet.')
    const row = made.sets[0]
    const live = !a.date || a.date === today
    const line = `${ex.name}: ${row.w ? row.w + ' ' + (S.unit === 'lb' ? 'lb' : 'kg') + ' x ' : ''}${row.r} reps logged.`
    const undo = snapshotUndo(env)
    // The exercise joins the running workout first (its own update), then the set goes in.
    if (S.active && live && !S.active.entries.some(e => e.id === ex.id) && !(env.addExercise(ex.id) >= 0)) return fail('Could not add the exercise to the workout.')
    return change(env, s => {
      const A = s.active
      if (A && live) {
        const entry = A.entries.find(e => e.id === ex.id)
        if (!entry) return 'Could not add the exercise to the workout.'
        const tick = { ...row, at: env.now() }
        const open = entry.sets.findIndex(r => !r.done && !isWarmupRow(r) && !isSideSet(r))
        if (open >= 0) entry.sets[open] = { ...entry.sets[open], ...tick }
        else entry.sets.push(tick)
        return null
      }
      const w = latestOn(s, date)
      if (!w) {
        const r = appendLoggedWorkout(s, built, { now: env.now(), allowDuplicate: true })
        return r.added ? null : 'That set is already logged.'
      }
      const entry = w.entries.find(e => e.id === ex.id)
      if (entry) entry.sets.push(row); else w.entries.push(made)
      finishSaved(s, w, ex.id, env.now())
      return null
    }, line, undo)
  },

  edit_set(a, env) {
    if (a.weight == null && a.reps == null) return fail('Say what to change: the weight or the reps.')
    const ex = resolve(env, a.exercise)
    if (ex.problem) return fail(ex.problem)
    const S = env.getS()
    const hit = findSet(S, ex.id, a)
    if (hit.problem) return fail(hit.problem)
    if (isSideSet(hit.entry.sets[hit.i])) return fail('That is a left/right set. Change it on the workout screen.')
    const wt = a.weight != null ? inProfileUnit(a.weight, a.unit, S) : null
    return change(env, s => {
      const owner = hit.owner === S.active ? s.active : s.workouts.find(w => w.id === hit.owner.id)
      const entry = owner.entries.filter(e => e.id === ex.id).pop()
      const row = entry.sets[hit.i]
      if (wt != null) { row.w = wt; if (owner === s.active) row.weightOrigin = 'manual' }
      if (a.reps != null) row.r = a.reps
      if (owner !== s.active) finishSaved(s, owner, ex.id, env.now())
      return null
    }, `${ex.name} set ${hit.i + 1} changed.`)
  },

  delete_set(a, env) {
    const ex = resolve(env, a.exercise)
    if (ex.problem) return fail(ex.problem)
    const S = env.getS()
    const hit = findSet(S, ex.id, a)
    if (hit.problem) return fail(hit.problem)
    const live = hit.owner === S.active
    if (hit.entry.sets.length === 1 && !live && hit.owner.entries.length === 1) return fail('That is the only set of the workout. Delete the workout from History instead.')
    return change(env, s => {
      const owner = live ? s.active : s.workouts.find(w => w.id === hit.owner.id)
      const k = owner.entries.findLastIndex(e => e.id === ex.id)
      const entry = owner.entries[k]
      if (entry.sets.length === 1) {
        owner.entries.splice(k, 1)
        if (live) owner.cur = Math.max(0, Math.min(owner.cur || 0, owner.entries.length - 1))
      } else entry.sets = removeRowAt(entry.sets, hit.i)
      if (!live) finishSaved(s, owner, ex.id, env.now())
      return null
    }, `${ex.name} set ${hit.i + 1} deleted.`)
  },

  finish_workout(a, env) {
    const S = env.getS()
    if (!S.active) return fail('No workout is running.')
    const undo = snapshotUndo(env)
    env.finishWorkout()
    if (env.getS().active) return fail('Could not finish the workout. Use the Finish button on the workout screen.')
    return { ok: true, message: 'Workout finished and saved.', undo }
  },

  log_body_weight(a, env) {
    const S = env.getS()
    const d = a.date || todayISO()
    if (d > todayISO()) return fail('That date is in the future.')
    const w = inProfileUnit(a.kg, 'kg', S)
    let r = null
    const res = change(env, s => { r = addWeighIn(s, { d, w, t: env.now() }); return r ? null : 'That is not a body weight.' },
      `Body weight ${w} ${S.unit === 'lb' ? 'lb' : 'kg'} logged${a.date ? ' for ' + a.date : ''}.`)
    return res
  },

  add_note(a, env) {
    const S = env.getS()
    const text = String(a.text || '').trim().slice(0, 500)
    if (!text) return fail('The note is empty.')
    let exId = null
    if (a.exercise) { const ex = resolve(env, a.exercise); if (ex.problem) return fail(ex.problem); exId = ex.id }
    const today = todayISO()
    const joined = (old, add) => (old ? old + '\n' : '') + add
    if (S.active) {
      if (exId && !S.active.entries.some(e => e.id === exId)) return fail(`${nameOf(exId)} is not in the workout.`)
      return change(env, s => {
        if (exId) { const e = s.active.entries.find(x => x.id === exId); e.note = joined(e.note, text).slice(0, 280) }
        else s.active.note = joined(s.active.note, text).slice(0, 500)
        return null
      }, 'Note added.')
    }
    const w = latestOn(S, today, exId)
    if (!w) return fail('No workout today to add a note to.')
    return change(env, s => {
      const x = s.workouts.find(y => y.id === w.id)
      if (exId) { const e = x.entries.find(y => y.id === exId); e.note = joined(e.note, text).slice(0, 280) }
      else x.note = joined(x.note, text).slice(0, 500)
      stampWorkout(x, env.now())
      return null
    }, 'Note added.')
  },

  create_routine(a, env) {
    const list = Array.isArray(a.exercises) ? a.exercises : []
    const exercises = list.map(x => (typeof x === 'string' ? { exercise: x } : { exercise: x?.exercise ?? x?.name, sets: x?.sets, reps: x?.reps }))
      .map(x => Object.fromEntries(Object.entries(x).filter(([, v]) => v != null && v !== '')))
    if (!exercises.length) return fail('A routine needs at least one exercise.')
    let problem = null
    const res = change(env, s => {
      const r = createRoutine(s, { name: a.name, exercises })
      if (r.problems) {
        const p = r.problems[0]
        const names = (p.candidates || []).slice(0, 4).map(c => c.name).filter(Boolean)
        problem = p.field.endsWith('.exercise') && names.length
          ? `"${p.input ?? 'That exercise'}" could mean ${names.join(', ')}. Name one of them.`
          : `${p.field}: ${p.problem}`
        return problem
      }
      return null
    }, `Routine "${a.name}" saved.`)
    return res
  },

  show_progress(a, env) {
    const S = env.getS()
    const ex = resolve(env, a.exercise)
    if (ex.problem) return fail(ex.problem)
    const metric = a.metric || 'e1rm', days = a.days || 90
    const from = new Date(env.now() - days * 86400000), cut = isoOf(from)
    const unit = S.unit === 'lb' ? 'lb' : 'kg'
    let pts = []
    if (metric === 'e1rm') pts = e1rmSeries(S, ex.id).map(p => ({ t: p.t, d: p.d, y: Math.round(p.y * 10) / 10, note: `${p.w} x ${p.r}` }))
    else {
      for (const w of S.workouts || []) {
        const es = entriesForExercise(w, ex.id)
        if (!es.length) continue
        const y = metric === 'top_set'
          ? Math.max(0, ...es.map(e => bestWeightForEntry(e)))
          : es.reduce((n, e) => n + (e.sets || []).filter(r => r.done && !isWarmupRow(r)).reduce((m, r) => m + (Number(r.w) || 0) * (Number(r.r) || 0), 0), 0)
        if (y > 0) pts.push({ t: workoutAt(w), d: w.d, y: Math.round(y * 10) / 10 })
      }
    }
    pts = pts.filter(p => p.d >= cut).sort((x, y) => x.t - y.t)
    if (!pts.length) return { ok: true, message: `No ${nameOf(ex.id)} sets logged in the last ${days} days.` }
    const first = pts[0].y, last = pts[pts.length - 1].y
    const best = pts.reduce((m, p) => (p.y > m.y ? p : m), pts[0])
    const label = { e1rm: 'Estimated 1RM', top_set: 'Top set', volume: 'Volume' }[metric]
    return { ok: true, message: `${nameOf(ex.id)}: ${label.toLowerCase()} over ${days} days.`,
      view: { kind: 'progress', title: nameOf(ex.id), metric, label, unit, days, points: pts,
        stats: { first, last, best: best.y, bestOn: best.d, change: Math.round((last - first) * 10) / 10, sessions: pts.length } } }
  },

  show_activity(a, env) {
    const S = env.getS()
    const days = a.days || 30
    const cut = isoOf(new Date(env.now() - (days - 1) * 86400000))
    const ws = (S.workouts || []).filter(w => w && w.d >= cut && w.d <= todayISO())
    const ws0 = S.weekStart === 0 || S.weekStart === 6 ? S.weekStart : 1
    const weeks = new Map()
    for (const w of ws) { const k = weekKey(w.d, ws0); weeks.set(k, (weeks.get(k) || 0) + 1) }
    const first = weekKey(cut, ws0)
    for (let d = new Date(first + 'T12:00:00'); isoOf(d) <= todayISO(); d.setDate(d.getDate() + 7)) if (!weeks.has(isoOf(d))) weeks.set(isoOf(d), 0)
    const minutes = Math.round(ws.reduce((n, w) => n + workoutDuration(w), 0) / 60000)
    const volume = Math.round(ws.reduce((n, w) => n + (Number(w.vol) || 0), 0))
    return { ok: true, message: ws.length ? `${ws.length} workouts in the last ${days} days.` : `No workouts in the last ${days} days.`,
      view: { kind: 'activity', days, unit: S.unit === 'lb' ? 'lb' : 'kg',
        stats: { workouts: ws.length, activeDays: new Set(ws.map(w => w.d)).size, minutes, volume, perWeek: Math.round(ws.length / (days / 7) * 10) / 10 },
        weeks: [...weeks.entries()].sort((x, y) => (x[0] < y[0] ? -1 : 1)).map(([week, n]) => ({ week, n })) } }
  },
}

/** The tools as the chat uses them: the definitions, each with its handler as `run`. */
export const GYM_TOOLS = GYM_TOOL_DEFS.map(t => ({ ...t, readOnly: READ_ONLY.includes(t.name), run: HANDLERS[t.name] }))

/** Runs one validated action ({ name, args }); never throws: a failure is an { ok:false } answer. */
export function runAction(action, env = defaultEnv()) {
  const tool = GYM_TOOLS.find(t => t.name === action.name)
  if (!tool) return fail(`Unknown action ${action.name}.`)
  try { return tool.run(action.args || {}, env) } catch (e) { return fail(`That did not work: ${e && e.message ? e.message : e}`) }
}

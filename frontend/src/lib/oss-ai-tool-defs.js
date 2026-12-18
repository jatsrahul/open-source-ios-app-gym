// Gym's tools for the on-device AI, in oss-ai-core's format (oss-ai-core.js): name, a short
// description, params, and `say(args)`, the plain sentence the confirm card shows. Pure data and
// no imports besides the core, so `scripts/export-ai-tools.mjs` can write oss/tools.json (the
// training pipeline reads it) in plain node. What each tool does lives in oss-ai-tools.js.
import { describe } from './oss-ai-core.js'

const day = d => (d ? ` on ${d}` : '')
const num = n => (Number.isInteger(n) ? String(n) : String(Math.round(n * 100) / 100))
const unitOf = a => (a.unit ? ' ' + a.unit : '')
const which = a => (a.set ? `set ${a.set}` : 'the last set')

/** Tools that only show something; they change nothing, so they need no confirm card. */
export const READ_ONLY = ['show_progress', 'show_activity']

export const GYM_TOOL_DEFS = [
  {
    name: 'start_workout',
    description: 'Start a workout, from a saved routine or freestyle',
    params: { routine: { type: 'string', desc: 'routine name' } },
    say: a => (a.routine ? `Start the workout "${a.routine}"` : 'Start a freestyle workout')
  },
  {
    name: 'add_exercise_to_workout',
    description: 'Add an exercise to the workout in progress',
    params: { exercise: { type: 'string', required: true } },
    say: a => `Add ${a.exercise} to the workout`
  },
  {
    name: 'log_set',
    description: 'Log one finished set of an exercise (in the running workout, or on a day)',
    params: {
      exercise: { type: 'string', required: true },
      reps: { type: 'integer', required: true, min: 1, max: 1000 },
      weight: { type: 'number', min: 0, max: 2000 },
      unit: { type: 'string', enum: ['kg', 'lb'] },
      rpe: { type: 'number', min: 1, max: 10 },
      date: { type: 'date' }
    },
    say: a => `Log ${a.exercise}: ${a.weight != null ? num(a.weight) + unitOf(a) + ' x ' : ''}${a.reps} reps${a.rpe != null ? ' at RPE ' + num(a.rpe) : ''}${day(a.date)}`
  },
  {
    name: 'edit_set',
    description: 'Change the weight or reps of a logged set (default: the last one)',
    params: {
      exercise: { type: 'string', required: true },
      weight: { type: 'number', min: 0, max: 2000 },
      reps: { type: 'integer', min: 1, max: 1000 },
      unit: { type: 'string', enum: ['kg', 'lb'] },
      set: { type: 'integer', min: 1, max: 50, desc: 'set number, from 1' },
      date: { type: 'date' }
    },
    say: a => `Change ${which(a)} of ${a.exercise}${day(a.date)} to ${[a.weight != null ? num(a.weight) + (a.unit || '') : '', a.reps != null ? a.reps + ' reps' : ''].filter(Boolean).join(' x ') || 'the new numbers'}`
  },
  {
    name: 'delete_set',
    description: 'Delete a logged set (default: the last one)',
    params: {
      exercise: { type: 'string', required: true },
      set: { type: 'integer', min: 1, max: 50, desc: 'set number, from 1' },
      date: { type: 'date' }
    },
    say: a => `Delete ${which(a)} of ${a.exercise}${day(a.date)}`
  },
  {
    name: 'finish_workout',
    description: 'Finish and save the workout in progress',
    params: {},
    say: () => 'Finish the workout'
  },
  {
    name: 'log_body_weight',
    description: 'Log a body weight reading in kg',
    params: { kg: { type: 'number', required: true, min: 20, max: 500 }, date: { type: 'date' } },
    say: a => `Log body weight ${num(a.kg)} kg${day(a.date)}`
  },
  {
    name: 'add_note',
    description: 'Add a note to the workout in progress (or to an exercise in it)',
    params: { text: { type: 'string', required: true }, exercise: { type: 'string' } },
    say: a => `Add a note${a.exercise ? ' to ' + a.exercise : ''}: "${a.text}"`
  },
  {
    name: 'create_routine',
    description: 'Save a new routine; exercises is a list of {exercise, sets, reps}',
    params: { name: { type: 'string', required: true }, exercises: { type: 'array', required: true } },
    say: a => `Create the routine "${a.name}" with ${(a.exercises || []).length} exercises`
  },
  {
    name: 'show_progress',
    description: 'Show a chart of how an exercise is going',
    params: {
      exercise: { type: 'string', required: true },
      metric: { type: 'string', enum: ['e1rm', 'top_set', 'volume'] },
      days: { type: 'integer', enum: [30, 90, 365] }
    },
    say: a => `Show ${a.exercise} progress (${(a.metric || 'e1rm') === 'e1rm' ? 'estimated 1RM' : (a.metric || '').replace('_', ' ')}, ${a.days || 90} days)`
  },
  {
    name: 'show_activity',
    description: 'Show how many workouts were done over the last days',
    params: { days: { type: 'integer', min: 1, max: 365 } },
    say: a => `Show training activity for the last ${a.days || 30} days`
  }
]

/** The tools as `ask()` takes them. */
export const GYM_TOOLS = GYM_TOOL_DEFS
export const sayOf = (action, tools = GYM_TOOL_DEFS) => describe(action, tools)

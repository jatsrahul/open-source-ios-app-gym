// The short `context` line the model sees for the screen the person is on ("Screen: ..." in the
// system text, oss-ai-core.js): where they are, the workout in progress and the exercise in front
// of them. A phone-sized model reads this on every message, so it stays to a sentence or two and
// carries no history, no weights and nothing else from the profile.
import { exerciseNameText } from './format.ts'
import { EXIDX } from './exercises.ts'
import { isWarmupRow } from './workout-model.ts'

const SCREENS = [
  ['/home', 'Home'], ['/workout', 'Workout'], ['/plan/r/', 'Routine editor'], ['/plan', 'Plan'],
  ['/stats', 'Stats'], ['/history', 'History'], ['/library', 'Exercise library'], ['/muscles', 'Muscles'],
  ['/measurements', 'Measurements'], ['/progress-photos', 'Progress photos'], ['/checkin', 'Check-in'],
  ['/settings', 'Settings'], ['/tools', 'Tools'], ['/journal', 'Journal'], ['/coach', 'Coach'],
]
export const screenName = pathname => (SCREENS.find(([p]) => String(pathname || '').startsWith(p)) || [null, 'the app'])[1]

const nameOf = id => (EXIDX[id] ? exerciseNameText(EXIDX[id]) : id)

/** One short line: the screen, the workout running, its current exercise, the routine open. */
export function screenContext(S, pathname) {
  const parts = [screenName(pathname)]
  const A = S && S.active
  if (A && Array.isArray(A.entries)) {
    const cur = A.entries[A.cur]
    parts.push(`workout in progress "${A.name || 'Workout'}" with ${A.entries.length} exercises`)
    if (cur && pathname && String(pathname).startsWith('/workout')) {
      const work = (cur.sets || []).filter(r => !isWarmupRow(r))
      parts.push(`current exercise ${nameOf(cur.id)} (${work.filter(r => r.done).length} of ${work.length} sets done)`)
    }
  } else parts.push('no workout running')
  const m = /^\/plan\/r\/([^/?#]+)/.exec(pathname || '')
  const r = m && (S.routines || []).find(x => x && x.id === decodeURIComponent(m[1]))
  if (r) parts.push(`routine "${r.name}"`)
  parts.push(`weights in ${S && S.unit === 'lb' ? 'lb' : 'kg'}`)
  return parts.join(', ').slice(0, 300)
}

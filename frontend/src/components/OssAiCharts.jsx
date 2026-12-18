// What the show_* tools draw inside the chat: a progress curve and a training-activity card, made
// from the app's own pieces (LineChart for the curve, the BarRow of Stats for the weekly bars,
// the .tile stat style), so they read as part of Gym. Pure presentation: oss-ai-tools.js worked
// the numbers out.
import LineChart from './LineChart.jsx'
import { BarRow } from './StatBars.jsx'
import { fmtNum, fmtDate } from '../lib/format.ts'
import { t } from '../lib/i18n.js'

const Stat = ({ label, value, sub }) => (
  <div className="oss-ai-stat">
    <div className="oss-ai-stat-v">{value}</div>
    <div className="oss-ai-stat-l">{label}</div>
    {sub ? <div className="oss-ai-stat-s">{sub}</div> : null}
  </div>
)

const signed = n => (n > 0 ? '+' : n < 0 ? '−' : '') + fmtNum(Math.abs(n))

export function ProgressCard({ view }) {
  const { title, label, unit, days, points, stats, metric } = view
  const u = metric === 'volume' ? unit : unit
  return (
    <div className="oss-ai-viz" data-kind="progress">
      <div className="oss-ai-viz-h"><b>{title}</b><span>{t(label)} · {days} {t('days')}</span></div>
      <LineChart points={points} unit={u} h={150} ariaLabel={`${title}, ${label}`} />
      <div className="oss-ai-stats">
        <Stat label={t('Now')} value={fmtNum(stats.last) + ' ' + u} />
        <Stat label={t('Change')} value={signed(stats.change) + ' ' + u} sub={stats.sessions + ' ' + t('sessions')} />
        <Stat label={t('Best')} value={fmtNum(stats.best) + ' ' + u} sub={fmtDate(stats.bestOn)} />
      </div>
    </div>
  )
}

export function ActivityCard({ view }) {
  const { days, stats, weeks } = view
  const top = Math.max(1, ...weeks.map(w => w.n))
  const hrs = stats.minutes >= 60 ? fmtNum(stats.minutes / 60) + ' h' : stats.minutes + ' min'
  return (
    <div className="oss-ai-viz" data-kind="activity">
      <div className="oss-ai-viz-h"><b>{t('Training')}</b><span>{t('Last')} {days} {t('days')}</span></div>
      <div className="oss-ai-stats">
        <Stat label={t('Workouts')} value={stats.workouts} sub={fmtNum(stats.perWeek) + ' / ' + t('week')} />
        <Stat label={t('Active days')} value={stats.activeDays} />
        <Stat label={t('Time')} value={hrs} />
      </div>
      <div className="oss-ai-weeks" role="img" aria-label={t('Workouts per week')}>
        {weeks.map(w => <BarRow key={w.week} label={fmtDate(w.week)} value={w.n} fill={w.n / top} tone="acc" />)}
      </div>
    </div>
  )
}

export default function OssAiView({ view }) {
  if (!view) return null
  return view.kind === 'progress' ? <ProgressCard view={view} /> : view.kind === 'activity' ? <ActivityCard view={view} /> : null
}

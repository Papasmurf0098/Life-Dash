import { useState } from 'react'
import { calculateEarnings, readWeeklyGoal, roundMoney, toLocalDateString, WEEKLY_GOAL_KEY } from './tips'
import { money, shortDate, type weekReport } from './reports'
import { Dialog } from './ShiftDialog'

const dailyAmount = new Intl.NumberFormat('en-US', {
  style: 'currency', currency: 'USD', maximumFractionDigits: 0, minimumFractionDigits: 0,
})

interface Props {
  report: ReturnType<typeof weekReport>
  goal: number
  setGoal: (goal: number) => void
  today: Date
  selectDay: (date: string, hasShifts: boolean) => void
}

export default function WeekPanel({ report, goal, setGoal, today, selectDay }: Props) {
  const [editing, setEditing] = useState(false)
  const [error, setError] = useState('')
  const { start, end, days, previous, elapsed } = report
  const difference = roundMoney(elapsed.projectedEarnings - previous.projectedEarnings)
  const ceiling = Math.max(0, ...days.map(day => day.projectedEarnings))
  const floor = Math.min(0, ...days.map(day => day.projectedEarnings))
  const range = ceiling - floor || 1
  const progress = goal ? Math.max(0, elapsed.projectedEarnings / goal * 100) : 0

  function saveGoal(value: number) {
    try {
      localStorage.setItem(WEEKLY_GOAL_KEY, String(value))
      setGoal(value)
      setEditing(false)
    } catch {
      setError('Couldn’t save this goal. Check available storage.')
    }
  }

  return (
    <section className="st-week" aria-label="Week to date">
      <div className="st-summary">
        <div className="st-row">
          <span className="kicker">Week to date</span>
          <span>{shortDate(start)} – {shortDate(end)}</span>
        </div>
        <strong className="st-total">{money(elapsed.projectedEarnings)}</strong>
        <div>{elapsed.shifts} {elapsed.shifts === 1 ? 'shift' : 'shifts'} · {elapsed.hours.toFixed(2)} hr · {money(elapsed.avgHourly)}/hr</div>
        <p>{previous.shifts
          ? <><b className={difference < 0 ? 'st-loss' : 'st-gain'}>{difference > 0 ? '+' : ''}{money(difference)}</b> vs. same days last week</>
          : 'Pre-tax earnings since Friday'}</p>
        <div className="st-goal">
          <div className="st-row">
            <span>{goal ? `${money(goal)} weekly goal` : 'Weekly goal'}</span>
            <button className="st-text" onClick={() => { setError(''); setEditing(true) }}>{goal ? 'Edit goal' : 'Set goal'}</button>
          </div>
          {!!goal && <>
            <progress aria-label="Weekly earnings goal" value={Math.min(100, progress)} max="100" />
            <small>{Math.floor(progress)}% · {progress >= 100 ? 'Goal reached' : money(goal - elapsed.projectedEarnings) + ' to go'}</small>
          </>}
        </div>
      </div>
      <div className="st-days" aria-label="Daily projected earnings">
        {days.map(({ day, key, shifts, projectedEarnings }) => (
          <button key={key} className="st-day" aria-current={key === toLocalDateString(today) ? 'date' : undefined}
            aria-label={shifts ? `View ${shortDate(day)} shifts, ${money(projectedEarnings)}` : `Log shift for ${shortDate(day)}`}
            onClick={() => selectDay(key, !!shifts)}>
            <small title={shifts ? money(projectedEarnings) : 'Log shift'}>{shifts ? dailyAmount.format(projectedEarnings) : '+'}</small>
            <span className="st-rail">
              <i className={projectedEarnings < 0 ? 'negative' : ''}
                style={{ height: Math.abs(projectedEarnings) / range * 100 + '%', bottom: (Math.min(projectedEarnings, 0) - floor) / range * 100 + '%' }} />
            </span>
            <span>{day.toLocaleDateString('en-US', { weekday: 'short' })}</span>
            <b>{day.getDate()}</b>
          </button>
        ))}
      </div>
      {editing && <Dialog title="Weekly earnings goal" close={() => setEditing(false)}>
        <form className="st-stack" onSubmit={event => {
          event.preventDefault()
          saveGoal(readWeeklyGoal(new FormData(event.currentTarget).get('goal')))
        }}>
          <label className="field"><span>Pre-tax target ($) · Friday to Thursday</span>
            <input type="number" name="goal" inputMode="decimal" required min="0.01" step="0.01" defaultValue={goal || ''} />
          </label>
          {error && <p role="alert">{error}</p>}
          <div className="st-row">
            <button className="st-primary">Save goal</button>
            {!!goal && <button type="button" className="st-text" onClick={() => saveGoal(0)}>Remove goal</button>}
          </div>
        </form>
      </Dialog>}
    </section>
  )
}

export function ShiftPlanner({ remaining }: { remaining: number }) {
  const [customTarget, setTarget] = useState<string | null>(null)
  const target = customTarget ?? (remaining > 0 ? String(remaining) : '')
  const [hours, setHours] = useState('6')
  const [count, setCount] = useState('1')
  const [food, setFood] = useState('')
  const [liquor, setLiquor] = useState('')
  const planned = calculateEarnings(Number(hours), 0, Number(food), Number(liquor))
  const perShift = Math.ceil(Math.round(Number(target) * 100) / Number(count)) / 100
  const required = Math.max(0, roundMoney(perShift - planned.projectedEarnings))
  const valid = Number(hours) > 0 && Number(count) > 0 && Number.isInteger(Number(count)) &&
    Number(target) > 0 && Number(food) >= 0 && Number(liquor) >= 0

  function input(label: string, value: string, update: (value: string) => void, whole = false) {
    return <label className="field"><span>{label}</span>
      <input type="number" inputMode={whole ? 'numeric' : 'decimal'} min={whole ? 1 : 0} step={whole ? 1 : 0.01}
        value={value} onChange={event => update(event.target.value)} />
    </label>
  }

  return (
    <section className="st-panel">
      <h2>How much do I need in tips?</h2>
      <p>Plan equal shifts using $12/hr, 2% food tip-out and 8% liquor tip-out. Estimates stay out of shift history.</p>
      <div className="st-form">
        {input('Earnings needed ($)', target, setTarget)}
        {input('Shifts left', count, setCount, true)}
        {input('Hours per shift', hours, setHours)}
        <div>{remaining > 0 && <button className="st-text" onClick={() => setTarget(null)}>Use weekly gap · {money(remaining)}</button>}</div>
        {input('Food sales per shift ($)', food, setFood)}
        {input('Liquor sales per shift ($)', liquor, setLiquor)}
        <div className="st-receipt field--wide" aria-live="polite">
          {valid ? <>
            <span>Base pay per shift <b>{money(planned.basePay)}</b></span>
            <span>Tip-out per shift <b>−{money(planned.tipOut)}</b></span>
            <strong>Gross tips needed per shift <b>{money(required)}</b></strong>
            <span>Gross tips per hour <b>{money(required / Number(hours))}</b></span>
          </> : 'Enter a positive target, a whole number of shifts, hours and nonnegative sales.'}
        </div>
      </div>
    </section>
  )
}

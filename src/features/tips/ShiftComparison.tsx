import { useState } from 'react'
import { money, localDay, offsetDay, shortDate } from './reports'
import { SERVICES, toLocalDateString, type ShiftEntry } from './tips'
import { comparableShifts, estimateOffer, goalScenario, historyWindow } from './scenarios'

interface Props {
  entries: ShiftEntry[]
  today: string
  weekEnd: string
  earned: number
  goal: number
}

export default function ShiftComparison({ entries, today, weekEnd, earned, goal }: Props) {
  const sections = [...new Set(entries.map(entry => entry.section))].sort()
  const { from, through } = historyWindow(today)
  const [options, setOptions] = useState(() => [0, 1].map(index => ({
    date: toLocalDateString(offsetDay(localDay(today), index)),
    section: entries.at(-1)?.section ?? '',
    service: entries.at(-1)?.service || 'Dinner',
    hours: '6', manual: '', include: false, confirmed: false,
  })))

  const [both, setBoth] = useState(false)
  const results = options.map(option => {
    const offer = { ...option, hours: Number(option.hours) }
    const sample = comparableShifts(entries, offer, today)
    const estimate = estimateOffer(entries, offer, today)
    const expected = estimate?.median ?? (option.manual === '' ? NaN : Number(option.manual))
    const inWeek = offer.date >= today && offer.date <= weekEnd
    const eligible = inWeek && offer.hours > 0 && offer.hours < 24 && Number.isFinite(expected) &&
      (estimate !== null || expected >= 0)
    const overlap = entries.some(entry => entry.date === offer.date && entry.section === offer.section &&
      entry.service === offer.service)
    const selected = eligible && option.include && (!overlap || option.confirmed)
    return { sample, estimate, expected, hours: offer.hours, inWeek, eligible, overlap, selected }
  })

  const selected = results.filter(result => result.selected)
  const sameDay = selected.length === 2 && options[0].date === options[1].date
  const scenario = selected.length && (!sameDay || both) ? goalScenario(goal, earned, selected) : null

  return (
    <section className="st-panel">
      <h2>Compare shifts</h2>
      <p>Compare the same weekday, section and service over 12 completed weeks, {shortDate(localDay(from))} – {shortDate(localDay(through))}. Estimates use historical pre-tax hourly pay.</p>
      <div className="st-comparison">
        {options.map((option, index) => {
          const { sample, estimate, eligible, inWeek, overlap } = results[index]
          function edit(patch: Partial<typeof option>) {
            setBoth(false)
            setOptions(options.with(index, { ...option, manual: '', include: false, confirmed: false, ...patch }))
          }
          return <fieldset className="st-stack" key={index}>
            <legend>Shift {index === 0 ? 'A' : 'B'}</legend>
            <label className="field"><span>Date</span>
              <input type="date" min={today} value={option.date} onChange={event => edit({ date: event.target.value })} />
            </label>
            <label className="field"><span>Section</span>
              <select value={option.section} onChange={event => edit({ section: event.target.value })}>
                <option value="">Any new section</option>
                {sections.map(name => <option key={name}>{name}</option>)}
              </select>
            </label>
            <label className="field"><span>Service</span>
              <select value={option.service} onChange={event => edit({ service: event.target.value })}>
                {SERVICES.map(name => <option key={name}>{name}</option>)}
              </select>
            </label>
            <label className="field"><span>Paid hours</span>
              <input type="number" min="0.01" max="23.99" step="0.01" inputMode="decimal" value={option.hours}
                onChange={event => edit({ hours: event.target.value })} />
            </label>
            <details>
              <summary>{sample.length} matching shifts</summary>
              {sample.map(entry => <small key={entry.id}>{entry.date} · {money(entry.hourly)}/hr</small>)}
            </details>
            {estimate ? <div className="st-receipt">
              <strong>Median pay <b>{money(estimate.median)}</b></strong>
              <span>Historical range <b>{money(estimate.low)} – {money(estimate.high)}</b></span>
            </div> : <>
              <small>{sample.length < 3 ? 'Three matches needed for a historical range.' : 'Enter paid hours between 0 and 24.'}</small>
              <label className="field"><span>Manual pre-tax estimate ($)</span>
                <input type="number" min="0" step="0.01" inputMode="decimal" value={option.manual}
                  onChange={event => edit({ manual: event.target.value })} />
              </label>
            </>}
            {goal > 0 && (eligible ? <>
              {overlap && <label><input type="checkbox" checked={option.confirmed}
                onChange={event => { setBoth(false); setOptions(options.with(index, { ...option, confirmed: event.target.checked, include: false })) }} />
                A similar shift is logged. This is a separate shift.</label>}
              <label><input type="checkbox" disabled={overlap && !option.confirmed} checked={option.include}
                onChange={event => { setBoth(false); setOptions(options.with(index, { ...option, include: event.target.checked })) }} />
                Include in this week’s plan</label>
            </> : !inWeek && <small>Choose a date from today through Thursday for this week’s goal.</small>)}
          </fieldset>
        })}
      </div>
      {!goal && <p>Set a weekly goal above to calculate the hours you still need.</p>}
      {goal > 0 && sameDay && <label className="st-confirm"><input type="checkbox" checked={both}
        onChange={event => setBoth(event.target.checked)} /> Both shifts are on the same day. I can work both.</label>}
      {goal > 0 && scenario && <div className="st-receipt st-scenario" aria-live="polite">
        <span>Planned hours <b>{scenario.plannedHours} hr</b></span>
        <span>Expected pay from selected shifts <b>{money(selected.reduce((sum, row) => sum + row.expected, 0))}</b></span>
        <span>Gap to {money(goal)} goal <b>{money(scenario.gap)}</b></span>
        <strong>Extra time at the combined rate <b>{scenario.extraMinutes === null ? 'Rate unavailable' :
          scenario.extraMinutes === 0 ? 'Goal covered' :
          `${Math.floor(scenario.extraMinutes / 60)}h ${scenario.extraMinutes % 60}m`}</b></strong>
      </div>}
    </section>
  )
}

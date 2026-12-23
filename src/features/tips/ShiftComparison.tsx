import { useState } from 'react'
import { money, localDay, offsetDay, shortDate } from './reports'
import { SERVICES, toLocalDateString, type ShiftEntry } from './tips'
import { comparableShifts, estimateOffer, historyWindow } from './scenarios'

interface Props {
  entries: ShiftEntry[]
  today: string
}

export default function ShiftComparison({ entries, today }: Props) {
  const sections = [...new Set(entries.map(entry => entry.section))].sort()
  const { from, through } = historyWindow(today)
  const [options, setOptions] = useState(() => [0, 1].map(index => ({
    date: toLocalDateString(offsetDay(localDay(today), index)),
    section: entries.at(-1)?.section ?? '',
    service: entries.at(-1)?.service || 'Dinner',
    hours: '6', manual: '',
  })))

  const results = options.map(option => {
    const offer = { ...option, hours: Number(option.hours) }
    const sample = comparableShifts(entries, offer, today)
    const estimate = estimateOffer(entries, offer, today)
    return { offer, sample, estimate }
  })

  return (
    <section className="st-panel">
      <h2>Compare shifts</h2>
      <p>Compare the same weekday, section and service over 12 completed weeks, {shortDate(localDay(from))} – {shortDate(localDay(through))}. Estimates use historical pre-tax hourly pay.</p>
      <div className="st-comparison">
        {options.map((option, index) => {
          const { sample, estimate } = results[index]
          function edit(patch: Partial<typeof option>) {
            setOptions(options.with(index, { ...option, manual: '', ...patch }))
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
          </fieldset>
        })}
      </div>
    </section>
  )
}

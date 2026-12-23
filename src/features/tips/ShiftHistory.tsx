import { useRef, useState } from 'react'
import { localDay, money, previewImport, shiftsCsv } from './reports'
import { roundMoney, type ShiftEntry } from './tips'
import { Dialog, type Editor } from './ShiftDialog'

function download(text: string, extension: 'csv' | 'json') {
  const type = extension === 'csv' ? 'text/csv;charset=utf-8' : 'application/json'
  const url = URL.createObjectURL(new Blob([text], { type }))
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = `life-dash-shifts.${extension}`
  anchor.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

interface Props {
  entries: ShiftEntry[]
  filtered: ShiftEntry[]
  edit: (editor: Editor) => void
  track: (shift: ShiftEntry) => void
  remove: (shift: ShiftEntry) => void
  importShifts: (entries: ShiftEntry[], source: ShiftEntry[]) => string
}

function Transfer({ entries, filtered, importShifts }: Pick<Props, 'entries' | 'filtered' | 'importShifts'>) {
  const file = useRef<HTMLInputElement>(null)
  const [preview, setPreview] = useState<(ReturnType<typeof previewImport> & { source: ShiftEntry[] }) | null>(null)
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)

  function confirm(next: ShiftEntry[]) {
    if (!preview) return
    const message = importShifts(next, preview.source)
    setError(message)
    if (!message) setPreview(null)
  }

  return (
    <div>
      <div className="st-tools">
        <button className="st-text" disabled={!filtered.length} onClick={() => download(shiftsCsv(filtered), 'csv')}>Export filtered CSV</button>
        <button className="st-text" onClick={() => download(JSON.stringify(entries, null, 2), 'json')}>Export all JSON</button>
        <button className="st-text" disabled={pending} onClick={() => file.current?.click()}>Import JSON</button>
        <input ref={file} type="file" accept=".json,application/json" hidden onChange={async event => {
          const input = event.currentTarget
          const selected = input.files?.[0]
          if (!selected) return
          input.value = ''
          setPending(true)
          setError('')
          try {
            const data = JSON.parse(await selected.text())
            setPreview({ ...previewImport(data, entries), source: entries })
          } catch (cause) {
            setError(cause instanceof SyntaxError ? 'Choose a valid JSON file.' : String(cause))
          } finally {
            setPending(false)
          }
        }} />
      </div>
      {!preview && error && <p role="alert">{error}</p>}
      {preview && <Dialog title="Review shift import" close={() => { setPreview(null); setError('') }}>
        <p>{preview.shifts.length} in file · {preview.additions.length} new · {preview.shifts.length - preview.additions.length} already on device</p>
        <p>Adding new shifts keeps the saved version of matching IDs. Replace all removes the current {entries.length} shifts and loads this file.</p>
        {error && <p role="alert">{error}</p>}
        <div className="st-row">
          <button className="st-primary" disabled={!preview.additions.length} onClick={() => confirm([...entries, ...preview.additions])}>Add new shifts</button>
          <button className="st-text st-loss" onClick={() => confirm(preview.shifts)}>Replace all shifts</button>
        </div>
      </Dialog>}
    </div>
  )
}

export default function ShiftHistory({ entries, filtered, edit, track, remove, importShifts }: Props) {
  const [sort, setSort] = useState('Newest')
  const ordered = filtered.toReversed()
  if (sort === 'Highest hourly') ordered.sort((a, b) => b.hourly - a.hourly)
  if (sort === 'Highest earnings') ordered.sort((a, b) => b.projectedEarnings - a.projectedEarnings)
  if (sort === 'Most tips') ordered.sort((a, b) => b.tips - a.tips)
  return (
    <section className="st-panel st-history">
      <div className="st-row">
        <h2>Shift history</h2>
        <select aria-label="Sort shifts" value={sort} onChange={event => setSort(event.target.value)}>
          {['Newest', 'Highest hourly', 'Highest earnings', 'Most tips'].map(name => <option key={name}>{name}</option>)}
        </select>
      </div>
      {!ordered.length && <div className="st-empty">
        <strong>{entries.length ? 'No matching shifts' : 'No shifts logged yet'}</strong>
        <p>{entries.length ? 'Try a different date or clear your filters.' : 'Log your first shift to see earnings and tip-outs here.'}</p>
      </div>}
      {ordered.map(entry => (
        <details className="st-entry" key={entry.id}>
          <summary>
            <span className="st-date">{localDay(entry.date).toLocaleDateString('en-US', { weekday: 'short' })}<b>{entry.date.slice(-2)}</b></span>
            <span><b>{entry.section}</b><small>{localDay(entry.date).toLocaleDateString('en-US', { month: 'short', year: 'numeric' })} · {entry.service && entry.service + ' · '}{entry.hours.toFixed(2)} hr</small></span>
            <span className="st-extra">Gross tips<b>{money(entry.tips)}</b></span>
            <span className="st-extra">Tip-out<b>−{money(entry.tipOut)}</b></span>
            <span className="st-earned"><b>{money(entry.projectedEarnings)}</b><small>{money(entry.hourly)}/hr</small></span>
          </summary>
          <div className="st-detail">
            <div className="st-receipt">
              {entry.clock && <span>Clock times <b>{entry.clock.start} – {entry.clock.end} · {entry.clock.breakMinutes}m break</b></span>}
              {entry.guests && <span>Guests <b>{entry.guests}</b></span>}
              <span>Gross tips <b>{money(entry.tips)}</b></span>
              {entry.cashTips !== null && <span>Cash / card <b>{money(entry.cashTips)} / {money(roundMoney(entry.tips - entry.cashTips))}</b></span>}
              <span>Food sales / tip-out <b>{entry.foodSales === null ? '—' : money(entry.foodSales)} / −{money(entry.foodTipOut)}</b></span>
              <span>Liquor sales / tip-out <b>{entry.liquorSales === null ? '—' : money(entry.liquorSales)} / −{money(entry.liquorTipOut)}</b></span>
              <span>Net tips <b>{money(entry.netTips)}</b></span>
              <span>Base pay <b>{money(entry.basePay)}</b></span>
            </div>
            <div>
              {entry.notes && <p>{entry.notes}</p>}
              <small>{entry.tags.join(' · ')}</small>
              <div className="st-tools">
                <button className="st-text" onClick={() => track(entry)}>{entry.settlement ? 'Review payments' : 'Track payment'}</button>
                <button className="st-text" onClick={() => edit({ entry })}>Edit</button>
                <button className="st-text" onClick={() => edit({ entry, copy: true })}>Reuse shift</button>
                <button className="st-text st-loss" onClick={() => remove(entry)}>Delete</button>
              </div>
            </div>
          </div>
        </details>
      ))}
      <Transfer entries={entries} filtered={ordered} importShifts={importShifts} />
    </section>
  )
}

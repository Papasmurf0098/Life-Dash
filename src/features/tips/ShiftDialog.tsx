import { finishDraft, type LiveShift } from './liveShift'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { calculateEarnings, normalizeShift, roundMoney, SERVICES, TIP_TAGS, toLocalDateString, workedMinutes, type ShiftEntry } from './tips'
import { money } from './reports'

export function Dialog({ title, close, children }: { title: string; close: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return (
    <dialog ref={ref} className="shift-dialog" aria-labelledby="shift-dialog-title" onCancel={close}>
      <div className="st-row">
        <h2 id="shift-dialog-title">{title}</h2>
        <button className="st-text" type="button" onClick={close}>Cancel</button>
      </div>
      {children}
    </dialog>
  )
}

export interface Editor {
  live?: LiveShift
  entry?: ShiftEntry
  copy?: boolean
  date?: string
}

interface Props {
  editor: Editor
  entries: ShiftEntry[]
  close: () => void
  save: (shift: ShiftEntry) => string
}

function initialDraft({ entry, copy, date, live }: Editor) {
  const source = live ? finishDraft(live) : entry
  const values = copy ? undefined : entry
  return {
    date: date ?? live?.startDate ?? values?.date ?? toLocalDateString(new Date()),
    section: source?.section ?? '',
    service: source?.service ?? '',
    timed: !!source?.clock,
    start: source?.clock?.start ?? '',
    end: source?.clock?.end ?? '',
    unpaid: String(source?.clock?.breakMinutes ?? ''),
    hours: entry && !entry.clock ? String(entry.hours) : '',
    split: values?.cashTips != null,
    cash: String(values?.cashTips ?? ''),
    card: values?.cashTips != null ? String(roundMoney(values.tips - values.cashTips)) : '',
    tips: String(values?.tips ?? ''),
    food: String(values?.foodSales ?? ''),
    liquor: String(values?.liquorSales ?? ''),
    guests: String(values?.guests ?? ''),
    notes: values?.notes ?? '',
    tags: values?.tags ?? [],
  }
}

export default function ShiftDialog({ editor, entries, close, save }: Props) {
  const [draft, setDraft] = useState(() => initialDraft(editor))
  const [error, setError] = useState('')
  const { entry, copy } = editor
  const editing = entry && !copy
  const original = editor.live ? finishDraft(editor.live).clock : entry?.clock
  const sameTimes = !copy && original && draft.start === original.start && draft.end === original.end &&
    Number(draft.unpaid) === original.breakMinutes && draft.date === (editor.live?.startDate ?? entry?.date)
  const clock = draft.timed ? {
    start: draft.start, end: draft.end, breakMinutes: Number(draft.unpaid),
    elapsedMinutes: sameTimes ? original.elapsedMinutes : undefined,
  } : null
  const minutes = clock && workedMinutes(clock)
  const hours = draft.timed ? (minutes ?? 0) / 60 : Number(draft.hours)
  const tips = draft.split ? roundMoney(Number(draft.cash) + Number(draft.card)) : Number(draft.tips)
  const preview = calculateEarnings(hours, tips, Number(draft.food), Number(draft.liquor))
  const similar = entries.some(item => item.id !== (editing ? entry.id : undefined) &&
    item.date === draft.date && item.section.toLowerCase() === draft.section.trim().toLowerCase() &&
    item.hours === hours && item.tips === tips)

  function field(name: Exclude<keyof typeof draft, 'tags' | 'timed' | 'split'>, label: string, type = 'number', required = false) {
    const number = type === 'number'
    const whole = name === 'guests' || name === 'unpaid'
    return (
      <label className="field">
        <span>{label}</span>
        <input type={type} required={required} value={String(draft[name])}
          min={number ? (name === 'hours' ? 0.01 : name === 'guests' ? 1 : 0) : undefined}
          inputMode={number ? (whole ? 'numeric' : 'decimal') : undefined}
          step={number ? (whole ? 1 : 0.01) : undefined}
          list={name === 'section' ? 'shift-sections' : undefined}
          onChange={event => setDraft({ ...draft, [name]: event.target.value })} />
      </label>
    )
  }

  return (
    <Dialog title={editor.live ? 'Finish shift' : editing ? 'Edit shift' : copy ? 'Reuse shift' : 'Log shift'} close={close}>
      {copy && <p>Section, service and hours copied. Enter the new shift’s earnings.</p>}
      <form className="st-form" onSubmit={event => {
        event.preventDefault()
        if (clock && !minutes) return setError('Check the times and unpaid break. Paid time must be positive and under 24 hours.')
        const shift = normalizeShift({
          settlement: editing ? entry.settlement : undefined,
          id: editing ? entry.id : editor.live?.id,
          date: draft.date, section: draft.section, service: draft.service, hours, clock,
          tips, cashTips: draft.split ? Number(draft.cash) : null,
          foodSales: draft.food, liquorSales: draft.liquor, guests: draft.guests, notes: draft.notes, tags: draft.tags,
        })
        if (!shift) return setError('Enter a section, valid hours and tips.')
        const message = save(shift)
        if (message) setError(message)
      }}>
        {field('date', 'Date', 'date', true)}
        {field('section', 'Section', 'text', true)}
        <datalist id="shift-sections">
          {[...new Set(entries.map(item => item.section))].sort().map(name => <option key={name} value={name} />)}
        </datalist>
        <label className="field"><span>Service</span>
          <select value={draft.service} onChange={event => setDraft({ ...draft, service: event.target.value })}>
            <option value="">Unspecified</option>
            {SERVICES.map(service => <option key={service}>{service}</option>)}
          </select>
        </label>
        {field('guests', 'Guests (optional)')}
        <div className="st-row field--wide">
          <h3>Time worked</h3>
          <label><input type="checkbox" checked={draft.timed} onChange={event => setDraft({ ...draft, timed: event.target.checked })} /> Use clock times</label>
        </div>
        {draft.timed ? <>
          {field('start', 'Clock in', 'time', true)}
          {field('end', 'Clock out', 'time', true)}
          {field('unpaid', 'Unpaid break (min)')}
          <output>{minutes ? `${Math.floor(minutes / 60)}h ${minutes % 60}m paid${draft.end < draft.start ? ' · overnight' : ''}` : 'Enter times under 24 hours apart'}</output>
        </> : <div className="field--wide">{field('hours', 'Hours worked', 'number', true)}</div>}
        <div className="st-row field--wide">
          <h3>Gross tips</h3>
          <label><input type="checkbox" checked={draft.split} onChange={event => setDraft({ ...draft, split: event.target.checked })} /> Split cash &amp; card</label>
        </div>
        {draft.split ? <>
          {field('cash', 'Cash tips', 'number', true)}
          {field('card', 'Card tips', 'number', true)}
        </> : <div className="field--wide">{field('tips', 'Tips before tip-out', 'number', true)}</div>}
        {field('food', 'Food sales · 2%')}
        {field('liquor', 'Liquor sales · 8%')}
        <small className="field--wide">Sales are optional. Enter both, including zeros, for tip rate.</small>
        <div className="field--wide">{field('notes', 'Notes (optional)', 'text')}</div>
        <fieldset className="chip-field field--wide">
          <legend>Tags</legend>
          <div className="chip-row">
            {TIP_TAGS.map(tag => {
              const selected = draft.tags.includes(tag)
              return <button key={tag} className={selected ? 'choice-chip is-active' : 'choice-chip'} type="button" aria-pressed={selected}
                onClick={() => setDraft({ ...draft, tags: selected ? draft.tags.filter(value => value !== tag) : [...draft.tags, tag] })}>{tag}</button>
            })}
          </div>
        </fieldset>
        <div className="st-receipt field--wide" aria-live="polite">
          <span>Gross tips <b>{money(tips)}</b></span>
          <span>Food / liquor tip-out <b>−{money(preview.foodTipOut)} / −{money(preview.liquorTipOut)}</b></span>
          <span>Base pay · $12/hr <b>{money(preview.basePay)}</b></span>
          <span>Hourly earnings <b>{money(preview.hourly)}</b></span>
        </div>
        <div className="st-submit field--wide">
          {similar && <p role="alert">Another shift matches this date, section, hours and tips.</p>}
          {error && <p role="alert">{error}</p>}
          <span>Pre-tax <b>{money(preview.projectedEarnings)}</b></span>
          <button className="st-primary" type="submit">{editing ? 'Update shift' : 'Save shift'}</button>
        </div>
      </form>
    </Dialog>
  )
}

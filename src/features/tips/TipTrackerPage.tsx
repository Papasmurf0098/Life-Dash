import ShiftComparison from './ShiftComparison'
import PaymentsPanel from './PaymentsPanel'
import SettlementEditor from './SettlementEditor'
import { loadLiveShift, withShiftLock, writeClock, type LiveShift } from './liveShift'
import { useEffect, useRef, useState } from 'react'
import Icon from '../../shared/Icon'
import { aggregateShifts, loadShiftEntries, loadWeeklyGoal, roundMoney, saveShiftEntries, SERVICES, TIP_STORAGE_KEY, TIP_TAGS, toLocalDateString, type ShiftEntry } from './tips'
import { filterShifts, initialFilters, localDay, money, weekReport } from './reports'
import WeekPanel, { ShiftPlanner } from './WeekPanel'
import ShiftDialog, { type Editor } from './ShiftDialog'
import ShiftHistory from './ShiftHistory'
import LiveShiftPanel from './LiveShiftPanel'
import Insights from './Insights'
import './tracker.css'

interface FiltersProps {
  entries: ShiftEntry[]
  filters: typeof initialFilters
  update: (next: typeof initialFilters) => void
}

function Filters({ entries, filters, update }: FiltersProps) {
  const [expanded, setExpanded] = useState(false)
  const sections = new Set(entries.map(entry => entry.section))
  if (filters.section) sections.add(filters.section)
  const selected = [filters.section, filters.service, filters.tag].filter(Boolean)
  const custom = filters.period === 'Custom'

  function select(name: 'section' | 'tag' | 'service', label: string, options: readonly string[]) {
    return <select aria-label={`Filter by ${name}`} value={filters[name]} onChange={event => update({ ...filters, [name]: event.target.value })}>
      <option value="">{label}</option>
      {options.map(option => <option key={option}>{option}</option>)}
    </select>
  }

  return (
    <div className="st-filters">
      <div className="st-query">
        <input type="search" aria-label="Search shifts" placeholder="Search shifts, notes or tags" value={filters.search}
          onChange={event => update({ ...filters, search: event.target.value })} />
        <select aria-label="Date range" value={filters.period} onChange={event => update({ ...filters, period: event.target.value })}>
          {['All time', 'This week', 'Last week', 'This month', 'Custom'].map(period => <option key={period}>{period}</option>)}
        </select>
        <button className="st-outline" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
          Filters{selected.length ? ` (${selected.length})` : ''}
        </button>
      </div>
      {custom && <div className="st-tools">
        <label className="field"><span>From</span><input type="date" value={filters.from} onChange={event => update({ ...filters, from: event.target.value })} /></label>
        <label className="field"><span>Through</span><input type="date" value={filters.to} onChange={event => update({ ...filters, to: event.target.value })} /></label>
      </div>}
      {custom && filters.to && filters.from > filters.to && <p role="alert">Choose an end date on or after the start.</p>}
      {expanded && <div className="st-tools">
        {select('section', 'All sections', [...sections].sort())}
        {select('service', 'All services', SERVICES)}
        {select('tag', 'All tags', TIP_TAGS)}
      </div>}
      {(filters.period !== 'All time' || selected.length > 0 || filters.search) && <div className="st-tools">
        <small>{selected.join(' · ')}</small>
        <button className="st-text" onClick={() => update(initialFilters)}>Clear filters</button>
      </div>}
    </div>
  )
}

export default function TipTrackerPage() {
  const [goal, setGoal] = useState(loadWeeklyGoal)
  const [entries, setEntries] = useState(loadShiftEntries)
  const snapshot = useRef<string | null>(localStorage.getItem(TIP_STORAGE_KEY))
  const [day, setDay] = useState(() => toLocalDateString(new Date()))
  const [filters, setFilters] = useState(initialFilters)
  const [tab, setTab] = useState('History')
  const [paymentEntry, setPaymentEntry] = useState<ShiftEntry | null>(null)
  const [editor, setEditor] = useState<Editor | null>(null)
  const [undo, setUndo] = useState<ShiftEntry[] | null>(null)
  const undoClock = useRef<LiveShift | null>(null)
  const [status, setStatus] = useState('')
  const today = localDay(day)
  const report = weekReport(entries, today)
  const filtered = filterShifts(entries, filters, today)
  const totals = aggregateShifts(filtered)

  useEffect(() => {
    const refreshDay = () => setDay(toLocalDateString(new Date()))
    const timer = window.setInterval(refreshDay, 60000)
    window.addEventListener('focus', refreshDay)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('focus', refreshDay)
    }
  }, [])

  async function commit(next: ShiftEntry[], message: string, reversible = true, live?: LiveShift) {
    const sorted = next.toSorted((a, b) => a.date.localeCompare(b.date))
    const expected = snapshot.current
    try {
      return await withShiftLock(() => {
        if (localStorage.getItem(TIP_STORAGE_KEY) !== expected) {
          return 'Shifts changed. Reload the tracker before saving.'
        }
        if (live) {
          const latest = loadLiveShift()
          if (latest?.id !== live.id || latest.revision !== live.revision || entries.some(item => item.id === live.id)) {
            return 'Clock changed. Close this editor and review the latest shift.'
          }
        }
        saveShiftEntries(sorted)
        snapshot.current = localStorage.getItem(TIP_STORAGE_KEY)
        let notice = message
        try {
          if (live) writeClock(null, live)
          if (!reversible && undoClock.current && !loadLiveShift()) writeClock(undoClock.current, null)
        } catch {
          notice = message + '. Check the clock before starting another shift.'
        }
        undoClock.current = live ?? null
        setEntries(sorted)
        setUndo(reversible ? entries : null)
        setStatus(notice)
        return ''
      })
    } catch {
      return 'Unable to save shifts. Check device storage and try again.'
    }
  }

  async function save(shift: ShiftEntry) {
    const editing = editor?.entry && !editor.copy
    const next = editing ? entries.map(item => item.id === shift.id ? shift : item) : [...entries, shift]
    const error = await commit(next, editing ? 'Shift updated' : 'Shift saved', true, editor?.live)
    if (!error) {
      if (!filterShifts([shift], filters, today).length) setFilters(initialFilters)
      setEditor(null)
      setTab('History')
    }
    return error
  }

  return (
    <div className="feature-page tips-page">
      <header className="st-row st-header">
        <div><h1>Shift Tracker</h1><small>Pre-tax projections · Separate from Budget</small></div>
        <button className="st-primary" onClick={() => setEditor({})}><Icon name="plus" size={18} />Log shift</button>
      </header>
      <LiveShiftPanel savedIds={new Set(entries.map(entry => entry.id))} review={live => setEditor({ live })}
        openSaved={id => setEditor({ entry: entries.find(entry => entry.id === id) })} />
      <WeekPanel report={report} goal={goal} setGoal={setGoal} today={today} selectDay={(date, hasShifts) => {
        if (!hasShifts) return setEditor({ date })
        setFilters({ ...initialFilters, period: 'Custom', from: date, to: date })
        setTab('History')
      }} />
      <nav className="st-tabs" aria-label="Shift tools">
        {['History', 'Payments', 'Insights', 'Planner'].map(name =>
          <button key={name} aria-pressed={tab === name} onClick={() => setTab(name)}>{name}</button>,
        )}
      </nav>
      {status && <div className="st-notice st-row" role="status">
        {status}
        {undo && <button className="st-text" onClick={async () => {
          const error = await commit(undo, 'Change undone', false)
          if (error) setStatus(error)
        }}>Undo</button>}
        <button className="st-text" onClick={() => setStatus('')}>Dismiss</button>
      </div>}
      {tab === 'Planner' ? <>
        <ShiftComparison entries={entries} today={day} goal={goal} earned={report.elapsed.projectedEarnings} weekEnd={toLocalDateString(report.end)} />
        <ShiftPlanner remaining={goal ? roundMoney(goal - report.elapsed.projectedEarnings) : 0} />
      </> : <>
        <Filters entries={entries} filters={filters} update={setFilters} />
        {tab === 'Payments' ? <PaymentsPanel entries={filtered} track={setPaymentEntry} /> : <>
        <section aria-label="Filtered totals" className="st-stats">
          <div>Projected pay<b>{money(totals.projectedEarnings)}</b><small>{totals.shifts} {totals.shifts === 1 ? 'shift' : 'shifts'} · {totals.hours.toFixed(2)} hr</small></div>
          <div>Net tips<b>{money(totals.netTips)}</b><small>{money(totals.tips)} gross · −{money(totals.tipOut)} tip-out</small></div>
          <div>Base pay<b>{money(totals.basePay)}</b><small>$12 per hour</small></div>
          <div>Hourly pay<b>{totals.shifts ? money(totals.avgHourly) : '—'}</b><small>Including tips</small></div>
        </section>
        {tab === 'Insights'
          ? <Insights entries={entries} filtered={filtered} totals={totals} today={today} />
          : <ShiftHistory entries={entries} filtered={filtered} edit={setEditor} track={setPaymentEntry}
              remove={async shift => {
                const error = await commit(entries.filter(item => item.id !== shift.id), 'Shift deleted')
                if (error) setStatus(error)
                else if (filters.section && !entries.some(item => item.id !== shift.id && item.section === filters.section)) {
                  setFilters({ ...filters, section: '' })
                }
              }}
              importShifts={async (next, source) => {
                if (source !== entries) return 'History changed. Choose your file again to review the updated totals.'
                const error = await commit(next, 'Shifts imported')
                if (!error) setFilters(initialFilters)
                return error
              }} />}
        </>}
      </>}
      {paymentEntry && <SettlementEditor entry={paymentEntry} close={() => setPaymentEntry(null)}
        save={updated => commit(entries.map(entry => entry.id === updated.id ? updated : entry), 'Payments saved')} />}
      {editor && <ShiftDialog editor={editor} close={() => setEditor(null)} entries={entries} save={save} />}
    </div>
  )
}

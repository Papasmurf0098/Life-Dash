import { useEffect, useState } from 'react'
import { finishDraft, clockLabel, LIVE_KEY, loadLiveShift, paidMinutes, saveLiveShift, type LiveShift } from './liveShift'
import { Dialog } from './ShiftDialog'
import { SERVICES, toLocalDateString } from './tips'

function readClock() {
  try { return loadLiveShift() } catch { return undefined }
}

interface Props {
  savedIds: Set<string>
  review: (draft: LiveShift) => void
  openSaved: (id: string) => void
}

export default function LiveShiftPanel({ savedIds, review, openSaved }: Props) {
  const [draft, setDraft] = useState(readClock)
  const [now, setNow] = useState(Date.now)
  const [dialog, setDialog] = useState<{
    mode: 'start' | 'breaks' | 'discard', id?: string, revision?: number
  } | null>(null)
  const mode = dialog?.mode
  const stale = dialog && (dialog.id !== draft?.id || dialog.revision !== draft?.revision)

  function setMode(mode: 'start' | 'breaks' | 'discard' | null) {
    setDialog(mode && { mode, id: draft?.id, revision: draft?.revision })
  }
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  function refresh() {
    setDraft(readClock())
    setNow(Date.now())
  }

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    const sync = (event: StorageEvent) => {
      if (!event.key || event.key === LIVE_KEY) refresh()
    }
    window.addEventListener('storage', sync)
    window.addEventListener(LIVE_KEY, refresh)
    window.addEventListener('focus', refresh)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('storage', sync)
      window.removeEventListener(LIVE_KEY, refresh)
      window.removeEventListener('focus', refresh)
    }
  }, [])

  if (draft === undefined) return <p role="alert">The saved clock is unreadable. You can still log shifts manually.</p>

  const last = draft?.breaks.at(-1)
  const paused = last?.endMs === null
  let minutes = 0
  let invalid = ''
  try {
    if (draft) minutes = paidMinutes(draft, now)
  } catch (cause) {
    invalid = String(cause)
  }

  async function change(next: LiveShift | null) {
    setBusy(true)
    try {
      if (next?.endMs) finishDraft(next)
      await saveLiveShift(next, draft ?? null)
      setMode(null)
      setError('')
      if (next?.endMs && !draft?.endMs) review(next)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not save the clock.')
    } finally {
      setBusy(false)
    }
  }

  function update(patch: Partial<LiveShift>) {
    if (draft) return change({ ...draft, ...patch, revision: draft.revision + 1 })
  }

  const warning = error && <div role="alert">{error} <button type="button" className="st-text"
    onClick={() => { refresh(); setMode(null); setError('') }}>Load latest</button></div>

  return (
    <section className="st-live" aria-label="Shift clock">
      {draft && savedIds.has(draft.id) ? <div className="st-row">
        <b>This shift is already saved.</b>
        <button className="st-text" onClick={() => openSaved(draft.id)}>Open saved shift</button>
        <button className="st-outline" onClick={() => change(null)}>Clear clock</button>
      </div> : draft ? <>
        <div className="st-row">
          <div><b>{draft.section} · {draft.endMs ? 'Ready to review' : paused ? 'On break' : 'On shift'}</b>
            <small>{draft.startDate} · Started {clockLabel(draft.startMs, draft.timeZone)} · {draft.breaks.length} breaks</small>
          </div>
          <strong>{Math.floor(minutes / 60)}h {minutes % 60}m paid</strong>
        </div>
        {invalid && <p role="alert">{invalid}</p>}
        <div className="st-tools">
          {draft.endMs ? <button className="st-primary" disabled={!!invalid || minutes < 1} onClick={() => review(draft)}>Review shift</button> : <>
          <button className="st-primary" disabled={busy || !!invalid || paused || minutes < 1}
            onClick={() => update({ endMs: Date.now() })}>Finish shift</button>
          <button className="st-outline" disabled={busy || !!invalid} onClick={() => {
            const time = Date.now()
            const breaks = paused
              ? [...draft.breaks.slice(0, -1), { ...last, endMs: time }]
              : [...draft.breaks, { startMs: time, endMs: null }]
            void update({ breaks })
          }}>{paused ? 'Resume' : 'Start break'}</button>
          {paused && <small>Resume to end the break before finishing.</small>}
          {!paused && !minutes && <small>Finish after one paid minute.</small>}
          </> }
          {!!draft.breaks.length && <button className="st-text" onClick={() => setMode('breaks')}>Edit breaks</button>}
          <button className="st-text st-loss" onClick={() => setMode('discard')}>Discard clock</button>
        </div>
      </> : <div className="st-row"><span>Working now?</span><button className="st-outline" onClick={() => setMode('start')}>Start shift</button></div>}
      {!mode && warning}
      {mode && <Dialog title={mode === 'start' ? 'Start shift' : mode === 'breaks' ? 'Edit breaks' : 'Discard this clock?'} close={() => { setMode(null); setError('') }}>
        {stale ? <p role="alert">Clock changed in another tab. Cancel to review the latest clock.</p> :
        <form className="st-stack" onSubmit={event => {
          event.preventDefault()
          const form = new FormData(event.currentTarget)
          if (mode === 'discard') return void change(null)
          if (mode === 'start') {
            const start = new Date()
            const section = String(form.get('section')).trim()
            if (!section) return setError('Enter a section.')
            return void change({
              id: crypto.randomUUID(), revision: 1, section, service: String(form.get('service')),
              startDate: toLocalDateString(start), startMs: start.getTime(),
              timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone, breaks: [], endMs: null,
            })
          }
          if (!draft) return
          const breaks = draft.breaks.flatMap((pause, index) => {
            if (form.has('remove' + index)) return []
            const endMs = pause.endMs === null ? null : pause.startMs + Number(form.get('duration' + index)) * 60000
            return [{ ...pause, endMs }]
          })
          void update({ breaks })
        }}>
          {mode === 'start' && <>
            <label className="field"><span>Section</span><input required name="section" /></label>
            <label className="field"><span>Service</span><select name="service"><option value="">Unspecified</option>
              {SERVICES.map(name => <option key={name}>{name}</option>)}</select></label>
          </>}
          {mode === 'breaks' && draft?.breaks.map((pause, index) => (
            <div key={index} className="st-row">
              <span>{clockLabel(pause.startMs, draft.timeZone)}</span>
              {pause.endMs === null ? 'In progress' : <label className="field"><span>Minutes</span>
                <input name={'duration' + index} type="number" min="0" step="any" required
                  defaultValue={(pause.endMs - pause.startMs) / 60000} /></label>}
              <label><input name={'remove' + index} type="checkbox" /> Remove</label>
            </div>
          ))}
          {mode === 'discard' && <p>This clears the clock and all recorded breaks.</p>}
          {warning}
          <button className="st-primary" disabled={busy}>{mode === 'start' ? 'Clock in' : mode === 'breaks' ? 'Save breaks' : 'Discard'}</button>
        </form>}
      </Dialog>}
    </section>
  )
}

export const LIVE_KEY = 'life-dash-live-shift-v1'
export interface LiveShift {
  id: string
  startMs: number
  startDate: string
  timeZone: string
  section: string
  service: string
  breaks: { startMs: number, endMs: number | null }[]
  endMs: number | null
  revision: number
}

export function paidMinutes(draft: LiveShift, nowMs: number) {
  const end = draft.endMs ?? nowMs
  const elapsed = end - draft.startMs
  if (!Number.isFinite(elapsed) || elapsed < 0 || elapsed >= 86400000) {
    throw new Error('Check your clock. Review this shift manually if it spans 24 hours or more.')
  }
  let previous = draft.startMs
  let unpaid = 0
  for (const [index, pause] of draft.breaks.entries()) {
    const resume = pause.endMs ?? end
    if (!Number.isFinite(pause.startMs) || !Number.isFinite(resume) ||
      pause.startMs < previous || resume < pause.startMs || resume > end ||
      (pause.endMs === null && (draft.endMs !== null || index !== draft.breaks.length - 1))) {
      throw new Error('Breaks must be in order, within the shift and free of overlaps.')
    }
    unpaid += resume - pause.startMs
    previous = resume
  }
  return Math.floor((elapsed - unpaid) / 60000)
}

export function clockLabel(ms: number, timeZone: string) {
  return new Date(ms).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone })
}

export function loadLiveShift(): LiveShift | null {
  const raw = localStorage.getItem(LIVE_KEY)
  if (!raw) return null
  const draft = JSON.parse(raw)
  if (!draft?.id || !Array.isArray(draft.breaks) || !Number.isFinite(draft.startMs) ||
    !Number.isInteger(draft.revision) || typeof draft.section !== 'string' ||
    draft.breaks.some((pause: LiveShift['breaks'][number]) => !pause || !Number.isFinite(pause.startMs))) {
    throw new Error('The saved clock needs review.')
  }
  clockLabel(draft.startMs, draft.timeZone)
  return draft
}

export async function withShiftLock<T>(operation: () => T): Promise<T> {
  return navigator.locks ? navigator.locks.request(LIVE_KEY, operation) : operation()
}

// Caller holds the same lock for both shift history and the live clock.
export function writeClock(next: LiveShift | null, expected: LiveShift | null) {
  const current = loadLiveShift()
  if (current?.id !== expected?.id || current?.revision !== expected?.revision ||
    (next && expected && (next.id !== expected.id || next.revision !== expected.revision + 1))) {
    throw new Error('Clock changed in another tab. Load latest before continuing.')
  }
  if (next) {
    paidMinutes(next, Date.now())
    localStorage.setItem(LIVE_KEY, JSON.stringify(next))
  } else {
    localStorage.removeItem(LIVE_KEY)
  }
  window.dispatchEvent(new Event(LIVE_KEY))
}

export function saveLiveShift(next: LiveShift | null, expected: LiveShift | null) {
  return withShiftLock(() => writeClock(next, expected))
}

export function finishDraft(draft: LiveShift) {
  if (!draft.endMs || !draft.section.trim()) throw new Error('Finish the clock and enter a section first.')
  const minutes = paidMinutes(draft, draft.endMs)
  if (minutes < 1) throw new Error('A shift needs at least one paid minute.')
  const elapsedMinutes = Math.floor((draft.endMs - draft.startMs) / 60000)
  return {
    id: draft.id, section: draft.section, service: draft.service,
    hours: minutes / 60, date: draft.startDate,
    clock: {
      start: clockLabel(draft.startMs, draft.timeZone),
      end: clockLabel(draft.endMs, draft.timeZone),
      breakMinutes: elapsedMinutes - minutes,
      elapsedMinutes,
    },
  }
}

import { expect, it, vi, afterEach } from 'vitest'
import { finishDraft, loadLiveShift, saveLiveShift, type LiveShift } from './liveShift'
import { normalizeShift, parseShiftEntries } from './tips'

const startMs = Date.parse('2026-12-23T18:00Z')
const after = (minutes: number) => startMs + minutes * 60000
const draft: LiveShift = {
  id: 'once', revision: 3, section: 'Bar', service: 'Dinner', timeZone: 'UTC',
  startMs, startDate: '2026-12-23', endMs: after(420),
  breaks: [{ startMs: after(20), endMs: after(30) }, { startMs: after(180), endMs: after(200) }],
}
afterEach(() => { vi.restoreAllMocks(); localStorage.clear() })

it('finishes once after retry and uses the start date', () => {
  const proposal = finishDraft(draft)
  expect(proposal.hours).toBe(6.5)
  const saved = normalizeShift({ ...proposal, tips: 110 })
  expect(saved).toMatchObject({ id: 'once', basePay: 78, date: '2026-12-23' })
  expect(finishDraft(draft).id).toBe(saved?.id)
})
it('preserves real elapsed minutes on a repeated local hour after export', () => {
  const live = { ...draft, breaks: [], startMs: Date.parse('2026-11-01T01:00-04:00'),
    endMs: Date.parse('2026-11-01T02:00-05:00'), timeZone: 'America/New_York' }
  const [entry] = parseShiftEntries(JSON.parse(JSON.stringify([finishDraft(live)])))
  expect(entry.hours).toBe(2)
  expect(entry.clock?.start).toBe('01:00')
})
it('cancel preserves the draft and storage failure retains input', async () => {
  await saveLiveShift(draft, null)
  finishDraft(draft)
  expect(loadLiveShift()).toEqual(draft)
  vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => { throw Error('blocked') })
  await expect(saveLiveShift(null, draft)).rejects.toThrow('blocked')
  expect(loadLiveShift()).toEqual(draft)
})

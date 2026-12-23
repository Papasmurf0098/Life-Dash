import { expect, it, vi, afterEach } from 'vitest'
import { loadLiveShift, paidMinutes, saveLiveShift, type LiveShift } from './liveShift'

afterEach(() => { vi.restoreAllMocks() })

const startMs = Date.parse('2025-12-23T18:00Z')
const after = (minutes: number) => startMs + minutes * 60000
const draft: LiveShift = {
  id: 'live', revision: 1, section: 'Bar', service: 'Dinner', timeZone: 'UTC',
  startMs, startDate: '2025-12-23', endMs: null,
  breaks: [{ startMs: after(20), endMs: after(30) }, { startMs: after(180), endMs: null }],
}

it('recovers an open break across sleep and midnight and rejects stale changes', async () => {
  vi.spyOn(Date, 'now').mockReturnValue(after(420))
  localStorage.clear()
  await saveLiveShift(draft, null)
  const recovered = loadLiveShift()!
  expect(paidMinutes(recovered, after(420))).toBe(170)
  recovered.breaks[1].endMs = after(200)
  expect(paidMinutes(recovered, after(420))).toBe(390)
  await expect(saveLiveShift(draft, null)).rejects.toThrow(/changed/)
  await expect(saveLiveShift({ ...draft, id: 'other', revision: 2 }, draft)).rejects.toThrow()
})

it('uses real elapsed time across a repeated hour and rejects invalid intervals', () => {
  const start = Date.parse('2026-11-01T01:00-04:00')
  const end = Date.parse('2026-11-01T02:00-05:00')
  expect(paidMinutes({ ...draft, startMs: start, breaks: [] }, end)).toBe(120)
  expect(() => paidMinutes(draft, after(-1))).toThrow()
  expect(() => paidMinutes(draft, after(1440))).toThrow()
  expect(() => paidMinutes({ ...draft, breaks: [...draft.breaks, draft.breaks[0]] }, after(320))).toThrow()
})

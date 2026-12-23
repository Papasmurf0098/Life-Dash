import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { LIVE_KEY, loadLiveShift } from './liveShift'
import { normalizeShift, TIP_STORAGE_KEY } from './tips'
import LiveShiftPanel from './LiveShiftPanel'
import ShiftDialog from './ShiftDialog'
import TipTrackerPage from './TipTrackerPage'

const clock = {
  id: 'first', startMs: Date.now() - 3600000, endMs: null, startDate: '2026-11-01',
  timeZone: 'UTC', revision: 1, section: 'Patio', service: 'Dinner', breaks: [],
}
beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () { this.open = true }
  HTMLDialogElement.prototype.close = function () { this.open = false }
  localStorage.setItem(LIVE_KEY, JSON.stringify(clock))
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  localStorage.clear()
})

it('keeps the repeated hour when correcting only unpaid minutes', async () => {
  const entry = normalizeShift({ date: '2026-11-01', section: 'Bar', tips: 20,
    clock: { start: '00:30', end: '02:30', breakMinutes: 0, elapsedMinutes: 180 } })!
  const save = vi.fn().mockResolvedValue('')
  render(<ShiftDialog editor={{ entry }} entries={[entry]} save={save} close={vi.fn()} />)
  fireEvent.change(screen.getByLabelText('Unpaid break (min)'), { target: { value: '15' } })
  fireEvent.click(screen.getByText('Update shift'))
  expect(save.mock.calls[0][0].hours).toBe(2.75)
})

it('prevents a discard dialog from targeting a replacement clock after focus', async () => {
  render(<LiveShiftPanel savedIds={new Set()} review={vi.fn()} openSaved={vi.fn()} />)
  fireEvent.click(screen.getByText('Discard clock'))
  localStorage.setItem(LIVE_KEY, JSON.stringify({ ...clock, id: 'second' }))
  fireEvent.focus(window)
  const button = screen.queryByText('Discard')
  if (button) await act(async () => { fireEvent.click(button) })
  expect(loadLiveShift()?.id).toBe('second')
})

it('rechecks the frozen clock inside the history write lock', async () => {
  const stopped = { ...clock, endMs: Date.now() }
  localStorage.setItem(LIVE_KEY, JSON.stringify(stopped))
  const request = vi.fn(async (_name: string, callback: () => unknown) => {
    localStorage.setItem(LIVE_KEY, JSON.stringify({ ...stopped, revision: 2 }))
    return callback()
  })
  vi.stubGlobal('navigator', { locks: { request } })
  render(<TipTrackerPage />)
  fireEvent.click(screen.getByText('Review shift'))
  fireEvent.change(screen.getByLabelText('Tips before tip-out'), { target: { value: '25' } })
  fireEvent.click(screen.getByText('Save shift'))
  await waitFor(() => expect(request).toHaveBeenCalled())
  expect(localStorage.getItem(TIP_STORAGE_KEY)).toBeNull()
  expect(loadLiveShift()?.revision).toBe(2)
})

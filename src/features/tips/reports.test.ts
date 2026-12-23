import { describe, expect, it, vi } from 'vitest'
import { buildLifeDashBackup, restoreLifeDashBackup } from '../../shared/backup'
import { filterShifts, initialFilters, localDay, previewImport, rankShifts, serviceStats, shiftsCsv, weekReport } from './reports'
import { loadShiftEntries, loadWeeklyGoal, normalizeShift, parseShiftEntries, saveShiftEntries, TIP_STORAGE_KEY, WEEKLY_GOAL_KEY, workedMinutes } from './tips'

const legacy = { id: 'old', date: '2026-08-31', section: 'Bar', hours: 4, tips: 100 }
const overnight = {
  id: 'new', date: '2026-09-01', section: 'Bar', service: 'Dinner',
  clock: { start: '20:00', end: '02:01', breakMinutes: 30 },
  guests: 10, tips: 160, cashTips: 40, foodSales: 800, liquorSales: 0,
  tags: ['busy', 'hot'], notes: 'Concert',
}

describe('shift reports', () => {
  it('pays exact minutes overnight and rejects zero duration or an excessive break', () => {
    expect(workedMinutes(overnight.clock)).toBe(331)
    expect(workedMinutes({ ...overnight.clock, end: '20:00' })).toBeNull()
    expect(workedMinutes({ ...overnight.clock, breakMinutes: 361 })).toBeNull()
    expect(normalizeShift(overnight)).toMatchObject({ basePay: 66.2, netTips: 144, projectedEarnings: 210.2 })
  })

  it('keeps legacy records out of denominators for unknown details and includes explicit zeros', () => {
    const data = parseShiftEntries([legacy, overnight, { ...legacy, foodSales: 800 }])
    expect(serviceStats(data)).toEqual({ rate: 20, salesCount: 1, perGuest: 16, guests: 10, splitCount: 1, cash: 40, card: 120 })
    expect(serviceStats([data[0]])).toMatchObject({ rate: null, perGuest: null, splitCount: 0 })
    expect(rankShifts(data, 'Tag').find(row => row.name === 'busy')?.shifts).toBe(1)
    expect(rankShifts(data, 'Section')[0].avgHourly).toBeCloseTo(490.2 / (8 + 331 / 60), 2)
  })

  it('compares the same elapsed days across the month boundary', () => {
    const shifts = parseShiftEntries([legacy, overnight, { ...legacy, date: '2026-08-25' },
      { ...legacy, date: '2026-08-26' }, { ...legacy, date: '2026-09-02' }])
    const now = localDay('2026-09-01')
    const { previous, elapsed, days } = weekReport(shifts, now)
    expect([days[0].key, days[6].key]).toEqual(['2026-08-28', '2026-09-03'])
    expect(previous.shifts).toBe(1)
    expect(elapsed.shifts).toBe(2)
    expect(filterShifts(shifts, { ...initialFilters, period: 'This month' }, now)).toHaveLength(2)
    expect(filterShifts(shifts, { ...initialFilters, period: 'Custom', from: overnight.date, to: overnight.date,
      service: 'Dinner', search: 'CONCERT', tag: 'hot', section: 'Bar' }, now).map(entry => entry.id)).toEqual(['new'])
  })

  it('previews imports without overwriting matching IDs or silently dropping bad rows', () => {
    const current = parseShiftEntries([legacy])
    const { additions } = previewImport([{ ...legacy, tips: 10 }, overnight], current)
    expect(additions.map(item => item.id)).toEqual(['new'])
    expect(previewImport([overnight], additions).additions).toHaveLength(0)
    expect(previewImport([{ ...legacy, id: undefined }], current).additions).toHaveLength(0)
    expect(() => previewImport([legacy, legacy], current)).toThrow(/repeats/)
    expect(() => previewImport([legacy, { ...overnight, date: '2026-02-30' }], current)).toThrow(/shift 2/)
    expect(current[0].tips).toBe(100)
  })

  it('quotes spreadsheet cells, protects formulas and preserves negative numeric earnings', () => {
    const csv = shiftsCsv(parseShiftEntries([{ ...legacy, notes: '=test("one",2)', tips: 0, foodSales: 3000 }]))
    expect(csv).toContain(`"'=test(""one"",2)"`)
    expect(csv).toContain(',-12,-3,')
  })

  it('still reads the older shift if there is no space to migrate it', () => {
    const raw = JSON.stringify([legacy])
    window.localStorage.setItem(TIP_STORAGE_KEY, raw)
    const write = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('Quota') })
    try {
      expect(loadShiftEntries()[0]).toMatchObject(legacy)
      expect(window.localStorage.getItem(TIP_STORAGE_KEY)).toBe(raw)
    } finally {
      write.mockRestore()
    }
  })

  it('round-trips goals and shift details, including backups predating goals', () => {
    window.localStorage.clear()
    const entries = parseShiftEntries([legacy, overnight])
    saveShiftEntries(entries)
    window.localStorage.setItem(WEEKLY_GOAL_KEY, '450.50')
    const backup = JSON.parse(buildLifeDashBackup())
    window.localStorage.clear()
    restoreLifeDashBackup(backup)
    expect(loadShiftEntries()).toEqual(entries)
    expect(loadWeeklyGoal()).toBe(450.5)
    delete backup.modules.weeklyGoal
    backup.modules.tips = [legacy]
    restoreLifeDashBackup(backup)
    expect(loadWeeklyGoal()).toBe(450.5)
    expect(loadShiftEntries()[0].cashTips).toBeNull()
  })
})

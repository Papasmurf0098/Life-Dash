import { expect, it } from 'vitest'
import { buildLifeDashBackup, restoreLifeDashBackup } from '../../shared/backup'
import { loadShiftEntries, parseShiftEntries, saveShiftEntries } from './tips'
import { periodBalances, statementCsv } from './settlement'
import { previewImport } from './reports'

const receipt = { id: 'pay', cents: 1500, channel: 'payroll', date: '2025-09-04' }
const shift = { id: 'a', section: 'Bar', hours: 2, date: '2025-08-30', tips: 15 }
const paid = { ...shift, settlement: { actualTipOutCents: 0, payments: [receipt] } }
const entries = parseShiftEntries([paid, { ...shift, id: 'b' }])

it('late payments follow the originating shift and CSV distinguishes blanks from zeros', () => {
  const rows = periodBalances(entries, shift.date, shift.date)
  expect(rows[0].balance?.balanceCents).toBe(0)
  expect(rows[1].balance).toBeNull()
  expect(statementCsv(rows)).toContain('15.00,15.00,0.00')
  expect(statementCsv(rows)).toContain('Untracked,,,')
  expect(periodBalances(entries, receipt.date, '')).toHaveLength(0)
})

it('duplicate payment IDs and future dates reject imports before a restore writes data', () => {
  saveShiftEntries(entries)
  for (const payments of [[receipt, receipt], [{ ...receipt, date: '2999-01-01' }]]) {
    const invalid = [{ ...paid, settlement: { ...paid.settlement, payments } }]
    const backup = JSON.parse(buildLifeDashBackup())
    backup.modules.tips = invalid
    expect(() => previewImport(invalid, entries)).toThrow()
    expect(() => restoreLifeDashBackup(backup)).toThrow()
    expect(loadShiftEntries()).toEqual(entries)
  }
})

it('backup and the Undo snapshot preserve payment IDs', () => {
  saveShiftEntries(entries)
  const backup = JSON.parse(buildLifeDashBackup())
  const undo = loadShiftEntries()
  saveShiftEntries([])
  restoreLifeDashBackup(backup)
  expect(loadShiftEntries()).toEqual(undo)
  expect(previewImport(backup.modules.tips, []).additions).toEqual(entries)
})

it('rejects duplicate restored shifts and paid shifts with no stable identity', () => {
  saveShiftEntries(entries)
  for (const invalid of [[paid, paid], [{ ...paid, id: undefined }]]) {
    const backup = JSON.parse(buildLifeDashBackup())
    backup.modules.tips = invalid
    expect(() => restoreLifeDashBackup(backup)).toThrow()
    expect(() => previewImport(invalid, [])).toThrow()
    expect(loadShiftEntries()).toEqual(entries)
  }
})

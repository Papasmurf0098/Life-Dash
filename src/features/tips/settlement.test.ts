import { expect, it } from 'vitest'
import { normalizeShift } from './tips'
import { tipBalance, parseSettlement } from './settlement'

const entry = { date: '2026-08-20', section: 'Bar', hours: 6, tips: 200, foodSales: 800, liquorSales: 200 }
const cash = { id: 'cash', date: entry.date, channel: 'cash', cents: 4500 }
const payroll = { id: 'pay', date: '2026-08-22', channel: 'payroll', cents: 12500 }

it('distinguishes unknown, zero, partial and excess payments', () => {
  expect(tipBalance(normalizeShift(entry)!)).toBeNull()
  function balance(actualTipOutCents: number | null, payments = [cash]) {
    return tipBalance(normalizeShift({ ...entry, settlement: { actualTipOutCents, payments } })!)
  }
  expect(balance(null)).toMatchObject({ estimated: true, balanceCents: 12300 })
  expect(balance(0)).toMatchObject({ estimated: false, balanceCents: 15500 })
  expect(balance(3000)).toMatchObject({ balanceCents: 12500, dueCents: 17000 })
  expect(balance(3000, [cash, payroll])?.balanceCents).toBe(0)
  expect(balance(3000, [cash, { ...payroll, cents: 13000 }])?.balanceCents).toBe(-500)
})
it('checks channels, amounts, IDs and dates', () => {
  for (const invalid of [{ cents: 2.5 }, { cents: -5 }, { channel: 'card' }, { date: '2999-02-01' }, { date: '2026-02-30' }, { id: '' }]) {
    expect(() => parseSettlement({ actualTipOutCents: null, payments: [{ ...cash, ...invalid }] })).toThrow()
  }
})

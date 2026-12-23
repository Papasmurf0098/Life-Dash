import { csvCell } from './export'
import type { ShiftEntry } from './tips'

export const channels = ['cash', 'payroll', 'other'] as const
export interface Payment {
  id: string
  date: string
  channel: typeof channels[number]
  cents: number
}

export interface Settlement {
  actualTipOutCents: number | null
  payments: Payment[]
}

function isMoney(amount: unknown): amount is number {
  return typeof amount === 'number' && Number.isSafeInteger(amount) && amount >= 0
}

export function parseSettlement(value: unknown, today = new Date().toLocaleDateString('sv-SE')): Settlement {
  if (!value || typeof value !== 'object' || !('actualTipOutCents' in value) ||
      !('payments' in value) || !Array.isArray(value.payments)) throw new Error('Invalid payment record.')
  const actual = value.actualTipOutCents
  if (actual !== null && !isMoney(actual)) throw new Error('Check the actual tip-out.')
  const ids = new Set<string>()
  let total = 0
  const payments = value.payments.map((payment: Payment) => {
    if (!payment || typeof payment.id !== 'string' || !payment.id.trim() || ids.has(payment.id)) {
      throw new Error('Missing or duplicate payment ID.')
    }
    const date = payment.date
    if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
        !Number.isFinite(Date.parse(date)) || new Date(date).toISOString().slice(0, 10) !== date ||
        date > today) throw new Error('Enter a valid payment date through today.')
    if (!channels.includes(payment.channel) || !isMoney(payment.cents) || !isMoney(total + payment.cents)) {
      throw new Error('Check the payment method and amount.')
    }
    ids.add(payment.id)
    total += payment.cents
    return { id: payment.id, date, channel: payment.channel, cents: payment.cents }
  })
  return { actualTipOutCents: actual, payments }
}

export function tipBalance(entry: ShiftEntry) {
  const settlement = entry.settlement
  if (!settlement) return null
  const estimated = settlement.actualTipOutCents === null
  const tipOut = settlement.actualTipOutCents ?? Math.round(entry.tipOut * 100)
  const dueCents = Math.round(entry.tips * 100) - tipOut
  const receivedCents = settlement.payments.reduce((sum, payment) => sum + payment.cents, 0)
  return { dueCents, receivedCents, balanceCents: dueCents - receivedCents, estimated }
}

export function periodBalances(entries: ShiftEntry[], from: string, through: string) {
  return entries.filter(entry => entry.date >= from && (!through || entry.date <= through)).map(entry => {
    const balance = tipBalance(entry)
    let status = 'Untracked'
    if (balance) {
      if (balance.balanceCents > 0) status = 'Outstanding'
      else if (balance.balanceCents < 0) status = 'Needs review'
      else status = 'Paid'
    }
    return { shiftId: entry.id, date: entry.date, section: entry.section, balance, status, entry }
  })
}

export function statementCsv(rows: ReturnType<typeof periodBalances>) {
  const header = 'Shift date,Section,Status,Net tips due,Received,Balance,Tip-out basis,Payment details'
  return [header, ...rows.map(({ date, section, status, balance, entry }) => {
    const amounts = balance
      ? [balance.dueCents, balance.receivedCents, balance.balanceCents].map(amount => (amount / 100).toFixed(2))
      : ['', '', '']
    const basis = balance ? (balance.estimated ? 'Estimated' : 'Actual') : ''
    const receipts = entry.settlement?.payments.map(item =>
      `${item.date} ${item.channel} ${(item.cents / 100).toFixed(2)}`).join(' | ')
    return [csvCell(date), csvCell(section), status, ...amounts, basis, csvCell(receipts ?? '')].join(',')
  })].join('\r\n')
}

import { csvCell } from './export'
import { parseSettlement } from './settlement'
import {
  aggregateShifts, getFridayWeekRange, normalizeShift, roundMoney, toLocalDateString,
  type ShiftEntry,
} from './tips'

export const money = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format
export const shortDate = (date: Date) => date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
export const localDay = (key: string) => new Date(`${key}T12:00:00`)

export function offsetDay(date: Date, days: number) {
  const next = new Date(date)
  next.setDate(next.getDate() + days)
  return next
}

export function weekReport(entries: ShiftEntry[], now: Date) {
  const { start, end } = getFridayWeekRange(now)
  const days = Array.from({ length: 7 }, (_, index) => {
    const day = offsetDay(start, index)
    const key = toLocalDateString(day)
    return { day, key, ...aggregateShifts(entries.filter(entry => entry.date === key)) }
  })
  const previousStart = toLocalDateString(offsetDay(start, -7))
  const previousEnd = toLocalDateString(offsetDay(now, -7))
  const previous = aggregateShifts(entries.filter(entry => entry.date >= previousStart && entry.date <= previousEnd))
  const elapsed = aggregateShifts(entries.filter(entry => entry.date >= toLocalDateString(start) && entry.date <= toLocalDateString(now)))
  return { start, end, days, previous, elapsed }
}

export const initialFilters = {
  period: 'All time', from: '', to: '', section: '', tag: '', service: '', search: '',
}

export function filterShifts(entries: ShiftEntry[], filters: typeof initialFilters, today: Date) {
  const { start, end } = getFridayWeekRange(today)
  let from = ''
  let to = ''
  switch (filters.period) {
    case 'This week':
      from = toLocalDateString(start)
      to = toLocalDateString(end)
      break
    case 'Last week':
      from = toLocalDateString(offsetDay(start, -7))
      to = toLocalDateString(offsetDay(end, -7))
      break
    case 'This month':
      from = toLocalDateString(new Date(today.getFullYear(), today.getMonth(), 1))
      to = toLocalDateString(new Date(today.getFullYear(), today.getMonth() + 1, 0))
      break
    case 'Custom':
      from = filters.from
      to = filters.to
      break
  }
  const query = filters.search.trim().toLowerCase()
  return entries.filter(entry =>
    (!from || entry.date >= from) && (!to || entry.date <= to) &&
    (!filters.section || entry.section === filters.section) &&
    (!filters.tag || entry.tags.includes(filters.tag)) &&
    (!filters.service || entry.service === filters.service) &&
    (!query || [entry.notes, entry.section, entry.service, entry.date, ...entry.tags]
      .some(value => value.toLowerCase().includes(query))),
  )
}

export function rankShifts(entries: ShiftEntry[], group: string) {
  const groups = new Map<string, ShiftEntry[]>()
  for (const entry of entries) {
    let keys = [entry.section]
    if (group === 'Weekday') keys = [localDay(entry.date).toLocaleDateString('en-US', { weekday: 'long' })]
    if (group === 'Service') keys = [entry.service || 'Unspecified']
    if (group === 'Tag') keys = entry.tags.length ? entry.tags : ['Untagged']
    for (const name of keys) {
      if (!groups.has(name)) groups.set(name, [])
      groups.get(name)!.push(entry)
    }
  }
  return Array.from(groups, ([name, shifts]) => ({ name, ...aggregateShifts(shifts) }))
    .sort((a, b) => b.avgHourly - a.avgHourly)
}

// Only use shifts with both sales categories recorded. An explicit zero counts.
export function serviceStats(entries: ShiftEntry[]) {
  const sales = aggregateShifts(entries.filter(entry =>
    entry.foodSales !== null && entry.liquorSales !== null && entry.foodSales + entry.liquorSales > 0,
  ))
  const counted = entries.filter(entry => entry.guests !== null)
  const guests = counted.reduce((sum, entry) => sum + (entry.guests ?? 0), 0)
  const split = entries.filter(entry => entry.cashTips !== null)
  const cash = roundMoney(split.reduce((sum, entry) => sum + (entry.cashTips ?? 0), 0))
  return {
    rate: sales.shifts ? 100 * sales.tips / (sales.foodSales + sales.liquorSales) : null,
    salesCount: sales.shifts,
    perGuest: guests ? aggregateShifts(counted).tips / guests : null,
    guests, cash, card: roundMoney(aggregateShifts(split).tips - cash), splitCount: split.length,
  }
}

export function shiftsCsv(entries: ShiftEntry[]) {
  const header = 'Date,Section,Service,Start,End,Break minutes,Hours,Guests,Gross tips,Cash,Card,Food sales,Liquor sales,Food tip-out,Liquor tip-out,Net tips,Base pay,Projected earnings,Hourly,Tags,Notes'
  const rows = entries.map(entry => [
    entry.date, entry.section, entry.service, entry.clock?.start ?? '', entry.clock?.end ?? '',
    entry.clock?.breakMinutes ?? null, entry.hours, entry.guests, entry.tips, entry.cashTips,
    entry.cashTips === null ? null : roundMoney(entry.tips - entry.cashTips),
    entry.foodSales, entry.liquorSales, entry.foodTipOut, entry.liquorTipOut, entry.netTips,
    entry.basePay, entry.projectedEarnings, entry.hourly, entry.tags.join(' '), entry.notes,
  ].map(csvCell).join(','))
  return [header, ...rows].join('\r\n')
}

function fingerprint(entry: ShiftEntry) {
  return JSON.stringify({ ...entry, id: undefined })
}

export function previewImport(data: unknown, existing: ShiftEntry[]) {
  if (!Array.isArray(data) || !data.length) throw new Error('Choose a shifts JSON file with at least one shift.')
  const ids = new Set<string>()
  const current = new Set(existing.map(entry => entry.id))
  const known = new Set(existing.map(fingerprint))
  const additions: ShiftEntry[] = []
  const shifts = data.map((raw, index) => {
    if (raw?.settlement !== undefined) {
      if (typeof raw.id !== 'string' || !raw.id.trim()) throw new Error('A tracked shift needs an ID.')
      parseSettlement(raw.settlement)
    }
    const entry = normalizeShift(raw)
    if (!entry || typeof raw.section !== 'string' || (raw.id != null && typeof raw.id !== 'string') ||
        toLocalDateString(localDay(entry.date)) !== entry.date ||
        (raw.clock != null && !entry.clock) || (raw.cashTips != null && entry.cashTips === null) ||
        (raw.guests != null && !entry.guests) || (raw.service && !entry.service) ||
        ['foodSales', 'liquorSales'].some(key => raw[key] != null && !Number.isFinite(Number(raw[key])))) {
      throw new Error(`Check shift ${index + 1} in the file. No shifts imported.`)
    }
    if (ids.has(entry.id)) throw new Error('This file repeats a shift ID. Check the file before importing.')
    ids.add(entry.id)
    if (!current.has(entry.id) && (raw.id || !known.has(fingerprint(entry)))) additions.push(entry)
    return entry
  })
  return { shifts, additions }
}

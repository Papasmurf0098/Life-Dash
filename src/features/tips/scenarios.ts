import { getFridayWeekRange, roundMoney, toLocalDateString, type ShiftEntry } from './tips'
import { localDay, offsetDay } from './reports'

export interface Offer {
  date: string
  section: string
  service: string
  hours: number
}

export function historyWindow(today: string) {
  const { start } = getFridayWeekRange(localDay(today))
  return { from: toLocalDateString(offsetDay(start, -84)), through: toLocalDateString(offsetDay(start, -1)) }
}

export function comparableShifts(entries: ShiftEntry[], offer: Offer, today: string) {
  const { from, through } = historyWindow(today)
  const weekday = localDay(offer.date).getDay()
  return entries.filter(entry => entry.date >= from && entry.date <= through && entry.section === offer.section &&
    entry.service && entry.service === offer.service && localDay(entry.date).getDay() === weekday)
}

export function estimateOffer(entries: ShiftEntry[], offer: Offer, today: string) {
  const rates = comparableShifts(entries, offer, today).map(item => item.hourly).sort((a, b) => a - b)
  const count = rates.length
  if (count < 3 || !(offer.hours > 0 && offer.hours < 24)) return null
  const middle = (rates[Math.floor((count - 1) / 2)] + rates[Math.floor(count / 2)]) / 2
  return {
    count,
    low: roundMoney(rates[0] * offer.hours),
    median: roundMoney(middle * offer.hours),
    high: roundMoney(rates[count - 1] * offer.hours),
  }
}

export function goalScenario(goal: number, earned: number, offers: { hours: number, expected: number }[]) {
  let hours = 0
  let cents = 0
  for (const offer of offers) {
    if (!(offer.hours > 0 && offer.hours < 24) || !Number.isFinite(offer.expected)) {
      throw new Error('Complete the hours and pay estimate first.')
    }
    hours += offer.hours
    cents += Math.round(offer.expected * 100)
  }
  const gapCents = Math.max(0, Math.round(goal * 100) - Math.round(earned * 100) - cents)
  const extraMinutes = gapCents === 0 ? 0 : cents > 0 ? Math.ceil(gapCents * 60 * hours / cents) : null
  return { gap: gapCents / 100, plannedHours: roundMoney(hours), extraMinutes }
}

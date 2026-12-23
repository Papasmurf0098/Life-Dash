import { expect, it } from 'vitest'
import { parseShiftEntries } from './tips'
import { estimateOffer, goalScenario } from './scenarios'

const offer = { date: '2026-12-24', section: 'Patio', service: 'Dinner', hours: 6 }
const today = '2026-12-23'
const history = [
  { ...offer, date: '2026-12-17', hours: 1, tips: 8 },
  { ...offer, date: '2026-12-10', hours: 1, tips: 13 },
  { ...offer, date: '2026-12-03', hours: 1, tips: 28 },
]

it('requires three comparable shifts and excludes the current week, wrong services and old dates', () => {
  const extra = [
    { ...history[0], date: '2026-12-24' }, { ...history[0], date: '2026-09-24' },
    { ...history[0], section: 'Bar' }, { ...history[0], service: '' },
    { ...history[0], date: '2026-12-16' },
  ]
  expect(estimateOffer(parseShiftEntries([...history.slice(0, 2), ...extra]), offer, today)).toBeNull()
  expect(estimateOffer(parseShiftEntries([...history, ...extra]), offer, today))
    .toEqual({ count: 3, low: 120, median: 150, high: 240 })
})
it('averages the middle rates of an even sample', () => {
  const entry = { ...history[0], date: '2026-11-26', tips: 23 }
  expect(estimateOffer(parseShiftEntries([...history, entry]), offer, today)?.median).toBe(180)
})

it('uses a weighted rate across unequal shifts and rounds time up to a minute', () => {
  const offers = [{ hours: 6, expected: 150 }, { hours: 4, expected: 120 }]
  expect(goalScenario(600, 240, offers)).toEqual({ gap: 90, plannedHours: 10, extraMinutes: 200 })
  expect(goalScenario(600.01, 240, offers).extraMinutes).toBe(201)
  expect(goalScenario(300, 240, offers).extraMinutes).toBe(0)
  expect(goalScenario(300, 240, [{ hours: 4, expected: 0 }]).extraMinutes).toBeNull()
  expect(() => goalScenario(300, 240, [{ hours: 0, expected: 10 }])).toThrow()
})

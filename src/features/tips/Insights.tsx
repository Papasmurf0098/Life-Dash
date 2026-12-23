import { useState } from 'react'
import Icon from '../../shared/Icon'
import { getRecentWeeklyEarnings, projectCurrentMonthEarnings, type ShiftEntry, type ShiftTotals, type WeeklyEarningsPoint } from './tips'
import { money, rankShifts, serviceStats } from './reports'

function EarningsVisuals({ totals, trend }: { totals: ShiftTotals; trend: WeeklyEarningsPoint[] }) {
  const compositionTotal = Math.max(0, totals.basePay) + Math.max(0, totals.netTips)
  const baseWidth = compositionTotal ? (Math.max(0, totals.basePay) / compositionTotal) * 100 : 0
  const tipsWidth = compositionTotal ? (Math.max(0, totals.netTips) / compositionTotal) * 100 : 0
  const width = 640
  const height = 190
  const padX = 22
  const padY = 24
  const chartWidth = width - padX * 2
  const chartHeight = height - padY * 2
  const minimum = Math.min(0, ...trend.map(point => point.projectedEarnings))
  const maximum = Math.max(...trend.map((point) => point.projectedEarnings), 1)
  const points = trend.map((point, index) => ({
    ...point,
    x: padX + (trend.length === 1 ? chartWidth / 2 : (index / (trend.length - 1)) * chartWidth),
    y: padY + chartHeight - ((point.projectedEarnings - minimum) / (maximum - minimum)) * chartHeight,
  }))
  const linePath = points.map((point, index) => `${index ? 'L' : 'M'} ${point.x} ${point.y}`).join(' ')
  const baseline = padY + chartHeight * maximum / (maximum - minimum)
  const areaPath = points.length
    ? `${linePath} L ${points.at(-1)?.x ?? padX} ${baseline} L ${points[0].x} ${baseline} Z`
    : ''
  const activePoints = trend.filter((point) => point.shifts)
  const bestWeek = activePoints.toSorted((left, right) => right.projectedEarnings - left.projectedEarnings)[0]
  const currentWeek = trend.at(-1)

  return (
    <section className="earnings-visuals" aria-label="Projected earnings visuals">
      <article className="visual-panel composition-card">
        <div className="visual-heading">
          <span className="visual-icon"><Icon name="wallet" size={18} /></span>
          <div><p className="kicker">Filtered earnings</p><h2>{money(totals.projectedEarnings)}</h2></div>
        </div>
        {totals.netTips >= 0 && <div className="composition-track" role="img" aria-label={`${money(totals.basePay)} base pay and ${money(totals.netTips)} net tips`}>
          <span className="composition-track__base" style={{ width: `${baseWidth}%` }} />
          <span className="composition-track__tips" style={{ width: `${tipsWidth}%` }} />
        </div>}
        <div className="composition-legend">
          <span><i className="legend-dot legend-dot--base" />Base pay <strong>{money(totals.basePay)}</strong></span>
          <span><i className="legend-dot legend-dot--tips" />Net tips <strong>{money(totals.netTips)}</strong></span>
        </div>
        <div className="tipout-breakdown">
          <span><Icon name="plate" size={16} />Food tip-out <strong>−{money(totals.foodTipOut)}</strong></span>
          <span><Icon name="cocktail" size={16} />Liquor tip-out <strong>−{money(totals.liquorTipOut)}</strong></span>
        </div>
      </article>

      <article className="visual-panel trend-card">
        <div className="visual-heading">
          <span className="visual-icon"><Icon name="trend" size={18} /></span>
          <div><p className="kicker">8-week trend · all shifts</p><h2>{currentWeek ? money(currentWeek.projectedEarnings) : '$0.00'}</h2></div>
        </div>
        <div className="trend-chart">
          <svg role="img" aria-label="Projected earnings by Friday-through-Thursday week" viewBox={`0 0 ${width} ${height}`}>
            <defs>
              <linearGradient id="trend-area" x1="0" x2="0" y1="0" y2="1">
                <stop offset="0%" stopColor="var(--module-accent)" stopOpacity=".52" />
                <stop offset="100%" stopColor="var(--module-secondary)" stopOpacity=".02" />
              </linearGradient>
              <linearGradient id="trend-line" x1="0" x2="1" y1="0" y2="0">
                <stop offset="0%" stopColor="var(--module-secondary)" />
                <stop offset="55%" stopColor="var(--module-accent)" />
                <stop offset="100%" stopColor="var(--life-magenta)" />
              </linearGradient>
            </defs>
            <path className="trend-gridline" d={`M ${padX} ${padY} H ${width - padX} M ${padX} ${padY + chartHeight / 2} H ${width - padX} M ${padX} ${baseline} H ${width - padX}`} />
            {areaPath ? <path className="trend-area" d={areaPath} /> : null}
            {linePath ? <path className="trend-line" d={linePath} /> : null}
            {points.map((point) => <circle key={point.weekStart} className={point.shifts ? 'trend-point is-active' : 'trend-point'} cx={point.x} cy={point.y} r={point.shifts ? 5 : 3}><title>{point.label}: {money(point.projectedEarnings)} across {point.shifts} shifts</title></circle>)}
          </svg>
          <div className="trend-axis"><span>{trend[0]?.label ?? ''}</span><span>{trend.at(-1)?.label ?? ''}</span></div>
        </div>
        <div className="trend-footer"><span>Best week <strong>{bestWeek ? money(bestWeek.projectedEarnings) : 'No shifts yet'}</strong></span><span>This week’s tip-out <strong>−{money(currentWeek?.tipOut ?? 0)}</strong></span></div>
      </article>
    </section>
  )
}

interface Props {
  entries: ShiftEntry[]
  filtered: ShiftEntry[]
  totals: ShiftTotals
  today: Date
}

export default function Insights({ entries, filtered, totals, today }: Props) {
  const [group, setGroup] = useState('Section')
  const ranking = rankShifts(filtered, group)
  const highest = Math.max(1, ranking[0]?.avgHourly ?? 0)
  const stats = serviceStats(filtered)
  return (
    <>
      <div className="st-panel">
        <div className="st-row">
          <h2>Hourly earnings</h2>
          <select aria-label="Compare by" value={group} onChange={event => setGroup(event.target.value)}>
            {['Section', 'Weekday', 'Service', 'Tag'].map(key => <option key={key}>{key}</option>)}
          </select>
        </div>
        {group === 'Tag' && <p>A shift counts once for each of its tags.</p>}
        {ranking.map(row => (
          <div className="st-rank" key={row.name}>
            <div><strong>{row.name}</strong><small>{row.shifts} {row.shifts === 1 ? 'shift' : 'shifts'} · {row.hours.toFixed(1)} hr</small></div>
            <div className="performance-bar"><span style={{ width: Math.max(0, row.avgHourly / highest * 100) + '%' }} /></div>
            <strong>{money(row.avgHourly)}/hr</strong>
          </div>
        ))}
        {!ranking.length && <p>No shifts in this selection.</p>}
      </div>
      <div className="st-panel st-stats">
        <div>Gross tip rate<b>{stats.rate === null ? '—' : stats.rate.toFixed(1) + '%'}</b><small>{stats.salesCount} with full sales</small></div>
        <div>Tips per guest<b>{stats.perGuest === null ? '—' : money(stats.perGuest)}</b><small>{stats.guests} guests logged</small></div>
        <div>Cash tips<b>{stats.splitCount ? money(stats.cash) : '—'}</b><small>{stats.splitCount} with split tips</small></div>
        <div>Card tips<b>{stats.splitCount ? money(stats.card) : '—'}</b><small>{stats.splitCount} with split tips</small></div>
      </div>
      <EarningsVisuals totals={totals} trend={getRecentWeeklyEarnings(entries, today)} />
      <div className="st-panel st-row"><div><h2>Month projection</h2><small>All shifts at your month-to-date pace</small></div>
        <strong>{money(projectCurrentMonthEarnings(entries, today))}</strong>
      </div>
    </>
  )
}

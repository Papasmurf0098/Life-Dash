import { useState } from 'react'
import { download } from './export'
import { money } from './reports'
import { periodBalances, statementCsv } from './settlement'
import type { ShiftEntry } from './tips'

interface Props {
  entries: ShiftEntry[]
  track: (entry: ShiftEntry) => void
}

export default function PaymentsPanel({ entries, track }: Props) {
  const [status, setStatus] = useState('All payments')
  const rows = periodBalances(entries, '', '').reverse()
  const visible = rows.filter(row => status === 'All payments' || status === row.status)
  const totals = { outstanding: 0, excess: 0, received: 0, untracked: 0 }
  for (const { balance } of rows) {
    if (!balance) {
      totals.untracked++
      continue
    }
    totals.received += balance.receivedCents
    totals.outstanding += Math.max(0, balance.balanceCents)
    totals.excess += Math.max(0, -balance.balanceCents)
  }

  return <section className="st-panel">
    <div className="st-row">
      <h2>Tip payments</h2>
      <select aria-label="Payment status" value={status} onChange={event => setStatus(event.target.value)}>
        {['All payments', 'Outstanding', 'Needs review', 'Paid', 'Untracked'].map(name => <option key={name}>{name}</option>)}
      </select>
    </div>
    <p>Totals cover all selected shifts by work date, including payments received through today.</p>
    <div className="st-stats">
      <div>Outstanding<b>{money(totals.outstanding / 100)}</b></div>
      <div>Received<b>{money(totals.received / 100)}</b></div>
      <div>Excess to review<b>{money(totals.excess / 100)}</b></div>
      <div>Untracked<b>{totals.untracked}</b></div>
    </div>
    <button className="st-text" disabled={!visible.length}
      onClick={() => download(statementCsv(visible), 'csv', 'life-dash-tip-payments')}>Export statement · {visible.length} shifts</button>
    {visible.map(({ entry, shiftId, date, section, balance, status }) =>
      <div key={shiftId} className="st-row st-balance">
        <div><b>{section}</b><small>{date} · {entry.service || 'Shift'} · {money(entry.tips)} gross</small></div>
        <div>{status} {balance && money(Math.abs(balance.balanceCents) / 100)}
          {balance && <small>{money(balance.receivedCents / 100)} received · {balance.estimated ? 'Estimated' : 'Actual'} tip-out</small>}
        </div>
        <button className="st-text" onClick={() => track(entry)}>{balance ? 'Review payments' : 'Track payment'}</button>
      </div>)}
    {!visible.length && <p>No matching shifts.</p>}
  </section>
}

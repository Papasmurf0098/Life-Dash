import { useState } from 'react'
import { Dialog } from './ShiftDialog'
import { money } from './reports'
import { channels, parseSettlement, tipBalance } from './settlement'
import { toLocalDateString, type ShiftEntry } from './tips'

interface Props {
  entry: ShiftEntry
  save: (entry: ShiftEntry) => Promise<string>
  close: () => void
}

export default function SettlementEditor({ entry, save, close }: Props) {
  const today = toLocalDateString(new Date())
  const original = entry.settlement
  const [actual, setActual] = useState(original?.actualTipOutCents == null ? '' : String(original.actualTipOutCents / 100))
  const [rows, setRows] = useState(() => original?.payments.map(payment => ({
    ...payment, amount: String(payment.cents / 100),
  })) ?? [])
  const [error, setError] = useState('')
  const actualTipOutCents = actual === '' ? null : Math.round(Number(actual) * 100)
  const payments = rows.map(row => ({ ...row, cents: Math.round(Number(row.amount) * 100) }))
  const balance = tipBalance({ ...entry, settlement: { actualTipOutCents, payments } })!
  const difference = actualTipOutCents === null ? null : actualTipOutCents / 100 - entry.tipOut

  return <Dialog title="Tip payments" close={close}>
    <p>{entry.section} · {entry.date} · {money(entry.tips)} gross tips</p>
    <form className="st-stack" onSubmit={async event => {
      event.preventDefault()
      try {
        const settlement = parseSettlement({ actualTipOutCents, payments }, today)
        const message = await save({ ...entry, settlement })
        if (message) setError(message)
        else close()
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : 'Could not save payments.')
      }
    }}>
      <label className="field"><span>Actual tip-out ($)</span>
        <input type="number" min="0" step="0.01" inputMode="decimal" value={actual}
          placeholder={money(entry.tipOut) + ' estimate'} onChange={event => setActual(event.target.value)} />
      </label>
      <small>{difference === null ? 'Using the estimated tip-out.' :
        `${money(Math.abs(difference))} ${difference < 0 ? 'below' : 'above'} the ${money(entry.tipOut)} estimate.`}</small>
      <h3>Tips received</h3>
      {rows.map((row, index) => (
        <fieldset className="st-payment" key={row.id}>
          <legend>Payment {index + 1}</legend>
          <label className="field"><span>Payment date</span>
            <input type="date" value={row.date} max={today} required onChange={event =>
              setRows(rows.with(index, { ...row, date: event.target.value }))} />
          </label>
          <label className="field"><span>Method</span>
            <select value={row.channel} onChange={event =>
              setRows(rows.with(index, { ...row, channel: event.target.value as typeof row.channel }))}>
              {channels.map(channel => <option key={channel} value={channel}>{channel}</option>)}
            </select>
          </label>
          <label className="field"><span>Amount ($)</span>
            <input type="number" min="0" step="0.01" required inputMode="decimal" value={row.amount}
              onChange={event => setRows(rows.with(index, { ...row, amount: event.target.value }))} />
          </label>
          <button className="st-text st-loss" type="button" onClick={() => setRows(rows.filter(item => item !== row))}>Remove</button>
        </fieldset>
      ))}
      <button className="st-outline" type="button" onClick={() =>
        setRows([...rows, { id: crypto.randomUUID(), date: today, channel: 'cash', cents: 0, amount: '' }])}>Add payment</button>
      <div className="st-receipt" aria-live="polite">
        <span>Net tips due <b>{money(balance.dueCents / 100)}</b></span>
        <span>Received <b>{money(balance.receivedCents / 100)}</b></span>
        <strong>{balance.balanceCents < 0 ? 'Excess to review' : 'Remaining'} <b>{money(Math.abs(balance.balanceCents) / 100)}</b></strong>
      </div>
      {error && <p role="alert">{error}</p>}
      <button className="st-primary">Save payments</button>
    </form>
  </Dialog>
}

import { loadLiveShift, withShiftLock, writeClock } from './features/tips/liveShift'
import { useEffect, useRef, useState } from 'react'
import HomePage from './HomePage'
import BudgetPage from './features/budget/App'
import QuickCapturePage from './features/quick-capture/QuickCapturePage'
import TipTrackerPage from './features/tips/TipTrackerPage'
import { LIFE_DASH_DATA_EVENT } from './shared/events'
import { downloadLifeDashBackup, restoreLifeDashBackup } from './shared/backup'
import Icon, { type IconName } from './shared/Icon'

export type AppRoute = 'home' | 'quick-capture' | 'tips' | 'budget'

const ROUTES: Array<{ id: AppRoute; label: string; shortLabel: string; icon: IconName }> = [
  { id: 'home', label: 'Overview', shortLabel: 'Home', icon: 'orbit' },
  { id: 'quick-capture', label: 'Quick Capture', shortLabel: 'Capture', icon: 'capture' },
  { id: 'tips', label: 'Shift Tracker', shortLabel: 'Shifts', icon: 'shifts' },
  { id: 'budget', label: 'Take-home Budget', shortLabel: 'Budget', icon: 'wallet' },
]

function getInitialRoute(): AppRoute {
  const hash = window.location.hash.replace('#/', '')
  if (hash === 'bulletin') return 'quick-capture'
  return ROUTES.some((route) => route.id === hash) ? (hash as AppRoute) : 'home'
}

export default function App() {
  const [route, setRoute] = useState<AppRoute>(getInitialRoute)
  const [captureOpened, setCaptureOpened] = useState(route === 'quick-capture')
  const [revision, setRevision] = useState(0)
  const [backupOpen, setBackupOpen] = useState(false)
  const [restoreMessage, setRestoreMessage] = useState('')
  const importRef = useRef<HTMLInputElement>(null)

  const navigate = (next: AppRoute) => {
    window.location.hash = `/${next}`
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  useEffect(() => {
    document.documentElement.dataset.theme = 'dark'
    const onHashChange = () => {
      const next = getInitialRoute()
      setRoute(next)
      if (next === 'quick-capture') setCaptureOpened(true)
    }
    const onDataChange = () => setRevision((value) => value + 1)
    window.addEventListener('hashchange', onHashChange)
    window.addEventListener(LIFE_DASH_DATA_EVENT, onDataChange)
    return () => {
      window.removeEventListener('hashchange', onHashChange)
      window.removeEventListener(LIFE_DASH_DATA_EVENT, onDataChange)
    }
  }, [])

  return (
    <div className={`life-shell route-${route}`}>
      <aside className="life-sidebar">
        <button className="life-brand" type="button" onClick={() => navigate('home')} aria-label="Life Dash home">
          <span className="life-brand__mark">L</span>
          <span><strong>Life Dash</strong></span>
        </button>
        <nav className="primary-nav" aria-label="Life Dash sections">
          {ROUTES.map((item) => (
            <button key={item.id} type="button" aria-current={route === item.id ? 'page' : undefined} className={`nav-route-${item.id} ${route === item.id ? 'is-active' : ''}`} onClick={() => navigate(item.id)}>
              <span className="nav-glyph"><Icon name={item.icon} size={18} /></span><span>{item.label}</span>
            </button>
          ))}
        </nav>
        <div className="sidebar-foot">
          <p><span className="privacy-dot" />Local data</p>
          <button className="icon-label" type="button" onClick={() => setBackupOpen(true)}><Icon name="backup" size={15} />Backup & restore</button>
        </div>
      </aside>

      <div className="life-main">
        <header className="life-topbar">
          <div><span className="topbar-status" />Local-first</div>
          <p>{new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}</p>
          <button className="icon-label" type="button" onClick={() => setBackupOpen(true)}><Icon name="backup" size={15} />Backup</button>
        </header>
        <main id="main-content">
          {route === 'home' ? <HomePage onNavigate={navigate} revision={revision} /> : null}
          {captureOpened ? <QuickCapturePage hidden={route !== 'quick-capture'} /> : null}
          {route === 'tips' ? <TipTrackerPage /> : null}
          {route === 'budget' ? <div className="budget-host"><BudgetPage /></div> : null}
        </main>
      </div>

      <nav className="mobile-nav" aria-label="Life Dash sections">
        {ROUTES.map((item) => (
          <button key={item.id} type="button" aria-label={item.id === 'quick-capture' ? item.label : undefined} aria-current={route === item.id ? 'page' : undefined} className={`nav-route-${item.id} ${route === item.id ? 'is-active' : ''}`} onClick={() => navigate(item.id)}><Icon name={item.icon} size={19} /><small>{item.shortLabel}</small></button>
        ))}
      </nav>

      {backupOpen ? (
        <div className="modal-backdrop" role="presentation" onMouseDown={() => setBackupOpen(false)}>
          <section className="modal-card backup-card" role="dialog" aria-modal="true" aria-labelledby="backup-title" onMouseDown={(event) => event.stopPropagation()}>
            <div className="section-title-row"><div><h2 id="backup-title">Backup & restore</h2></div><button className="icon-action" type="button" onClick={() => setBackupOpen(false)}>Close</button></div>
            <p>Includes Shifts, Budget, and archived Bulletin items. Restore replaces that data. Active clocks stay on this device. Back up captures from inside Quick Capture.</p>
            <div className="backup-actions">
              <button className="primary-action" type="button" onClick={downloadLifeDashBackup}>Download full backup</button>
              <button className="secondary-action" type="button" onClick={() => importRef.current?.click()}>Restore from backup</button>
              <input ref={importRef} hidden type="file" accept="application/json" onChange={async (event) => {
                const file = event.target.files?.[0]
                if (!file) return
                try {
                  const data = JSON.parse(await file.text()) as unknown
                  const live = loadLiveShift()
                  const discard = live && !window.confirm('Keep your active shift clock during restore? Choose Cancel to review discarding it.')
                  if (discard && !window.confirm('Discard the active clock and restore this backup? Cancel stops the restore.')) return
                  await withShiftLock(() => {
                    const latest = loadLiveShift()
                    if (latest?.id !== live?.id || latest?.revision !== live?.revision) {
                      throw new Error('Clock changed. Review the active shift before restoring.')
                    }
                    restoreLifeDashBackup(data)
                    if (discard) writeClock(null, live)
                  })
                  setRestoreMessage('Backup restored. Reloading Life Dash…')
                  window.setTimeout(() => window.location.reload(), 700)
                } catch (error) {
                  setRestoreMessage(error instanceof Error ? error.message : 'The backup could not be restored.')
                } finally {
                  event.target.value = ''
                }
              }} />
            </div>
            <p className="status-message" role="status">{restoreMessage || 'Stored locally on this device.'}</p>
          </section>
        </div>
      ) : null}
    </div>
  )
}

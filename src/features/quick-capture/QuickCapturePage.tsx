const QUICK_CAPTURE_URL = 'https://papasmurf0098.github.io/quick-capture/'

export default function QuickCapturePage({ hidden }: { hidden: boolean }) {
  return (
    <section className="quick-capture-page" aria-label="Quick Capture" hidden={hidden}>
      <a className="quick-capture-page__link" href={QUICK_CAPTURE_URL} target="_blank" rel="noreferrer">
        Open Quick Capture in a new tab
      </a>
      <iframe className="quick-capture-page__frame" title="Quick Capture" src={QUICK_CAPTURE_URL} allow="clipboard-write" />
    </section>
  )
}

import { useEffect, useState } from 'react'
import { toPng } from 'html-to-image'
import { checkHealth, type Health } from '../api'

async function exportPng() {
  const element = document.getElementById('network-canvas')
  if (!element) return
  const dataUrl = await toPng(element, {
    backgroundColor: '#eef1f5',
    pixelRatio: 2,
    filter: (node) => !(node instanceof HTMLElement && node.classList.contains('export-hide')),
  })
  const link = document.createElement('a')
  link.download = `trafficous-${new Date().toISOString().slice(0, 10)}.png`
  link.href = dataUrl
  link.click()
}

export default function TopBar() {
  const [health, setHealth] = useState<Health | null>(null)
  const [healthError, setHealthError] = useState<string | null>(null)
  const [exporting, setExporting] = useState(false)

  useEffect(() => {
    checkHealth()
      .then(setHealth)
      .catch((error) => setHealthError(error instanceof Error ? error.message : 'Backend offline'))
  }, [])

  const backendOk = health?.models_loaded === true

  return (
    <header className="topbar">
      <div className="brand">
        <span className="brand-mark" aria-hidden="true">
          <i className="dot dot-red" />
          <i className="dot dot-yellow" />
          <i className="dot dot-green" />
        </span>
        <span>
          Trafficous
          <small>Road network analyzer</small>
        </span>
      </div>

      <div className="topbar-right">
        <span className={`backend-status ${backendOk ? 'ok' : 'bad'}`} title={health?.load_error ?? healthError ?? ''}>
          <i className="status-dot" />
          {backendOk ? 'Models loaded' : healthError ? 'Backend offline' : 'Loading models...'}
        </span>
        <button
          className="btn"
          disabled={exporting}
          onClick={async () => {
            setExporting(true)
            try {
              await exportPng()
            } finally {
              setExporting(false)
            }
          }}
        >
          {exporting ? 'Exporting...' : 'Export PNG'}
        </button>
      </div>
    </header>
  )
}

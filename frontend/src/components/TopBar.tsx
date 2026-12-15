import { useEffect, useRef, useState } from 'react'
import { toPng } from 'html-to-image'
import { checkHealth, type Health } from '../api'
import { useTraffic } from '../store'
import SettingsDialog from './SettingsDialog'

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
  const [settingsOpen, setSettingsOpen] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const exportScenario = useTraffic((s) => s.exportScenario)
  const importScenario = useTraffic((s) => s.importScenario)
  const setError = useTraffic((s) => s.setError)

  useEffect(() => {
    checkHealth()
      .then(setHealth)
      .catch((error) => setHealthError(error instanceof Error ? error.message : 'Backend offline'))
  }, [])

  const backendOk = health?.models_loaded === true

  const handleExportJson = () => {
    const blob = new Blob([exportScenario()], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.download = `trafficous-scenario-${new Date().toISOString().slice(0, 10)}.json`
    link.href = url
    link.click()
    URL.revokeObjectURL(url)
  }

  const handleImportJson = async (file: File) => {
    try {
      const text = await file.text()
      const parsed: unknown = JSON.parse(text)
      const error = importScenario(parsed)
      if (error) setError(`Import failed: ${error}`)
    } catch {
      setError('Import failed: file is not valid JSON.')
    }
  }

  return (
    <>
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
          <span
            className={`backend-status ${backendOk ? 'ok' : 'bad'}`}
            title={health?.load_error ?? healthError ?? ''}
          >
            <i className="status-dot" />
            {backendOk ? 'Models loaded' : healthError ? 'Backend offline' : 'Loading models...'}
          </span>
          <button className="btn" onClick={() => setSettingsOpen(true)}>
            Settings
          </button>
          <button className="btn" onClick={handleExportJson} title="Download the current network and scenario as JSON">
            Export JSON
          </button>
          <button className="btn" onClick={() => fileInputRef.current?.click()}>
            Import JSON
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            style={{ display: 'none' }}
            onChange={(event) => {
              const file = event.target.files?.[0]
              if (file) void handleImportJson(file)
              event.target.value = ''
            }}
          />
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
      <SettingsDialog open={settingsOpen} onClose={() => setSettingsOpen(false)} />
    </>
  )
}

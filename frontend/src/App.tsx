import { useEffect } from 'react'
import { analyzeNetwork } from './api'
import { useTraffic } from './store'
import TopBar from './components/TopBar'
import NetworkCanvas from './components/NetworkCanvas'
import SidePanel from './components/SidePanel'
import ProjectionBar from './components/ProjectionBar'

export default function App() {
  const nodes = useTraffic((s) => s.nodes)
  const roads = useTraffic((s) => s.roads)
  const years = useTraffic((s) => s.years)
  const growthPct = useTraffic((s) => s.growthPct)
  const settings = useTraffic((s) => s.settings)
  const error = useTraffic((s) => s.error)
  const setAnalysis = useTraffic((s) => s.setAnalysis)
  const setAnalyzing = useTraffic((s) => s.setAnalyzing)
  const setError = useTraffic((s) => s.setError)

  // Re-run the analysis (debounced) whenever the network, scenario or
  // simulation settings change.
  useEffect(() => {
    let cancelled = false
    const timer = setTimeout(async () => {
      setAnalyzing(true)
      try {
        const result = await analyzeNetwork(nodes, roads, growthPct, years, settings)
        if (!cancelled) {
          setAnalysis(result)
          setError(null)
        }
      } catch (requestError) {
        if (!cancelled) {
          setAnalysis(null)
          setError(
            requestError instanceof Error ? requestError.message : 'Analysis failed',
          )
        }
      } finally {
        if (!cancelled) setAnalyzing(false)
      }
    }, 300)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [nodes, roads, years, growthPct, settings, setAnalysis, setAnalyzing, setError])

  return (
    <div className="app">
      <TopBar />
      {error && (
        <div className="error-banner" role="alert">
          <span>{error}</span>
          <button className="btn ghost" onClick={() => setError(null)}>
            Dismiss
          </button>
        </div>
      )}
      <div className="app-body">
        <main className="canvas-wrap" id="network-canvas">
          <NetworkCanvas />
          <ProjectionBar />
        </main>
        <SidePanel />
      </div>
    </div>
  )
}

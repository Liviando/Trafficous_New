import { useTraffic } from '../store'
import NumberField from './NumberField'

export default function ProjectionBar() {
  const years = useTraffic((s) => s.years)
  const growthPct = useTraffic((s) => s.growthPct)
  const setYears = useTraffic((s) => s.setYears)
  const setGrowth = useTraffic((s) => s.setGrowth)
  const analyzing = useTraffic((s) => s.analyzing)
  const error = useTraffic((s) => s.error)

  return (
    <div className="projection-bar export-hide">
      <label className="projection-item">
        <span className="projection-label">Year</span>
        <input
          type="range"
          min={0}
          max={10}
          step={1}
          value={years}
          onChange={(e) => setYears(Number(e.target.value))}
        />
        <strong className="projection-value">+{years}</strong>
      </label>
      <span className="projection-divider" />
      <label className="projection-item">
        <span className="projection-label">Growth</span>
        <NumberField
          value={growthPct}
          min={0}
          max={50}
          step={0.5}
          aria-label="Annual growth percentage"
          onChange={setGrowth}
        />
        <span className="projection-unit">%/yr</span>
      </label>
      <span className="projection-divider" />
      <span
        className={`projection-state ${error ? 'error' : analyzing ? 'busy' : ''}`}
        title={error ?? ''}
      >
        {error ? 'Analysis error' : analyzing ? 'Analyzing...' : 'Live'}
      </span>
    </div>
  )
}

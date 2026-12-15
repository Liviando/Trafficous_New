import { useState } from 'react'
import { analyzeNetwork } from '../../api'
import { useTraffic } from '../../store'
import { statusColor, statusLabel } from '../../status'
import Legend from '../Legend'
import { Section, Stat, fmt } from './shared'

function Delta({ value, invert = true, digits = 2, suffix = '' }: {
  value: number
  invert?: boolean
  digits?: number
  suffix?: string
}) {
  if (!Number.isFinite(value)) return null
  const improved = invert ? value < 0 : value > 0
  const worsened = invert ? value > 0 : value < 0
  const sign = value > 0 ? '+' : ''
  return (
    <span className={`delta ${improved ? 'good' : worsened ? 'bad' : ''}`}>
      {sign}
      {value.toFixed(digits)}
      {suffix}
    </span>
  )
}

export default function Overview() {
  const nodes = useTraffic((s) => s.nodes)
  const roads = useTraffic((s) => s.roads)
  const years = useTraffic((s) => s.years)
  const growthPct = useTraffic((s) => s.growthPct)
  const settings = useTraffic((s) => s.settings)
  const analysis = useTraffic((s) => s.analysis)
  const baseline = useTraffic((s) => s.baseline)
  const compareBaseline = useTraffic((s) => s.compareBaseline)
  const loadPreset = useTraffic((s) => s.loadPreset)
  const select = useTraffic((s) => s.select)
  const setBaseline = useTraffic((s) => s.setBaseline)
  const setCompareBaseline = useTraffic((s) => s.setCompareBaseline)
  const setError = useTraffic((s) => s.setError)
  const [savingBaseline, setSavingBaseline] = useState(false)

  const intersections = nodes.filter((n) => n.isIntersection).length
  const roadCounts = analysis?.summary.road_counts ?? {}
  const summary = analysis?.summary
  const baseSummary = baseline?.analysis.summary

  const handleSetBaseline = async () => {
    if (nodes.length === 0) return
    setSavingBaseline(true)
    try {
      const result = await analyzeNetwork(nodes, roads, growthPct, years, settings)
      setBaseline({
        analysis: result,
        label: `+${years}y at ${growthPct}%/yr`,
      })
      setError(null)
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Could not save baseline')
    } finally {
      setSavingBaseline(false)
    }
  }

  return (
    <>
      <div className="panel-head">
        <div>
          <div className="eyebrow">Workspace</div>
          <h2>Network overview</h2>
        </div>
      </div>

      {nodes.length === 0 ? (
        <div className="empty-state">
          <p>Nothing on the canvas yet. Load the example network or start adding nodes.</p>
          <button className="btn primary" onClick={loadPreset}>
            Load example network
          </button>
        </div>
      ) : (
        <>
          <div className="stats">
            <Stat k="Nodes" v={nodes.length} />
            <Stat k="Intersections" v={intersections} />
            <Stat k="Roads" v={roads.length} />
            <Stat k="Projected year" v={`+${years}`} />
          </div>

          <Section title="Network KPIs" />
          <div className="stats">
            <Stat k="Avg travel time" v={`${fmt(summary?.avg_travel_time_s, 1)} s`} />
            <Stat k="Avg load ratio" v={fmt(summary?.avg_load_ratio, 2)} />
            <Stat
              k="Congested length"
              v={`${fmt(summary?.congested_length_m, 0)} / ${fmt(summary?.total_length_m, 0)} m`}
            />
            <Stat k="Roads / intersections" v={`${roads.length} / ${intersections}`} />
          </div>

          <Section title="Congestion now" />
          <div className="counts">
            {(['green', 'yellow', 'red'] as const).map((status) => (
              <div className="count-row" key={status}>
                <span className="legend-swatch" style={{ background: statusColor(status) }} />
                <span>{statusLabel(status)} roads</span>
                <strong>{roadCounts[status] ?? 0}</strong>
              </div>
            ))}
            <div className="count-row">
              <span className="legend-swatch" style={{ background: statusColor('unanalyzed') }} />
              <span>Unanalyzed roads</span>
              <strong>{roadCounts['not analyzed'] ?? 0}</strong>
            </div>
          </div>

          {summary?.worst_road && (
            <div className="note" style={{ marginTop: 10 }}>
              Worst road: <strong>{summary.worst_road}</strong>
              {summary.worst_node ? (
                <>
                  {' '}
                  | worst intersection: <strong>{summary.worst_node}</strong>
                </>
              ) : null}
            </div>
          )}

          {summary && summary.top_roads.length > 0 && (
            <>
              <Section title="Bottleneck ranking — roads" />
              {summary.top_roads.map((road, index) => (
                <button
                  key={road.id}
                  className="road-row"
                  onClick={() => select({ kind: 'road', id: road.id })}
                >
                  <span className="rank-index">{index + 1}</span>
                  <span className="road-dot" style={{ background: statusColor(road.status) }} />
                  <span className="road-row-name">{road.id}</span>
                  <span className="road-row-meta">→ {road.to_node}</span>
                  <span className="road-row-ratio">{road.load_ratio.toFixed(2)}</span>
                </button>
              ))}
            </>
          )}

          {summary && summary.top_nodes.length > 0 && (
            <>
              <Section title="Bottleneck ranking — intersections" />
              {summary.top_nodes.map((node, index) => (
                <button
                  key={node.id}
                  className="road-row"
                  onClick={() => select({ kind: 'node', id: node.id })}
                >
                  <span className="rank-index">{index + 1}</span>
                  <span className="road-dot" style={{ background: statusColor(node.status) }} />
                  <span className="road-row-name">{node.id}</span>
                  <span className="road-row-meta">{node.n_incoming} incoming</span>
                  <span className="road-row-ratio">{node.node_load_ratio.toFixed(2)}</span>
                </button>
              ))}
            </>
          )}

          <Section title="Scenario comparison" />
          {baseline && baseSummary ? (
            <div className="baseline-card">
              <div className="baseline-head">
                <strong>Baseline: {baseline.label}</strong>
                <button className="btn ghost small" onClick={() => setBaseline(null)}>
                  Clear
                </button>
              </div>
              {summary && (
                <div className="baseline-rows">
                  <div className="compare-row">
                    <span>Avg load ratio</span>
                    <span>
                      {fmt(baseSummary.avg_load_ratio, 2)} → {fmt(summary.avg_load_ratio, 2)}{' '}
                      {summary.avg_load_ratio != null && baseSummary.avg_load_ratio != null && (
                        <Delta value={summary.avg_load_ratio - baseSummary.avg_load_ratio} />
                      )}
                    </span>
                  </div>
                  <div className="compare-row">
                    <span>Congested length</span>
                    <span>
                      {fmt(baseSummary.congested_length_m, 0)} → {fmt(summary.congested_length_m, 0)} m{' '}
                      <Delta
                        value={summary.congested_length_m - baseSummary.congested_length_m}
                        digits={0}
                        suffix=" m"
                      />
                    </span>
                  </div>
                  <div className="compare-row">
                    <span>Avg travel time</span>
                    <span>
                      {fmt(baseSummary.avg_travel_time_s, 1)} → {fmt(summary.avg_travel_time_s, 1)} s{' '}
                      {summary.avg_travel_time_s != null && baseSummary.avg_travel_time_s != null && (
                        <Delta
                          value={summary.avg_travel_time_s - baseSummary.avg_travel_time_s}
                          digits={1}
                          suffix=" s"
                        />
                      )}
                    </span>
                  </div>
                </div>
              )}
              <label className="check baseline-toggle">
                <input
                  type="checkbox"
                  checked={compareBaseline}
                  onChange={(event) => setCompareBaseline(event.target.checked)}
                />
                Show deltas on canvas and details
              </label>
            </div>
          ) : (
            <div className="note">
              Save the current network as a baseline, then apply changes (for example add a
              lane or raise demand) to see the before/after difference.
              <div>
                <button
                  className="btn"
                  style={{ marginTop: 8 }}
                  disabled={savingBaseline || !analysis}
                  onClick={handleSetBaseline}
                >
                  {savingBaseline ? 'Saving baseline...' : 'Set current as baseline'}
                </button>
              </div>
            </div>
          )}

          <Section title="Legend" />
          <Legend />

          <Section title="How it works" />
          <ol className="howto">
            <li>Add intersections (analyzed) and terminals (free ends) to the canvas.</li>
            <li>Drag from the dot in the middle of a node to another node to draw a road.</li>
            <li>Click a road to set its lanes, length and today's demand.</li>
            <li>Use the year slider and growth rate to project future traffic.</li>
            <li>Click any road or intersection to see its status, cause and optional fix.</li>
            <li>Use Settings to change capacity, speed, cycle time or vehicle space.</li>
          </ol>
        </>
      )}
    </>
  )
}

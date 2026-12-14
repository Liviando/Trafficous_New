import { useTraffic, roadPx } from '../store'
import { statusColor, statusLabel } from '../status'
import Legend from './Legend'
import type { NodeResult, RoadResult } from '../types'

function fmt(value: number | null | undefined, digits = 1, suffix = ''): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '--'
  return `${value.toFixed(digits)}${suffix}`
}

const clampNum = (raw: string, min: number, max: number) => {
  const n = Number(raw)
  if (!Number.isFinite(n)) return min
  return Math.min(max, Math.max(min, n))
}

function Section({ title }: { title: string }) {
  return <div className="section-title">{title}</div>
}

function Stat({ k, v }: { k: string; v: string | number }) {
  return (
    <div className="stat">
      <div className="stat-k">{k}</div>
      <div className="stat-v">{v}</div>
    </div>
  )
}

function StatusPill({ status, fallback = 'No result' }: { status?: string | null; fallback?: string }) {
  return (
    <span className={`pill ${status ?? 'unanalyzed'}`}>
      <i className="pill-dot" style={{ background: statusColor(status) }} />
      {status ? statusLabel(status) : fallback}
    </span>
  )
}

function Overview() {
  const nodes = useTraffic((s) => s.nodes)
  const roads = useTraffic((s) => s.roads)
  const years = useTraffic((s) => s.years)
  const analysis = useTraffic((s) => s.analysis)
  const loadPreset = useTraffic((s) => s.loadPreset)

  const intersections = nodes.filter((n) => n.isIntersection).length
  const roadCounts = analysis?.summary.road_counts ?? {}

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

          {analysis?.summary.worst_road && (
            <div className="note" style={{ marginTop: 10 }}>
              Worst road: <strong>{analysis.summary.worst_road}</strong>
              {analysis.summary.worst_node ? (
                <>
                  {' '}
                  | worst intersection: <strong>{analysis.summary.worst_node}</strong>
                </>
              ) : null}
            </div>
          )}
        </>
      )}

      <Section title="Legend" />
      <Legend />

      <Section title="How it works" />
      <ol className="howto">
        <li>Add intersections (analyzed) and terminals (free ends) to the canvas.</li>
        <li>Drag from the dot in the middle of a node to another node to draw a road.</li>
        <li>Click a road to set its lanes, length and today's demand.</li>
        <li>Use the year slider and growth rate to project future traffic.</li>
        <li>Click any road or intersection to see its status and cause.</li>
      </ol>
    </>
  )
}

function NodeDetails({ nodeId, result }: { nodeId: string; result: NodeResult | null }) {
  const node = useTraffic((s) => s.nodes.find((n) => n.id === nodeId))
  const roads = useTraffic((s) => s.roads)
  const analysis = useTraffic((s) => s.analysis)
  const updateNode = useTraffic((s) => s.updateNode)
  const removeNode = useTraffic((s) => s.removeNode)
  const select = useTraffic((s) => s.select)

  if (!node) return null
  const incoming = roads.filter((road) => road.to === nodeId)

  return (
    <>
      <div className="panel-head">
        <div>
          <div className="eyebrow">{node.isIntersection ? 'Intersection' : 'Terminal node'}</div>
          <h2>{node.label || node.id}</h2>
        </div>
        {node.isIntersection ? (
          <StatusPill
            status={result?.status}
            fallback={incoming.length ? 'No result' : 'No incoming roads'}
          />
        ) : (
          <span className="pill unanalyzed">Not analyzed</span>
        )}
      </div>

      <div className="field">
        <label>Name</label>
        <input
          type="text"
          value={node.label}
          onChange={(e) => updateNode(node.id, { label: e.target.value })}
        />
      </div>
      <label className="check">
        <input
          type="checkbox"
          checked={node.isIntersection}
          onChange={(e) => updateNode(node.id, { isIntersection: e.target.checked })}
        />
        Intersection (analyzed by the models)
      </label>

      {result && node.isIntersection && (
        <>
          <Section title="Intersection analysis" />
          <div className="stats">
            <Stat k="Incoming roads" v={result.n_incoming} />
            <Stat k="Total demand" v={`${result.total_demand.toFixed(0)} vph`} />
            <Stat k="Total lanes" v={result.total_lanes} />
            <Stat k="Node load ratio" v={result.node_load_ratio.toFixed(2)} />
            <Stat k="Busiest road" v={result.busiest_road_id} />
            <Stat k="Busiest ratio" v={result.busiest_road_load_ratio.toFixed(2)} />
          </div>
          <div className="cause-card">
            <div className="cause-title">{result.cause}</div>
            <p>{result.cause_text}</p>
          </div>
        </>
      )}

      {node.isIntersection && !result && (
        <div className="note">
          No incoming roads yet. Draw a road into this intersection to get an analysis.
        </div>
      )}

      <Section title={`Incoming roads (${incoming.length})`} />
      {incoming.length === 0 && <div className="note">No roads enter this node.</div>}
      {incoming.map((road) => {
        const roadResult = analysis?.roads.find((r) => r.id === road.id)
        return (
          <button
            key={road.id}
            className="road-row"
            onClick={() => select({ kind: 'road', id: road.id })}
          >
            <span className="road-dot" style={{ background: statusColor(roadResult?.status) }} />
            <span className="road-row-name">{road.id}</span>
            <span className="road-row-meta">
              {road.lanes} lane{road.lanes === 1 ? '' : 's'} - {Math.round(road.demandVph)} vph
            </span>
            <span className="road-row-ratio">{fmt(roadResult?.load_ratio, 2)}</span>
          </button>
        )
      })}

      <div className="panel-actions">
        <button className="btn danger" onClick={() => removeNode(node.id)}>
          Delete node
        </button>
      </div>
    </>
  )
}

function RoadDetails({ roadId, result }: { roadId: string; result: RoadResult | null }) {
  const road = useTraffic((s) => s.roads.find((r) => r.id === roadId))
  const roads = useTraffic((s) => s.roads)
  const updateRoad = useTraffic((s) => s.updateRoad)
  const removeRoad = useTraffic((s) => s.removeRoad)
  const addRoad = useTraffic((s) => s.addRoad)

  if (!road) return null
  const hasReverse = roads.some((r) => r.from === road.to && r.to === road.from)

  return (
    <>
      <div className="panel-head">
        <div>
          <div className="eyebrow">Road</div>
          <h2>
            {road.from} → {road.to}
          </h2>
        </div>
        {result?.analyzed ? (
          <StatusPill status={result.status} />
        ) : (
          <span className="pill unanalyzed">Not analyzed</span>
        )}
      </div>

      <div className="field-row">
        <div className="field">
          <label>Lanes</label>
          <input
            type="number"
            min={1}
            max={8}
            value={road.lanes}
            onChange={(e) => updateRoad(road.id, { lanes: clampNum(e.target.value, 1, 8) })}
          />
        </div>
        <div className="field">
          <label>Length (m)</label>
          <input
            type="number"
            min={1}
            value={road.lengthM}
            onChange={(e) => updateRoad(road.id, { lengthM: clampNum(e.target.value, 1, 10000) })}
          />
          <span className="field-hint">draws as ~{roadPx(road.lengthM)} px on the map</span>
        </div>
      </div>
      <div className="field">
        <label>Demand today (vph)</label>
        <input
          type="number"
          min={0}
          value={road.demandVph}
          onChange={(e) => updateRoad(road.id, { demandVph: clampNum(e.target.value, 0, 100000) })}
        />
      </div>

      {result?.analyzed ? (
        <>
          <Section title="Road analysis" />
          <div className="stats">
            <Stat k="Projected demand" v={`${fmt(result.demand_vph, 0)} vph`} />
            <Stat k="Capacity" v={`${fmt(result.capacity_vph, 0)} vph`} />
            <Stat k="Load ratio" v={fmt(result.load_ratio, 2)} />
            <Stat k="Travel time" v={`${fmt(result.travel_time_s, 1)} s`} />
            <Stat k="Green share" v={`${((result.green_share ?? 0) * 100).toFixed(0)}%`} />
            <Stat k="Risk group" v={result.risk_group ?? '--'} />
          </div>
          <div className="cause-card">
            <div className="cause-title">Predicted cause: {result.cause}</div>
            <p>{result.cause_text}</p>
            {result.cause === 'Road too short' && (
              <p className="cause-extra">
                Waiting queue is about {fmt(result.queue_vehicles, 0)} vehicles, but the road
                holds about {fmt(result.storage_vehicles, 0)}.
              </p>
            )}
          </div>
        </>
      ) : (
        <div className="note">
          This road does not enter an intersection, so it gets no model result. It is drawn gray.
        </div>
      )}

      <div className="panel-actions">
        {!hasReverse && (
          <button className="btn" onClick={() => addRoad(road.to, road.from)}>
            Add reverse direction
          </button>
        )}
        <button className="btn danger" onClick={() => removeRoad(road.id)}>
          Delete road
        </button>
      </div>
    </>
  )
}

export default function SidePanel() {
  const selection = useTraffic((s) => s.selection)
  const nodes = useTraffic((s) => s.nodes)
  const roads = useTraffic((s) => s.roads)
  const analysis = useTraffic((s) => s.analysis)

  let content
  if (selection?.kind === 'node' && nodes.some((n) => n.id === selection.id)) {
    const result = analysis?.nodes.find((n) => n.id === selection.id) ?? null
    content = <NodeDetails nodeId={selection.id} result={result} />
  } else if (selection?.kind === 'road' && roads.some((r) => r.id === selection.id)) {
    const result = analysis?.roads.find((r) => r.id === selection.id) ?? null
    content = <RoadDetails roadId={selection.id} result={result} />
  } else {
    content = <Overview />
  }

  return <aside className="side-panel">{content}</aside>
}

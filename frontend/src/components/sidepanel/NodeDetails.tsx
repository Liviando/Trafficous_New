import { useState } from 'react'
import { useTraffic } from '../../store'
import { statusColor, statusLabel } from '../../status'
import type { NodeResult, Road, Suggestion } from '../../types'
import { fmt, ModelCrossCheck, Section, Stat, StatusPill } from './shared'

interface PendingNodeFix {
  label: string
  roadId: string
  previous: Road
  before: NodeResult
}

export default function NodeDetails({
  nodeId,
  result,
}: {
  nodeId: string
  result: NodeResult | null
}) {
  const node = useTraffic((s) => s.nodes.find((n) => n.id === nodeId))
  const roads = useTraffic((s) => s.roads)
  const analysis = useTraffic((s) => s.analysis)
  const baseline = useTraffic((s) => s.baseline)
  const compareBaseline = useTraffic((s) => s.compareBaseline)
  const updateNode = useTraffic((s) => s.updateNode)
  const updateRoad = useTraffic((s) => s.updateRoad)
  const removeNode = useTraffic((s) => s.removeNode)
  const select = useTraffic((s) => s.select)
  const [pendingFix, setPendingFix] = useState<PendingNodeFix | null>(null)

  if (!node) return null
  const incoming = roads.filter((road) => road.to === nodeId)
  const baselineNode =
    compareBaseline && baseline
      ? baseline.analysis.nodes.find((n) => n.id === nodeId) ?? null
      : null

  const applySuggestion = (suggestion: Suggestion) => {
    if (!result) return
    const roadId = suggestion.road_id ?? result.busiest_road_id
    const target = roads.find((road) => road.id === roadId)
    if (!target) return
    const patch: Partial<Road> = {}
    if (typeof suggestion.params.lanes === 'number') {
      patch.lanes = suggestion.params.lanes
    }
    if (typeof suggestion.params.length_m === 'number') {
      patch.lengthM = suggestion.params.length_m
    }
    if (Object.keys(patch).length === 0) return
    setPendingFix({
      label: suggestion.label,
      roadId,
      previous: { ...target },
      before: result,
    })
    updateRoad(roadId, patch)
  }

  const undoFix = () => {
    if (!pendingFix) return
    updateRoad(pendingFix.roadId, {
      lanes: pendingFix.previous.lanes,
      lengthM: pendingFix.previous.lengthM,
    })
    setPendingFix(null)
  }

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
          onChange={(event) => updateNode(node.id, { label: event.target.value })}
        />
      </div>
      <label className="check">
        <input
          type="checkbox"
          checked={node.isIntersection}
          onChange={(event) => updateNode(node.id, { isIntersection: event.target.checked })}
        />
        Intersection (analysed by the traffic rules and models)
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
          <ModelCrossCheck
            cause={result.model_cause}
            causeConfidence={result.model_cause_confidence}
            status={result.model_status}
            statusConfidence={result.model_status_confidence}
          />

          {baselineNode && (
            <div className="baseline-note">
              Baseline node ratio: {fmt(baselineNode.node_load_ratio, 2)} (
              {statusLabel(baselineNode.status)}) → now {fmt(result.node_load_ratio, 2)} (
              {statusLabel(result.status)})
            </div>
          )}

          {result.suggestions.length > 0 && (
            <>
              <Section title="Try a fix" />
              {result.suggestions.map((suggestion) => (
                <button
                  key={suggestion.key}
                  className="suggestion-btn"
                  onClick={() => applySuggestion(suggestion)}
                >
                  <strong>{suggestion.label}</strong>
                  {suggestion.detail && <span>{suggestion.detail}</span>}
                </button>
              ))}
            </>
          )}

          {pendingFix && result && (
            <div className="fix-compare">
              <div className="fix-compare-head">
                <strong>{pendingFix.label}</strong>
                <button className="btn ghost small" onClick={undoFix}>
                  Undo change
                </button>
              </div>
              <div className="compare-row">
                <span>Node load ratio</span>
                <span>
                  {fmt(pendingFix.before.node_load_ratio, 2)} → {fmt(result.node_load_ratio, 2)}
                </span>
              </div>
              <div className="compare-row">
                <span>Status</span>
                <span>
                  {statusLabel(pendingFix.before.status)} → {statusLabel(result.status)}
                  <span
                    className="fix-dot"
                    style={{ background: statusColor(result.status) }}
                  />
                </span>
              </div>
            </div>
          )}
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

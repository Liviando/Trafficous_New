import { useState } from 'react'
import { roadPx, useTraffic } from '../../store'
import { statusLabel } from '../../status'
import type { Road, RoadResult, Suggestion } from '../../types'
import NumberField from '../NumberField'
import { fmt, ModelCrossCheck, Section, Stat, StatusPill } from './shared'

interface PendingRoadFix {
  label: string
  previous: Pick<Road, 'lanes' | 'lengthM'>
  before: RoadResult
}

export default function RoadDetails({
  roadId,
  result,
}: {
  roadId: string
  result: RoadResult | null
}) {
  const road = useTraffic((s) => s.roads.find((r) => r.id === roadId))
  const roads = useTraffic((s) => s.roads)
  const settings = useTraffic((s) => s.settings)
  const baseline = useTraffic((s) => s.baseline)
  const compareBaseline = useTraffic((s) => s.compareBaseline)
  const updateRoad = useTraffic((s) => s.updateRoad)
  const removeRoad = useTraffic((s) => s.removeRoad)
  const addRoad = useTraffic((s) => s.addRoad)
  const [pendingFix, setPendingFix] = useState<PendingRoadFix | null>(null)

  if (!road) return null
  const hasReverse = roads.some((r) => r.from === road.to && r.to === road.from)
  const baselineRoad =
    compareBaseline && baseline
      ? baseline.analysis.roads.find((r) => r.id === roadId) ?? null
      : null

  const applySuggestion = (suggestion: Suggestion) => {
    if (!result) return
    const patch: Partial<Road> = {}
    if (typeof suggestion.params.lanes === 'number') patch.lanes = suggestion.params.lanes
    if (typeof suggestion.params.length_m === 'number') patch.lengthM = suggestion.params.length_m
    if (Object.keys(patch).length === 0) return
    setPendingFix({
      label: suggestion.label,
      previous: { lanes: road.lanes, lengthM: road.lengthM },
      before: result,
    })
    updateRoad(road.id, patch)
  }

  const undoFix = () => {
    if (!pendingFix) return
    updateRoad(road.id, pendingFix.previous)
    setPendingFix(null)
  }

  const speedMs = settings.speed_kmh / 3.6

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
          <NumberField
            value={road.lanes}
            min={1}
            max={8}
            integer
            aria-label="Lanes"
            onChange={(value) => updateRoad(road.id, { lanes: value })}
          />
        </div>
        <div className="field">
          <label>Length (m)</label>
          <NumberField
            value={road.lengthM}
            min={1}
            max={10000}
            step={10}
            aria-label="Length in meters"
            onChange={(value) => updateRoad(road.id, { lengthM: value })}
          />
          <span className="field-hint">draws as ~{roadPx(road.lengthM)} px on the map</span>
        </div>
      </div>
      <div className="field">
        <label>Demand today (vph)</label>
        <NumberField
          value={road.demandVph}
          min={0}
          max={100000}
          step={10}
          aria-label="Demand today in vehicles per hour"
          onChange={(value) => updateRoad(road.id, { demandVph: value })}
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
            <Stat k="Queue" v={`${fmt(result.queue_vehicles, 0)} veh / ${fmt(result.queue_m, 0)} m`} />
            <Stat k="Road storage" v={`${fmt(result.storage_vehicles, 0)} veh`} />
          </div>

          {!result.signalized && (
            <div className="note" style={{ marginTop: 10 }}>
              No downstream intersection: this road is analyzed as an unsignalized approach
              (100% green share).
            </div>
          )}
          {result.spillback && (
            <div className="note warn" style={{ marginTop: 10 }}>
              Queue spillback: the waiting queue is longer than the road can store.
            </div>
          )}

          <div className="cause-card">
            <div className="cause-title">Cause (deterministic rules): {result.cause}</div>
            <p>{result.cause_text}</p>
            {result.cause === 'Road too short' && (
              <p className="cause-extra">
                Waiting queue is about {fmt(result.queue_vehicles, 0)} vehicles, but the road
                holds about {fmt(result.storage_vehicles, 0)}.
              </p>
            )}
          </div>
          <ModelCrossCheck
            cause={result.model_cause}
            causeConfidence={result.model_cause_confidence}
          />

          {baselineRoad && (
            <div className="baseline-note">
              Baseline load ratio: {fmt(baselineRoad.load_ratio, 2)} (
              {statusLabel(baselineRoad.status)}) → now {fmt(result.load_ratio, 2)} (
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
                <span>Load ratio</span>
                <span>
                  {fmt(pendingFix.before.load_ratio, 2)} → {fmt(result.load_ratio, 2)}
                </span>
              </div>
              <div className="compare-row">
                <span>Status</span>
                <span>
                  {statusLabel(pendingFix.before.status)} → {statusLabel(result.status)}
                </span>
              </div>
              <div className="compare-row">
                <span>Travel time</span>
                <span>
                  {fmt(pendingFix.before.travel_time_s, 1)} → {fmt(result.travel_time_s, 1)} s
                </span>
              </div>
              <div className="compare-row">
                <span>Cause</span>
                <span>
                  {pendingFix.before.cause} → {result.cause}
                </span>
              </div>
            </div>
          )}

          <details className="calc-details">
            <summary>How this was calculated</summary>
            <div className="calc-body">
              <p>
                <strong>Green share</strong> = {fmt(result.green_share, 4)}
                {result.signalized
                  ? ` (${result.n_incoming} incoming roads at ${result.to_node}; equal split unless overridden)`
                  : ' (unsignalized approach)'}
              </p>
              <p>
                <strong>Capacity</strong> = lanes × capacity/lane × green share ={' '}
                {result.lanes} × {settings.capacity_per_lane} × {fmt(result.green_share, 4)} ≈{' '}
                {fmt(result.capacity_vph, 1)} vph
              </p>
              <p>
                <strong>Load ratio</strong> = demand / capacity = {fmt(result.demand_vph, 1)} /{' '}
                {fmt(result.capacity_vph, 1)} = {fmt(result.load_ratio, 3)}
              </p>
              <p>
                <strong>Status</strong>: &lt; 0.70 healthy, 0.70–0.90 busy, &gt; 0.90 congested →{' '}
                {statusLabel(result.status)}
              </p>
              <p>
                <strong>Free-flow time</strong> = length / speed = {fmt(result.length_m, 0)} m / (
                {settings.speed_kmh} km/h ÷ 3.6 = {fmt(speedMs, 2)} m/s) ={' '}
                {fmt(result.free_flow_time_s, 2)} s
              </p>
              <p>
                <strong>BPR travel time</strong> = {fmt(result.free_flow_time_s, 2)} × (1 + 0.15 ×
                min({fmt(result.load_ratio, 3)}, 2)^4) = {fmt(result.travel_time_s, 2)} s
              </p>
              <p>
                <strong>Queue</strong> = demand / 3600 × cycle × (1 − green share) ={' '}
                {fmt(result.queue_vehicles, 1)} veh ≈ {fmt(result.queue_m, 1)} m
              </p>
              <p>
                <strong>Storage</strong> = lanes × length / space per vehicle = {road.lanes} ×{' '}
                {fmt(result.length_m, 0)} / {settings.vehicle_space_m} ={' '}
                {fmt(result.storage_vehicles, 1)} veh
              </p>
              <p>
                <strong>Extra time</strong> = travel time − free-flow time ={' '}
                {fmt(result.extra_time_s, 2)} s. K-Means groups roads into risk bands from
                load ratio (capped at 1.5) and extra time.
              </p>
            </div>
          </details>
        </>
      ) : (
        <div className="note">
          This road could not be analyzed with the current data. Check its endpoints and values.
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

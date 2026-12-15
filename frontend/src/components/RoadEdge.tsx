import { BaseEdge, EdgeLabelRenderer, getStraightPath, type EdgeProps } from '@xyflow/react'
import { statusColor, statusLabel } from '../status'
import type { RoadResult } from '../types'

const STATUS_GLYPH: Record<string, string> = {
  green: '✓',
  yellow: '!',
  red: '✕',
}

function dashPattern(status?: string | null): string | undefined {
  if (status === 'yellow') return '10 4'
  if (status === 'red') return '2 4'
  return undefined
}

export default function RoadEdge({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  markerEnd,
  data,
  selected,
}: EdgeProps) {
  const edgeData = (data as { result?: RoadResult; baselineResult?: RoadResult } | undefined)
  const result = edgeData?.result
  const baselineResult = edgeData?.baselineResult

  const dx = targetX - sourceX
  const dy = targetY - sourceY
  const len = Math.hypot(dx, dy) || 1
  const ux = dx / len
  const uy = dy / len

  // Perpendicular offset so the two directions of a road do not overlap.
  const offset = 7
  const ox = -uy * offset
  const oy = ux * offset

  // The handle sits at the node center, so trim the line to the node border.
  const startTrim = 30
  const endTrim = 34
  const sx = sourceX + ux * startTrim + ox
  const sy = sourceY + uy * startTrim + oy
  const tx = targetX - ux * endTrim + ox
  const ty = targetY - uy * endTrim + oy

  const [path, labelX, labelY] = getStraightPath({
    sourceX: sx,
    sourceY: sy,
    targetX: tx,
    targetY: ty,
  })

  const analyzed = result?.analyzed === true
  const color = analyzed ? statusColor(result?.status) : statusColor('unanalyzed')
  const status = result?.status ?? 'unanalyzed'
  const glyph = STATUS_GLYPH[status] ?? '?'

  let label = ''
  if (analyzed && result?.load_ratio != null) {
    label = `${glyph} ${result.load_ratio.toFixed(2)}`
    if (baselineResult?.load_ratio != null) {
      const delta = result.load_ratio - baselineResult.load_ratio
      label += ` (${delta > 0 ? '+' : ''}${delta.toFixed(2)})`
    }
  }

  return (
    <>
      <BaseEdge
        id={id}
        path={path}
        markerEnd={markerEnd}
        style={{
          stroke: color,
          strokeWidth: selected ? 7 : 5,
          strokeDasharray: analyzed ? dashPattern(result?.status) : '6 5',
          strokeLinecap: 'round',
          opacity: analyzed ? 0.95 : 0.75,
        }}
      />
      {analyzed && result?.load_ratio != null && (
        <EdgeLabelRenderer>
          <div
            className="edge-label"
            title={`${statusLabel(result.status)} — load ratio ${result.load_ratio.toFixed(2)}`}
            style={{
              transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)`,
              borderColor: color,
            }}
          >
            {label}
          </div>
        </EdgeLabelRenderer>
      )}
    </>
  )
}

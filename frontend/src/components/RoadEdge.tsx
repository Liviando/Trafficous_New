import { BaseEdge, EdgeLabelRenderer, getStraightPath, type EdgeProps } from '@xyflow/react'
import { statusColor } from '../status'
import type { RoadResult } from '../types'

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
  const result = (data as { result?: RoadResult } | undefined)?.result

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

  return (
    <>
      <BaseEdge
        id={id}
        path={path}
        markerEnd={markerEnd}
        style={{
          stroke: color,
          strokeWidth: selected ? 7 : 5,
          strokeDasharray: analyzed ? undefined : '6 5',
          opacity: analyzed ? 0.95 : 0.75,
        }}
      />
      {analyzed && result?.load_ratio != null && (
        <EdgeLabelRenderer>
          <div
            className="edge-label"
            style={{
              transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)`,
              borderColor: color,
            }}
          >
            {result.load_ratio.toFixed(2)}
          </div>
        </EdgeLabelRenderer>
      )}
    </>
  )
}

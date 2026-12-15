import { Handle, Position, type NodeProps } from '@xyflow/react'
import { statusColor, statusLabel } from '../status'

const STATUS_GLYPH: Record<string, string> = {
  green: '✓',
  yellow: '!',
  red: '✕',
}

export default function IntersectionNode({ data, selected }: NodeProps) {
  const status = typeof data.status === 'string' ? data.status : 'unanalyzed'
  const label = typeof data.label === 'string' ? data.label : ''
  const glyph = STATUS_GLYPH[status]
  return (
    <div
      className={`intersection-node ${selected ? 'selected' : ''}`}
      style={{ background: statusColor(status) }}
      title={statusLabel(status)}
    >
      <Handle type="source" position={Position.Right} className="focus-handle" />
      <span className="node-label">{label}</span>
      {glyph && (
        <span className="node-status-glyph" aria-label={statusLabel(status)}>
          {glyph}
        </span>
      )}
    </div>
  )
}

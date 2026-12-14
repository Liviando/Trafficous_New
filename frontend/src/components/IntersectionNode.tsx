import { Handle, Position, type NodeProps } from '@xyflow/react'
import { statusColor } from '../status'

export default function IntersectionNode({ data, selected }: NodeProps) {
  const status = typeof data.status === 'string' ? data.status : 'unanalyzed'
  const label = typeof data.label === 'string' ? data.label : ''
  return (
    <div
      className={`intersection-node ${selected ? 'selected' : ''}`}
      style={{ background: statusColor(status) }}
    >
      <Handle type="source" position={Position.Right} className="focus-handle" />
      <span className="node-label">{label}</span>
    </div>
  )
}

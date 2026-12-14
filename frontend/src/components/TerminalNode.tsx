import { Handle, Position, type NodeProps } from '@xyflow/react'

export default function TerminalNode({ data, selected }: NodeProps) {
  const label = typeof data.label === 'string' ? data.label : ''
  return (
    <div className={`terminal-node ${selected ? 'selected' : ''}`}>
      <Handle type="source" position={Position.Right} className="focus-handle" />
      <span className="terminal-label">{label}</span>
    </div>
  )
}

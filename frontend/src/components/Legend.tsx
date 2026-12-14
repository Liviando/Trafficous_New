import { STATUS_COLORS, STATUS_LABELS } from '../status'

const THRESHOLDS: Record<string, string> = {
  green: 'ratio < 0.7',
  yellow: '0.7 - 0.9',
  red: 'ratio > 0.9',
}

export default function Legend() {
  return (
    <div className="legend">
      {(['green', 'yellow', 'red'] as const).map((status) => (
        <div className="legend-row" key={status}>
          <span className="legend-swatch" style={{ background: STATUS_COLORS[status] }} />
          <span className="legend-name">{STATUS_LABELS[status]}</span>
          <span className="legend-threshold">{THRESHOLDS[status]}</span>
        </div>
      ))}
      <div className="legend-row">
        <span className="legend-swatch" style={{ background: STATUS_COLORS.unanalyzed }} />
        <span className="legend-name">No result</span>
        <span className="legend-threshold">free end / not built yet</span>
      </div>
    </div>
  )
}

import type { CSSProperties } from 'react'
import { STATUS_COLORS, STATUS_LABELS } from '../status'

const THRESHOLDS: Record<string, string> = {
  green: 'ratio < 0.7',
  yellow: '0.7 - 0.9',
  red: 'ratio > 0.9',
}

const GLYPHS: Record<string, string> = {
  green: '✓',
  yellow: '!',
  red: '✕',
}

const SWATCH_STYLES: Record<string, CSSProperties> = {
  green: { background: STATUS_COLORS.green },
  yellow: {
    background: `repeating-linear-gradient(90deg, ${STATUS_COLORS.yellow} 0 4px, transparent 4px 7px)`,
    border: `1px solid ${STATUS_COLORS.yellow}`,
  },
  red: {
    background: `repeating-linear-gradient(90deg, ${STATUS_COLORS.red} 0 2px, transparent 2px 5px)`,
    border: `1px solid ${STATUS_COLORS.red}`,
  },
  unanalyzed: { background: STATUS_COLORS.unanalyzed },
}

export default function Legend() {
  return (
    <div className="legend">
      {(['green', 'yellow', 'red'] as const).map((status) => (
        <div className="legend-row" key={status}>
          <span className="legend-swatch" style={SWATCH_STYLES[status]} />
          <span className="legend-name">
            {GLYPHS[status]} {STATUS_LABELS[status]}
          </span>
          <span className="legend-threshold">{THRESHOLDS[status]}</span>
        </div>
      ))}
      <div className="legend-row">
        <span className="legend-swatch" style={SWATCH_STYLES.unanalyzed} />
        <span className="legend-name">? No result</span>
        <span className="legend-threshold">not analyzed</span>
      </div>
      <div className="legend-note">Lines also differ by dash pattern and status glyph.</div>
    </div>
  )
}

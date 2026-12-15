import { statusColor, statusLabel } from '../../status'

export function fmt(value: number | null | undefined, digits = 1, suffix = ''): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '--'
  return `${value.toFixed(digits)}${suffix}`
}

export function Section({ title }: { title: string }) {
  return <div className="section-title">{title}</div>
}

export function Stat({ k, v }: { k: string; v: string | number }) {
  return (
    <div className="stat">
      <div className="stat-k">{k}</div>
      <div className="stat-v">{v}</div>
    </div>
  )
}

export function StatusPill({
  status,
  fallback = 'No result',
}: {
  status?: string | null
  fallback?: string
}) {
  return (
    <span className={`pill ${status ?? 'unanalyzed'}`}>
      <i className="pill-dot" style={{ background: statusColor(status) }} />
      {status ? statusLabel(status) : fallback}
    </span>
  )
}

export function ModelCrossCheck({
  cause,
  causeConfidence,
  status,
  statusConfidence,
}: {
  cause?: string | null
  causeConfidence?: number | null
  status?: string | null
  statusConfidence?: number | null
}) {
  if (!cause) return null
  return (
    <div className="model-note">
      <strong>Model cross-check:</strong> cause “{cause}”
      {causeConfidence != null ? ` (${Math.round(causeConfidence * 100)}% confidence)` : ''}
      {status ? (
        <>
          , status “{status}”
          {statusConfidence != null ? ` (${Math.round(statusConfidence * 100)}%)` : ''}
        </>
      ) : null}
      . The diagnosis above uses the deterministic traffic rules.
    </div>
  )
}

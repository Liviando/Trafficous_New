import type { AnalyzeResponse, NetworkNode, Road, SimulationSettings } from './types'

export async function analyzeNetwork(
  nodes: NetworkNode[],
  roads: Road[],
  growthPct: number,
  years: number,
  settings: SimulationSettings,
): Promise<AnalyzeResponse> {
  const res = await fetch('/api/analyze', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      nodes: nodes.map((n) => ({
        id: n.id,
        label: n.label,
        x: n.x,
        y: n.y,
        is_intersection: n.isIntersection,
      })),
      roads: roads.map((r) => ({
        id: r.id,
        from_node: r.from,
        to_node: r.to,
        lanes: r.lanes,
        length_m: r.lengthM,
        demand_vph: r.demandVph,
      })),
      growth_pct: growthPct,
      years,
      settings,
    }),
  })
  if (!res.ok) {
    const body = await res.json().catch(() => null)
    throw new Error(body?.detail ?? `Analysis request failed (${res.status})`)
  }
  return res.json()
}

export interface Health {
  models_loaded: boolean
  load_error: string | null
}

export async function checkHealth(): Promise<Health> {
  const res = await fetch('/api/health')
  if (!res.ok) throw new Error('Backend not reachable')
  return res.json()
}

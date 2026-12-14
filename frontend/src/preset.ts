import type { NetworkNode, Road } from './types'

// The sketch from the notebook (Step 10): intersections A and B with free ends
// W, S, N, E. One row per direction of travel.
export const presetNodes: NetworkNode[] = [
  { id: 'W', label: 'W', x: 100, y: 460, isIntersection: false },
  { id: 'S', label: 'S', x: 460, y: 720, isIntersection: false },
  { id: 'A', label: 'A', x: 460, y: 460, isIntersection: true },
  { id: 'B', label: 'B', x: 820, y: 330, isIntersection: true },
  { id: 'N', label: 'N', x: 820, y: 80, isIntersection: false },
  { id: 'E', label: 'E', x: 1180, y: 330, isIntersection: false },
]

export const presetRoads: Road[] = [
  { id: 'W->A', from: 'W', to: 'A', lanes: 2, lengthM: 300, demandVph: 900 },
  { id: 'S->A', from: 'S', to: 'A', lanes: 1, lengthM: 200, demandVph: 400 },
  { id: 'B->A', from: 'B', to: 'A', lanes: 2, lengthM: 250, demandVph: 700 },
  { id: 'A->B', from: 'A', to: 'B', lanes: 2, lengthM: 250, demandVph: 800 },
  { id: 'N->B', from: 'N', to: 'B', lanes: 1, lengthM: 150, demandVph: 300 },
  { id: 'B->E', from: 'B', to: 'E', lanes: 2, lengthM: 200, demandVph: 600 },
]

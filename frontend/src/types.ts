export type Status = 'green' | 'yellow' | 'red'

export interface NetworkNode {
  id: string
  label: string
  x: number
  y: number
  isIntersection: boolean
}

export interface Road {
  id: string
  from: string
  to: string
  lanes: number
  lengthM: number
  demandVph: number
}

export interface SimulationSettings {
  capacity_per_lane: number
  speed_kmh: number
  cycle_s: number
  vehicle_space_m: number
  green_shares: Record<string, Record<string, number>>
}

export interface Suggestion {
  key: string
  label: string
  detail: string
  road_id: string | null
  params: Record<string, number>
}

export interface RoadResult {
  id: string
  from_node: string | null
  to_node: string
  lanes: number | null
  length_m: number | null
  demand_vph: number
  analyzed: boolean
  signalized: boolean
  n_incoming: number | null
  green_share: number | null
  capacity_vph: number | null
  load_ratio: number | null
  status: Status | null
  travel_time_s: number | null
  free_flow_time_s: number | null
  extra_time_s: number | null
  cause: string | null
  cause_text: string | null
  model_cause: string | null
  model_cause_confidence: number | null
  risk_group: string | null
  queue_vehicles: number | null
  queue_m: number | null
  storage_vehicles: number | null
  spillback: boolean | null
  suggestions: Suggestion[]
}

export interface NodeResult {
  id: string
  n_incoming: number
  total_demand: number
  total_lanes: number
  busiest_road_id: string
  busiest_road_demand: number
  busiest_road_lanes: number
  busiest_road_load_ratio: number
  node_load_ratio: number
  status: Status
  cause: string
  cause_text: string
  model_status: string | null
  model_status_confidence: number | null
  model_cause: string | null
  model_cause_confidence: number | null
  suggestions: Suggestion[]
}

export interface RankedRoad {
  id: string
  to_node: string
  load_ratio: number
  status: Status
}

export interface RankedNode {
  id: string
  node_load_ratio: number
  status: Status
  n_incoming: number
}

export interface Summary {
  road_counts: Record<string, number>
  node_counts: Record<string, number>
  worst_road: string | null
  worst_node: string | null
  avg_travel_time_s: number | null
  avg_load_ratio: number | null
  total_length_m: number
  congested_length_m: number
  top_roads: RankedRoad[]
  top_nodes: RankedNode[]
}

export interface AnalyzeResponse {
  roads: RoadResult[]
  nodes: NodeResult[]
  summary: Summary
  settings: SimulationSettings
}

export interface Selection {
  kind: 'node' | 'road'
  id: string
}

export interface ScenarioFile {
  version: 1
  nodes: NetworkNode[]
  roads: Road[]
  years: number
  growthPct: number
  twoWay: boolean
  scaleLengths: boolean
  settings: SimulationSettings
}

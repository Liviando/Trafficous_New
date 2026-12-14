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

export interface RoadResult {
  id: string
  to_node: string
  demand_vph: number
  analyzed: boolean
  n_incoming: number | null
  green_share: number | null
  capacity_vph: number | null
  load_ratio: number | null
  status: Status | null
  travel_time_s: number | null
  cause: string | null
  cause_text: string | null
  risk_group: string | null
  queue_vehicles: number | null
  storage_vehicles: number | null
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
}

export interface Summary {
  road_counts: Record<string, number>
  node_counts: Record<string, number>
  worst_road: string | null
  worst_node: string | null
}

export interface AnalyzeResponse {
  roads: RoadResult[]
  nodes: NodeResult[]
  summary: Summary
}

export interface Selection {
  kind: 'node' | 'road'
  id: string
}

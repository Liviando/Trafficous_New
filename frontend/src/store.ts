import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { presetNodes, presetRoads } from './preset'
import type {
  AnalyzeResponse,
  NetworkNode,
  Road,
  ScenarioFile,
  Selection,
  SimulationSettings,
} from './types'

const nextId = (prefix: string, nodes: NetworkNode[]) => {
  let index = 1
  const existing = new Set(nodes.map((node) => node.id))
  while (existing.has(`${prefix}${index}`)) index += 1
  return `${prefix}${index}`
}

// ---------- map length scaling ----------
// 1 meter on the road = 1 pixel on the map (200 m is the baseline), clamped so
// tiny roads stay clickable and long roads stay on screen.
const PX_PER_M = 1
const MIN_EDGE_PX = 80
const MAX_EDGE_PX = 700

export const roadPx = (lengthM: number) =>
  Math.min(MAX_EDGE_PX, Math.max(MIN_EDGE_PX, lengthM * PX_PER_M))

export const DEFAULT_SETTINGS: SimulationSettings = {
  capacity_per_lane: 1800,
  speed_kmh: 40,
  cycle_s: 60,
  vehicle_space_m: 7.5,
  green_shares: {},
}

/**
 * Relax the node positions until each road's drawn length matches its real
 * length. Works like a small spring system: every road pulls/pushes its two
 * endpoints until the distance equals roadPx(lengthM), while the network's
 * centre of gravity stays where it was.
 */
function arrangeByLength(nodes: NetworkNode[], roads: Road[]): NetworkNode[] {
  if (nodes.length < 2 || roads.length === 0) return nodes

  const pos = new Map(nodes.map((n) => [n.id, { x: n.x, y: n.y }]))
  const centre = nodes.reduce(
    (acc, n) => ({ x: acc.x + n.x / nodes.length, y: acc.y + n.y / nodes.length }),
    { x: 0, y: 0 },
  )

  for (let iter = 0; iter < 160; iter++) {
    const delta = new Map(nodes.map((n) => [n.id, { x: 0, y: 0, w: 0 }]))
    for (const road of roads) {
      const a = pos.get(road.from)
      const b = pos.get(road.to)
      if (!a || !b) continue
      const dx = b.x - a.x
      const dy = b.y - a.y
      const dist = Math.hypot(dx, dy) || 1
      const desired = roadPx(road.lengthM)
      const correction = ((dist - desired) / dist) * 0.5
      const ux = dx / dist
      const uy = dy / dist
      const da = delta.get(road.from)!
      const db = delta.get(road.to)!
      da.x += ux * dist * correction
      da.y += uy * dist * correction
      da.w += 1
      db.x -= ux * dist * correction
      db.y -= uy * dist * correction
      db.w += 1
    }
    for (const n of nodes) {
      const p = pos.get(n.id)!
      const d = delta.get(n.id)!
      if (d.w > 0) {
        p.x += d.x / d.w
        p.y += d.y / d.w
      }
    }
  }

  const newCentre = nodes.reduce(
    (acc, n) => {
      const p = pos.get(n.id)!
      return { x: acc.x + p.x / nodes.length, y: acc.y + p.y / nodes.length }
    },
    { x: 0, y: 0 },
  )

  return nodes.map((n) => {
    const p = pos.get(n.id)!
    return {
      ...n,
      x: Math.round(p.x - newCentre.x + centre.x),
      y: Math.round(p.y - newCentre.y + centre.y),
    }
  })
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const isFiniteNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value)

function parseSettings(raw: unknown): SimulationSettings | null {
  if (raw === undefined) return { ...DEFAULT_SETTINGS }
  if (!isRecord(raw)) return null

  const pick = (key: keyof SimulationSettings, fallback: number) => {
    const value = raw[key]
    if (value === undefined) return fallback
    return isFiniteNumber(value) ? value : null
  }
  const capacity = pick('capacity_per_lane', DEFAULT_SETTINGS.capacity_per_lane)
  const speed = pick('speed_kmh', DEFAULT_SETTINGS.speed_kmh)
  const cycle = pick('cycle_s', DEFAULT_SETTINGS.cycle_s)
  const space = pick('vehicle_space_m', DEFAULT_SETTINGS.vehicle_space_m)
  if (capacity === null || speed === null || cycle === null || space === null) return null

  const greenSharesRaw = raw.green_shares
  const greenShares: Record<string, Record<string, number>> = {}
  if (greenSharesRaw !== undefined) {
    if (!isRecord(greenSharesRaw)) return null
    for (const [nodeId, shares] of Object.entries(greenSharesRaw)) {
      if (!isRecord(shares)) return null
      greenShares[nodeId] = {}
      for (const [roadId, share] of Object.entries(shares)) {
        if (!isFiniteNumber(share)) return null
        greenShares[nodeId][roadId] = share
      }
    }
  }
  return {
    capacity_per_lane: Math.min(5000, Math.max(100, capacity)),
    speed_kmh: Math.min(150, Math.max(5, speed)),
    cycle_s: Math.min(600, Math.max(10, cycle)),
    vehicle_space_m: Math.min(30, Math.max(2, space)),
    green_shares: greenShares,
  }
}

function parseScenario(raw: unknown): { scenario: ScenarioFile } | { error: string } {
  if (!isRecord(raw)) return { error: 'Scenario file must be a JSON object.' }
  if (raw.version !== 1) return { error: 'Unsupported scenario version (expected version 1).' }
  if (!Array.isArray(raw.nodes)) return { error: 'Scenario is missing a nodes array.' }
  if (!Array.isArray(raw.roads)) return { error: 'Scenario is missing a roads array.' }

  const nodes: NetworkNode[] = []
  const nodeIds = new Set<string>()
  for (const item of raw.nodes) {
    if (!isRecord(item)) return { error: 'Every node must be an object.' }
    if (typeof item.id !== 'string' || !item.id.trim()) return { error: 'Node id must be a non-empty string.' }
    if (nodeIds.has(item.id)) return { error: `Duplicate node id: ${item.id}` }
    if (!isFiniteNumber(item.x) || !isFiniteNumber(item.y)) return { error: `Node ${item.id} has invalid coordinates.` }
    if (typeof item.isIntersection !== 'boolean') return { error: `Node ${item.id} needs isIntersection true/false.` }
    nodeIds.add(item.id)
    nodes.push({
      id: item.id,
      label: typeof item.label === 'string' ? item.label : item.id,
      x: item.x,
      y: item.y,
      isIntersection: item.isIntersection,
    })
  }
  if (nodes.length > 500) return { error: 'Scenario has more than 500 nodes.' }

  const roads: Road[] = []
  const roadIds = new Set<string>()
  const pairs = new Set<string>()
  for (const item of raw.roads) {
    if (!isRecord(item)) return { error: 'Every road must be an object.' }
    if (typeof item.id !== 'string' || !item.id.trim()) return { error: 'Road id must be a non-empty string.' }
    if (roadIds.has(item.id)) return { error: `Duplicate road id: ${item.id}` }
    if (typeof item.from !== 'string' || typeof item.to !== 'string') return { error: `Road ${item.id} needs from and to node ids.` }
    if (!nodeIds.has(item.from) || !nodeIds.has(item.to)) return { error: `Road ${item.id} refers to a missing node.` }
    if (item.from === item.to) return { error: `Road ${item.id} cannot connect a node to itself.` }
    const pair = `${item.from}->${item.to}`
    if (pairs.has(pair)) return { error: `Duplicate road direction: ${pair}` }
    if (!isFiniteNumber(item.lanes) || !isFiniteNumber(item.lengthM) || !isFiniteNumber(item.demandVph)) {
      return { error: `Road ${item.id} has invalid numeric fields.` }
    }
    roadIds.add(item.id)
    pairs.add(pair)
    roads.push({
      id: item.id,
      from: item.from,
      to: item.to,
      lanes: Math.min(8, Math.max(1, Math.round(item.lanes))),
      lengthM: Math.min(10000, Math.max(1, item.lengthM)),
      demandVph: Math.min(100000, Math.max(0, item.demandVph)),
    })
  }
  if (roads.length > 2000) return { error: 'Scenario has more than 2000 roads.' }

  const settings = parseSettings(raw.settings)
  if (!settings) return { error: 'Scenario has invalid simulation settings.' }

  return {
    scenario: {
      version: 1,
      nodes,
      roads,
      years: isFiniteNumber(raw.years) ? Math.min(10, Math.max(0, Math.round(raw.years))) : 0,
      growthPct: isFiniteNumber(raw.growthPct) ? Math.min(50, Math.max(0, raw.growthPct)) : 5,
      twoWay: typeof raw.twoWay === 'boolean' ? raw.twoWay : true,
      scaleLengths: typeof raw.scaleLengths === 'boolean' ? raw.scaleLengths : true,
      settings,
    },
  }
}

export interface BaselineSnapshot {
  analysis: AnalyzeResponse
  label: string
}

interface TrafficState {
  nodes: NetworkNode[]
  roads: Road[]
  selection: Selection | null
  years: number
  growthPct: number
  twoWay: boolean
  scaleLengths: boolean
  settings: SimulationSettings
  analysis: AnalyzeResponse | null
  analyzing: boolean
  error: string | null
  baseline: BaselineSnapshot | null
  compareBaseline: boolean

  addNode: (isIntersection: boolean) => void
  moveNode: (id: string, x: number, y: number) => void
  updateNode: (id: string, patch: Partial<NetworkNode>) => void
  removeNode: (id: string) => void
  addRoad: (from: string, to: string) => void
  updateRoad: (id: string, patch: Partial<Road>) => void
  removeRoad: (id: string) => void
  select: (selection: Selection | null) => void
  setYears: (years: number) => void
  setGrowth: (growth: number) => void
  setTwoWay: (twoWay: boolean) => void
  setScaleLengths: (scaleLengths: boolean) => void
  setSettings: (patch: Partial<SimulationSettings>) => void
  resetSettings: () => void
  setAnalysis: (analysis: AnalyzeResponse | null) => void
  setAnalyzing: (analyzing: boolean) => void
  setError: (error: string | null) => void
  setBaseline: (baseline: BaselineSnapshot | null) => void
  setCompareBaseline: (compare: boolean) => void
  loadPreset: () => void
  clearAll: () => void
  exportScenario: () => string
  importScenario: (raw: unknown) => string | null
}

export const useTraffic = create<TrafficState>()(
  persist(
    (set, get) => ({
      nodes: [],
      roads: [],
      selection: null,
      years: 0,
      growthPct: 5,
      twoWay: true,
      scaleLengths: true,
      settings: { ...DEFAULT_SETTINGS },
      analysis: null,
      analyzing: false,
      error: null,
      baseline: null,
      compareBaseline: false,

      addNode: (isIntersection) =>
        set((state) => {
          const id = nextId(isIntersection ? 'I' : 'T', state.nodes)
          const n = state.nodes.length
          const node: NetworkNode = {
            id,
            label: id,
            x: 240 + (n % 4) * 160,
            y: 160 + Math.floor(n / 4) * 130,
            isIntersection,
          }
          return { nodes: [...state.nodes, node], selection: { kind: 'node', id } }
        }),

      moveNode: (id, x, y) =>
        set((state) => ({
          nodes: state.nodes.map((node) => (node.id === id ? { ...node, x, y } : node)),
        })),

      updateNode: (id, patch) =>
        set((state) => ({
          nodes: state.nodes.map((node) => (node.id === id ? { ...node, ...patch } : node)),
        })),

      removeNode: (id) =>
        set((state) => ({
          nodes: state.nodes.filter((node) => node.id !== id),
          roads: state.roads.filter((road) => road.from !== id && road.to !== id),
          selection:
            state.selection?.kind === 'node' && state.selection.id === id
              ? null
              : state.selection,
        })),

      addRoad: (from, to) =>
        set((state) => {
          if (from === to) return {}
          if (state.roads.some((road) => road.from === from && road.to === to)) return {}
          const make = (a: string, b: string): Road => ({
            id: `${a}->${b}`,
            from: a,
            to: b,
            lanes: 1,
            lengthM: 200,
            demandVph: 300,
          })
          const added = [make(from, to)]
          if (state.twoWay && !state.roads.some((road) => road.from === to && road.to === from)) {
            added.push(make(to, from))
          }
          const roads = [...state.roads, ...added]
          return {
            roads,
            nodes: state.scaleLengths ? arrangeByLength(state.nodes, roads) : state.nodes,
            selection: { kind: 'road', id: added[0].id },
          }
        }),

      updateRoad: (id, patch) =>
        set((state) => {
          const roads = state.roads.map((road) => (road.id === id ? { ...road, ...patch } : road))
          return {
            roads,
            nodes:
              state.scaleLengths && patch.lengthM !== undefined
                ? arrangeByLength(state.nodes, roads)
                : state.nodes,
          }
        }),

      removeRoad: (id) =>
        set((state) => ({
          roads: state.roads.filter((road) => road.id !== id),
          selection:
            state.selection?.kind === 'road' && state.selection.id === id
              ? null
              : state.selection,
        })),

      select: (selection) => set({ selection }),
      setYears: (years) => set({ years }),
      setGrowth: (growthPct) => set({ growthPct }),
      setTwoWay: (twoWay) => set({ twoWay }),
      setScaleLengths: (scaleLengths) =>
        set((state) => ({
          scaleLengths,
          nodes: scaleLengths ? arrangeByLength(state.nodes, state.roads) : state.nodes,
        })),
      setSettings: (patch) =>
        set((state) => ({ settings: { ...state.settings, ...patch } })),
      resetSettings: () => set({ settings: { ...DEFAULT_SETTINGS } }),
      setAnalysis: (analysis) => set({ analysis }),
      setAnalyzing: (analyzing) => set({ analyzing }),
      setError: (error) => set({ error }),
      setBaseline: (baseline) => set({ baseline, compareBaseline: baseline ? get().compareBaseline : false }),
      setCompareBaseline: (compareBaseline) => set({ compareBaseline }),

      loadPreset: () =>
        set((state) => {
          const nodes = presetNodes.map((node) => ({ ...node }))
          const roads = presetRoads.map((road) => ({ ...road }))
          return {
            nodes: state.scaleLengths ? arrangeByLength(nodes, roads) : nodes,
            roads,
            selection: null,
            years: 0,
            growthPct: 5,
            baseline: null,
            compareBaseline: false,
          }
        }),

      clearAll: () =>
        set({
          nodes: [],
          roads: [],
          selection: null,
          analysis: null,
          error: null,
          baseline: null,
          compareBaseline: false,
        }),

      exportScenario: () => {
        const state = get()
        const file: ScenarioFile = {
          version: 1,
          nodes: state.nodes,
          roads: state.roads,
          years: state.years,
          growthPct: state.growthPct,
          twoWay: state.twoWay,
          scaleLengths: state.scaleLengths,
          settings: state.settings,
        }
        return JSON.stringify(file, null, 2)
      },

      importScenario: (raw) => {
        const parsed = parseScenario(raw)
        if ('error' in parsed) return parsed.error
        const { scenario } = parsed
        set({
          nodes: scenario.nodes,
          roads: scenario.roads,
          years: scenario.years,
          growthPct: scenario.growthPct,
          twoWay: scenario.twoWay,
          scaleLengths: scenario.scaleLengths,
          settings: scenario.settings,
          selection: null,
          analysis: null,
          error: null,
          baseline: null,
          compareBaseline: false,
        })
        return null
      },
    }),
    {
      name: 'trafficous-scenario-v1',
      partialize: (state) => ({
        nodes: state.nodes,
        roads: state.roads,
        years: state.years,
        growthPct: state.growthPct,
        twoWay: state.twoWay,
        scaleLengths: state.scaleLengths,
        settings: state.settings,
      }),
    },
  ),
)

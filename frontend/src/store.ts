import { create } from 'zustand'
import { presetNodes, presetRoads } from './preset'
import type { AnalyzeResponse, NetworkNode, Road, Selection } from './types'

let counter = 1
const nextId = (prefix: string) => `${prefix}${counter++}`

// ---------- map length scaling ----------
// 1 meter on the road = 1 pixel on the map (200 m is the baseline), clamped so
// tiny roads stay clickable and long roads stay on screen.
const PX_PER_M = 1
const MIN_EDGE_PX = 80
const MAX_EDGE_PX = 700

export const roadPx = (lengthM: number) =>
  Math.min(MAX_EDGE_PX, Math.max(MIN_EDGE_PX, lengthM * PX_PER_M))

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

interface TrafficState {
  nodes: NetworkNode[]
  roads: Road[]
  selection: Selection | null
  years: number
  growthPct: number
  twoWay: boolean
  scaleLengths: boolean
  analysis: AnalyzeResponse | null
  analyzing: boolean
  error: string | null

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
  setAnalysis: (analysis: AnalyzeResponse | null) => void
  setAnalyzing: (analyzing: boolean) => void
  setError: (error: string | null) => void
  loadPreset: () => void
  clearAll: () => void
}

export const useTraffic = create<TrafficState>((set) => ({
  nodes: [],
  roads: [],
  selection: null,
  years: 0,
  growthPct: 5,
  twoWay: true,
  scaleLengths: true,
  analysis: null,
  analyzing: false,
  error: null,

  addNode: (isIntersection) =>
    set((state) => {
      const id = nextId(isIntersection ? 'I' : 'T')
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
      selection: state.selection?.kind === 'node' && state.selection.id === id ? null : state.selection,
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
      selection: state.selection?.kind === 'road' && state.selection.id === id ? null : state.selection,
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
  setAnalysis: (analysis) => set({ analysis }),
  setAnalyzing: (analyzing) => set({ analyzing }),
  setError: (error) => set({ error }),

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
      }
    }),

  clearAll: () => set({ nodes: [], roads: [], selection: null, analysis: null, error: null }),
}))

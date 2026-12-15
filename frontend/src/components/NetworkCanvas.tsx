import { useCallback, useMemo } from 'react'
import {
  Background,
  ConnectionMode,
  Controls,
  MarkerType,
  ReactFlow,
  type Connection,
  type Edge,
  type Node,
  type NodeChange,
} from '@xyflow/react'
import { useTraffic } from '../store'
import { statusColor } from '../status'
import IntersectionNode from './IntersectionNode'
import TerminalNode from './TerminalNode'
import RoadEdge from './RoadEdge'
import Toolbar from './Toolbar'

const nodeTypes = { intersection: IntersectionNode, terminal: TerminalNode }
const edgeTypes = { road: RoadEdge }

export default function NetworkCanvas() {
  const nodes = useTraffic((s) => s.nodes)
  const roads = useTraffic((s) => s.roads)
  const analysis = useTraffic((s) => s.analysis)
  const baseline = useTraffic((s) => s.baseline)
  const compareBaseline = useTraffic((s) => s.compareBaseline)
  const selection = useTraffic((s) => s.selection)
  const scaleLengths = useTraffic((s) => s.scaleLengths)
  const moveNode = useTraffic((s) => s.moveNode)
  const removeNode = useTraffic((s) => s.removeNode)
  const removeRoad = useTraffic((s) => s.removeRoad)
  const addRoad = useTraffic((s) => s.addRoad)
  const select = useTraffic((s) => s.select)

  const nodeStatus = useMemo(
    () => new Map((analysis?.nodes ?? []).map((n) => [n.id, n.status])),
    [analysis],
  )
  const roadResults = useMemo(
    () => new Map((analysis?.roads ?? []).map((r) => [r.id, r])),
    [analysis],
  )
  const baselineRoadResults = useMemo(
    () =>
      new Map(
        compareBaseline && baseline
          ? baseline.analysis.roads.map((r) => [r.id, r])
          : [],
      ),
    [baseline, compareBaseline],
  )

  const rfNodes: Node[] = useMemo(
    () =>
      nodes.map((node) => ({
        id: node.id,
        type: node.isIntersection ? 'intersection' : 'terminal',
        position: { x: node.x, y: node.y },
        selected: selection?.kind === 'node' && selection.id === node.id,
        data: {
          label: node.label,
          status: node.isIntersection ? (nodeStatus.get(node.id) ?? 'unanalyzed') : 'terminal',
        },
      })),
    [nodes, nodeStatus, selection],
  )

  const rfEdges: Edge[] = useMemo(
    () =>
      roads.map((road) => {
        const result = roadResults.get(road.id)
        const color = result?.analyzed ? statusColor(result.status) : statusColor('unanalyzed')
        return {
          id: road.id,
          source: road.from,
          target: road.to,
          type: 'road',
          selected: selection?.kind === 'road' && selection.id === road.id,
          data: {
            result,
            baselineResult: baselineRoadResults.get(road.id),
          },
          markerEnd: { type: MarkerType.ArrowClosed, color, width: 18, height: 18 },
        }
      }),
    [roads, roadResults, baselineRoadResults, selection],
  )

  const onNodesChange = useCallback(
    (changes: NodeChange[]) => {
      for (const change of changes) {
        if (change.type === 'position' && change.position) {
          moveNode(change.id, change.position.x, change.position.y)
        }
      }
    },
    [moveNode],
  )

  const onNodesDelete = useCallback(
    (deleted: Node[]) => deleted.forEach((node) => removeNode(node.id)),
    [removeNode],
  )

  const onEdgesDelete = useCallback(
    (deleted: Edge[]) => deleted.forEach((edge) => removeRoad(edge.id)),
    [removeRoad],
  )

  const onConnect = useCallback(
    (connection: Connection) => {
      if (connection.source && connection.target) addRoad(connection.source, connection.target)
    },
    [addRoad],
  )

  return (
    <div className="canvas">
      <Toolbar />
      <ReactFlow
        nodes={rfNodes}
        edges={rfEdges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        onNodesChange={onNodesChange}
        onNodesDelete={onNodesDelete}
        onEdgesDelete={onEdgesDelete}
        onConnect={onConnect}
        onNodeClick={(_, node) => select({ kind: 'node', id: node.id })}
        onEdgeClick={(_, edge) => select({ kind: 'road', id: edge.id })}
        onPaneClick={() => select(null)}
        connectionMode={ConnectionMode.Loose}
        nodesDraggable={!scaleLengths}
        fitView
        minZoom={0.2}
        maxZoom={2}
        deleteKeyCode={['Delete', 'Backspace']}
      >
        <Background gap={22} color="#d7dde5" />
        <Controls showInteractive={false} />
      </ReactFlow>
    </div>
  )
}

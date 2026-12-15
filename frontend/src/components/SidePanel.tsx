import { useTraffic } from '../store'
import Overview from './sidepanel/Overview'
import NodeDetails from './sidepanel/NodeDetails'
import RoadDetails from './sidepanel/RoadDetails'

export default function SidePanel() {
  const selection = useTraffic((s) => s.selection)
  const nodes = useTraffic((s) => s.nodes)
  const roads = useTraffic((s) => s.roads)
  const analysis = useTraffic((s) => s.analysis)

  let content
  if (selection?.kind === 'node' && nodes.some((n) => n.id === selection.id)) {
    const result = analysis?.nodes.find((n) => n.id === selection.id) ?? null
    content = <NodeDetails key={`node-${selection.id}`} nodeId={selection.id} result={result} />
  } else if (selection?.kind === 'road' && roads.some((r) => r.id === selection.id)) {
    const result = analysis?.roads.find((r) => r.id === selection.id) ?? null
    content = <RoadDetails key={`road-${selection.id}`} roadId={selection.id} result={result} />
  } else {
    content = <Overview />
  }

  return <aside className="side-panel">{content}</aside>
}

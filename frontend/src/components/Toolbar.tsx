import { useTraffic } from '../store'

export default function Toolbar() {
  const addNode = useTraffic((s) => s.addNode)
  const twoWay = useTraffic((s) => s.twoWay)
  const setTwoWay = useTraffic((s) => s.setTwoWay)
  const scaleLengths = useTraffic((s) => s.scaleLengths)
  const setScaleLengths = useTraffic((s) => s.setScaleLengths)
  const loadPreset = useTraffic((s) => s.loadPreset)
  const clearAll = useTraffic((s) => s.clearAll)

  return (
    <div className="toolbar export-hide">
      <button className="btn" onClick={() => addNode(true)} title="Add an intersection node">
        + Intersection
      </button>
      <button className="btn" onClick={() => addNode(false)} title="Add a free-end node">
        + Terminal
      </button>
      <label className="check" title="Also create the opposite direction when you connect two nodes">
        <input type="checkbox" checked={twoWay} onChange={(e) => setTwoWay(e.target.checked)} />
        Two-way
      </label>
      <label
        className="check"
        title="Auto-arrange the map so a road's drawn length matches its length in meters (200 m = 200 px). Turn off to drag nodes freely."
      >
        <input
          type="checkbox"
          checked={scaleLengths}
          onChange={(e) => setScaleLengths(e.target.checked)}
        />
        Length scale
      </label>
      <span className="toolbar-sep" />
      <button className="btn" onClick={loadPreset}>
        Load example
      </button>
      <button className="btn ghost" onClick={clearAll}>
        Clear
      </button>
    </div>
  )
}

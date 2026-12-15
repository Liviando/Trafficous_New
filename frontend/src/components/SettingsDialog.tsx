import { DEFAULT_SETTINGS, useTraffic } from '../store'
import NumberField from './NumberField'

interface SettingsDialogProps {
  open: boolean
  onClose: () => void
}

export default function SettingsDialog({ open, onClose }: SettingsDialogProps) {
  const settings = useTraffic((s) => s.settings)
  const setSettings = useTraffic((s) => s.setSettings)
  const resetSettings = useTraffic((s) => s.resetSettings)

  if (!open) return null

  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={onClose}>
      <div
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-title"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="modal-head">
          <div>
            <div className="eyebrow">Simulation parameters</div>
            <h2 id="settings-title">Traffic settings</h2>
          </div>
          <button className="btn ghost" onClick={onClose}>
            Close
          </button>
        </div>
        <p className="modal-note">
          Changing these values re-runs the whole analysis. Defaults match the
          original Trafficous model.
        </p>

        <div className="field-row">
          <div className="field">
            <label>Capacity per lane (vph)</label>
            <NumberField
              value={settings.capacity_per_lane}
              min={100}
              max={5000}
              step={50}
              aria-label="Capacity per lane"
              onChange={(value) => setSettings({ capacity_per_lane: value })}
            />
          </div>
          <div className="field">
            <label>Free-flow speed (km/h)</label>
            <NumberField
              value={settings.speed_kmh}
              min={5}
              max={150}
              step={1}
              aria-label="Free-flow speed"
              onChange={(value) => setSettings({ speed_kmh: value })}
            />
          </div>
        </div>
        <div className="field-row">
          <div className="field">
            <label>Signal cycle (s)</label>
            <NumberField
              value={settings.cycle_s}
              min={10}
              max={600}
              step={5}
              aria-label="Signal cycle"
              onChange={(value) => setSettings({ cycle_s: value })}
            />
          </div>
          <div className="field">
            <label>Space per vehicle (m)</label>
            <NumberField
              value={settings.vehicle_space_m}
              min={2}
              max={30}
              step={0.5}
              aria-label="Space per vehicle"
              onChange={(value) => setSettings({ vehicle_space_m: value })}
            />
          </div>
        </div>

        <div className="modal-actions">
          <button
            className="btn"
            onClick={() =>
              setSettings({
                capacity_per_lane: DEFAULT_SETTINGS.capacity_per_lane,
                speed_kmh: DEFAULT_SETTINGS.speed_kmh,
                cycle_s: DEFAULT_SETTINGS.cycle_s,
                vehicle_space_m: DEFAULT_SETTINGS.vehicle_space_m,
              })
            }
          >
            Restore defaults
          </button>
          <button className="btn" onClick={resetSettings}>
            Reset everything
          </button>
        </div>
      </div>
    </div>
  )
}

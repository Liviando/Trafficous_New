# Trafficous

AI-assisted road-network analysis and congestion projection for the browser.

Build a road network from nodes (intersections / free ends) and directed roads,
enter lanes, length and today's demand, then watch the analysis colour the
network green / yellow / red and explain *why* each road or intersection got its
status. A year slider with a compound growth rate projects the network into the
future, and you can test fixes, compare scenarios and export/import your work.

The project currently focuses on the **graph -> analysis** stage. A manual
graph builder is the input layer; extracting graphs from satellite imagery is
future work.

## Project layout

```
Trafficous_New/
├── backend/                    FastAPI service
│   ├── app/
│   │   ├── main.py             API routes + serves the built frontend
│   │   ├── schemas.py          request / response models + graph validation
│   │   ├── constants.py        traffic constants, feature lists, cause texts
│   │   └── analysis/
│   │       ├── formulas.py     configurable capacity, BPR, queue/storage
│   │       ├── rules.py        deterministic road/node cause rules
│   │       └── predictor.py    loads the models and runs the full analysis
│   ├── models/                 the five trained .joblib artifacts
│   ├── tests/                  pytest unit + API tests
│   ├── requirements.txt        pinned runtime dependencies
│   └── requirements-dev.txt    test dependencies
├── frontend/                   React + TypeScript + Vite + React Flow
│   └── src/
│       ├── components/         canvas, nodes, edges, toolbar, settings...
│       │   └── sidepanel/      Overview, NodeDetails, RoadDetails
│       ├── store.ts            network + scenario state (Zustand, persist)
│       ├── preset.ts           the example network from the notebook
│       └── types.ts            shared response / request types
├── ml/
│   ├── train_models.py         regenerates the synthetic data and retrains models
│   └── training_metrics.json   metrics from the last training run
└── start.ps1                   runs the whole app with one command
```

## Requirements

- Python 3.14 (or any recent Python with scikit-learn support)
- Node.js 20+

## First-time setup

```powershell
# from the project root
python -m venv .venv
.venv\Scripts\python.exe -m pip install -r backend\requirements.txt
# optional: tests
.venv\Scripts\python.exe -m pip install -r backend\requirements-dev.txt

cd frontend
npm install
cd ..
```

## Running the app

### Option A - one command (recommended for demos)

```powershell
.\start.ps1
```

It builds the frontend if needed, starts the backend and opens
<http://127.0.0.1:8000> in your browser.

### Option B - development mode (hot reload)

Terminal 1:

```powershell
cd backend
..\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --port 8000
```

Terminal 2:

```powershell
cd frontend
npm run dev
```

Open <http://localhost:5173>. Vite proxies `/api` calls to the backend.

### Tests

```powershell
cd backend
..\.venv\Scripts\python.exe -m pytest -q

cd ..\frontend
npm run typecheck
npm run build
```

## Using the app

1. **Load the example** (top-left toolbar) or start empty. Your last network is
   autosaved in the browser; refresh restores it.
2. **Add nodes:** `+ Intersection` (analyzed, drawn as a circle) or
   `+ Terminal` (a free end, drawn as a small square).
3. **Draw a road:** drag from the small dot in the middle of one node to
   another node. With *Two-way* checked, both directions are created.
4. **Configure a road:** click it, then edit lanes, length (m) and today's
   demand (vph) in the right panel. Values are committed when you press Enter
   or leave the field, so you can clear and retype freely.
   With *Length scale* on (default), the map auto-arranges so a road's drawn
   length matches its real length (1 m = 1 px, so 200 m is the baseline).
5. **Read the result:** every road is analysed (roads into a terminal are
   treated as unsignalized with 100% green share). Lines differ by colour,
   dash pattern and status glyph for accessibility. The right panel shows
   capacity, travel time, risk group, deterministic cause, model cross-check
   confidence, and a *How this was calculated* audit trail.
6. **Try a fix:** congested roads/intersections offer suggested actions such as
   *Add 1 lane* or *Extend road*. Clicking one applies it, shows before/after
   metrics, and lets you undo.
7. **Project:** move the year slider or change the growth rate in the bottom
   bar. Demand becomes `demand × (1 + growth)^year` and everything is
   re-evaluated.
8. **Tune settings:** *Settings* in the top bar changes capacity per lane,
   free-flow speed, signal cycle and vehicle space. Every change re-runs the
   analysis immediately.
9. **Save / compare:** *Export JSON* and *Import JSON* move scenarios between
   sessions. In the overview, *Set current as baseline* stores a snapshot;
   after changing the network, deltas appear on edges and details.
10. **Export PNG:** the *Export PNG* button downloads the current map view.

## How the analysis works

For every road (signalized when it enters an intersection):

- `green_share = 1 / number of incoming roads` (unless overridden via API
  `settings.green_shares`; unsignalized terminal roads use `1.0`)
- `capacity = lanes × capacity_per_lane × green_share`
  (default `capacity_per_lane = 1800 vph`)
- `load_ratio = demand / capacity` → green `< 0.7`, yellow `0.7 - 0.9`, red `> 0.9`
- travel time uses the BPR function directly with the configured free-flow
  speed (default 40 km/h): `t0 × (1 + 0.15 × min(ratio, 2)^4)`
- queue (`demand/3600 × cycle_s × (1 - green)`) vs. road storage
  (`lanes × length / vehicle_space_m`, defaults 60 s and 7.5 m) detects
  "Road too short" and flags spillback

**Deterministic rules** in `backend/app/analysis/rules.py` decide the road and
intersection cause labels, so cause and status always agree. The training
script imports the same rules.

**Machine learning roles:**

- Four Random Forest models are still loaded: road travel time (reference
  only), road cause (cross-check with confidence), intersection status and
  intersection cause (cross-checks with confidence).
- **K-Means** (with `StandardScaler`, 3 clusters) groups roads into
  low / medium / high risk from capped load ratio and extra travel time.
- Live travel time and causes use the deterministic formulas/rules so custom
  settings apply immediately and diagnoses stay consistent.

Intersection capacity assumes equal green splitting unless custom green shares
are supplied through the API, and is a simplified MVP assumption, not a
certified traffic-engineering model.

## API

| Method | Path          | Purpose                                    |
| ------ | ------------- | ------------------------------------------ |
| GET    | `/api/health` | server + model status                      |
| GET    | `/api/models` | features, causes, roles, metrics, versions |
| POST   | `/api/analyze`| analyze a network for a year/growth scenario |
| GET    | `/docs`       | interactive API documentation              |

`POST /api/analyze` accepts `nodes`, `roads`, `growth_pct`, `years` and an
optional `settings` object:

```json
{
  "settings": {
    "capacity_per_lane": 1800,
    "speed_kmh": 40,
    "cycle_s": 60,
    "vehicle_space_m": 7.5,
    "green_shares": { "A": { "W->A": 0.25 } }
  }
}
```

Validation rejects unknown nodes, duplicate ids, self-loops, duplicate road
directions, out-of-range values, more than 500 nodes, more than 2000 roads, and
green shares that add up to more than 1 per intersection.

Responses include per-road fields (`status`, `load_ratio`, `cause`,
`travel_time_s`, `free_flow_time_s`, `queue_m`, `spillback`, `signalized`,
`suggestions`, model cross-check fields) and a `summary` with network KPIs,
bottleneck rankings, counts and worst road/intersection.

## Notes

- The training data is **synthetic**, generated from formulas and rules. Model
  scores measure agreement with those assumptions, not real-world accuracy.
- The original `.joblib` files provided at the project root were trained with an
  older scikit-learn and cannot be loaded by current scikit-learn. `ml/train_models.py`
  retrains the same models with the notebook's seed and constants into
  `backend/models/`; the originals are left untouched.
- To retrain: `.venv\Scripts\python.exe ml\train_models.py`

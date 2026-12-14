# Trafficous

AI-assisted road-network analysis and congestion projection for the browser.

Build a road network from nodes (intersections / free ends) and directed roads,
enter lanes, length and today's demand, then watch the trained models color the
network green / yellow / red and explain *why* each road or intersection got its
status. A year slider with a compound growth rate projects the network into the
future.

## Project layout

```
Trafficous_New/
├── backend/                 FastAPI service
│   ├── app/
│   │   ├── main.py          API routes + serves the built frontend
│   │   ├── schemas.py       request / response models
│   │   ├── constants.py     traffic constants, feature lists, cause texts
│   │   └── analysis/
│   │       ├── formulas.py  capacity, load ratio, BPR travel time, queue/storage
│   │       └── predictor.py loads the models and runs the full analysis
│   └── models/              the five trained .joblib artifacts
├── frontend/                React + TypeScript + Vite + React Flow
│   └── src/
│       ├── components/      canvas, nodes, edges, side panel, toolbar...
│       ├── store.ts         network state (Zustand)
│       └── preset.ts        the example network from the notebook
├── ml/
│   ├── train_models.py      regenerates the synthetic data and retrains the models
│   └── data/                generated training tables (after running the script)
└── start.ps1                runs the whole app with one command
```

## Requirements

- Python 3.14 (or any recent Python with scikit-learn support)
- Node.js 20+

## First-time setup

```powershell
# from the project root
python -m venv .venv
.venv\Scripts\python.exe -m pip install -r backend\requirements.txt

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

## Using the app

1. **Load the example** (top-left toolbar) or start empty.
2. **Add nodes:** `+ Intersection` (analyzed, drawn as a circle) or
   `+ Terminal` (a free end, drawn as a small square).
3. **Draw a road:** drag from the small dot in the middle of one node to
   another node. With *Two-way* checked, both directions are created.
4. **Configure a road:** click it, then edit lanes, length (m) and today's
   demand (vph) in the right panel.
   With *Length scale* on (default), the map auto-arranges so a road's drawn
   length matches its real length (1 m = 1 px, so 200 m is the baseline).
   Turn it off to drag nodes freely.
5. **Read the result:** each road shows its load ratio; the right panel shows
   capacity, travel time, risk group, the predicted cause and its explanation.
   Click an intersection to see its aggregated analysis and incoming roads.
6. **Project:** move the year slider or change the growth rate in the bottom
   bar. Demand becomes `demand × (1 + growth)^year` and everything is
   re-evaluated.
7. **Export:** the *Export PNG* button downloads the current map view.

## How the analysis works

For every road entering an intersection:

- `green_share = 1 / number of incoming roads`
- `capacity = lanes × 1800 vph × green_share`
- `load_ratio = demand / capacity` → green `< 0.7`, yellow `0.7 - 0.9`, red `> 0.9`
- travel time uses the BPR function at 40 km/h free flow
- queue (`demand/3600 × 60s × (1 - green)`) vs. road storage
  (`lanes × length / 7.5 m`) detects "Road too short"

The **Random Forest** models predict travel time and cause for roads, and
status and cause for intersections. **K-Means** (unsupervised) groups roads into
low / medium / high risk. Intersection capacity assumes equal green splitting and
is a simplified MVP assumption, not a certified traffic-engineering model.

## API

| Method | Path          | Purpose                                    |
| ------ | ------------- | ------------------------------------------ |
| GET    | `/api/health` | server + model status                      |
| GET    | `/api/models` | feature lists, causes, statuses, risk groups |
| POST   | `/api/analyze`| analyze a network for a year/growth scenario |
| GET    | `/docs`       | interactive API documentation              |

## Notes

- The training data is **synthetic**, generated from formulas and rules. Model
  scores measure agreement with those assumptions, not real-world accuracy.
- The original `.joblib` files provided at the project root were trained with an
  older scikit-learn and cannot be loaded by current scikit-learn. `ml/train_models.py`
  retrains the same models with the notebook's seed and constants into
  `backend/models/`; the originals are left untouched.
- To retrain: `.venv\Scripts\python.exe ml\train_models.py`

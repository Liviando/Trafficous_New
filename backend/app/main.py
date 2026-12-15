"""Trafficous API - serves the trained models and the built frontend."""

from __future__ import annotations

from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from .analysis.predictor import ModelBundle
from .schemas import AnalyzeRequest, AnalyzeResponse

BACKEND_DIR = Path(__file__).resolve().parents[1]
MODELS_DIR = BACKEND_DIR / "models"
FRONTEND_DIST = BACKEND_DIR.parent / "frontend" / "dist"

bundle: ModelBundle | None = None
load_error: str | None = None


@asynccontextmanager
async def lifespan(_app: FastAPI):
    global bundle, load_error
    try:
        bundle = ModelBundle(MODELS_DIR)
        load_error = None
    except Exception as exc:  # keep the API alive so the UI can show the problem
        bundle = None
        load_error = str(exc)
    yield


app = FastAPI(
    title="Trafficous API",
    description="Road-network congestion analysis powered by the trained Trafficous models.",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/api/health")
def health() -> dict:
    return {
        "status": "ok",
        "models_loaded": bundle is not None,
        "models_dir": str(MODELS_DIR),
        "load_error": load_error,
    }


@app.get("/api/models")
def models_info() -> dict:
    if bundle is None:
        raise HTTPException(503, detail=load_error or "Models are not loaded")
    return bundle.metadata()


@app.post("/api/analyze", response_model=AnalyzeResponse)
def analyze(request: AnalyzeRequest) -> dict:
    if bundle is None:
        raise HTTPException(503, detail=load_error or "Models are not loaded")
    return bundle.analyze(
        request.nodes,
        request.roads,
        growth_pct=request.growth_pct,
        years=request.years,
        settings=request.settings,
    )


if FRONTEND_DIST.is_dir():
    app.mount("/", StaticFiles(directory=FRONTEND_DIST, html=True), name="frontend")
else:

    @app.get("/")
    def root() -> dict:
        return {
            "name": "Trafficous API",
            "docs": "/docs",
            "health": "/api/health",
            "note": "Frontend not built yet. Run it with: cd frontend && npm run dev",
        }

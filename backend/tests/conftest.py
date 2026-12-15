import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.main import app  # noqa: E402


@pytest.fixture(scope="session")
def client():
    with TestClient(app) as test_client:
        yield test_client


PRESET_NODES = [
    {"id": "W", "label": "W", "x": 100, "y": 460, "is_intersection": False},
    {"id": "S", "label": "S", "x": 460, "y": 720, "is_intersection": False},
    {"id": "A", "label": "A", "x": 460, "y": 460, "is_intersection": True},
    {"id": "B", "label": "B", "x": 820, "y": 330, "is_intersection": True},
    {"id": "N", "label": "N", "x": 820, "y": 80, "is_intersection": False},
    {"id": "E", "label": "E", "x": 1180, "y": 330, "is_intersection": False},
]

PRESET_ROADS = [
    {"id": "W->A", "from_node": "W", "to_node": "A", "lanes": 2, "length_m": 300, "demand_vph": 900},
    {"id": "S->A", "from_node": "S", "to_node": "A", "lanes": 1, "length_m": 200, "demand_vph": 400},
    {"id": "B->A", "from_node": "B", "to_node": "A", "lanes": 2, "length_m": 250, "demand_vph": 700},
    {"id": "A->B", "from_node": "A", "to_node": "B", "lanes": 2, "length_m": 250, "demand_vph": 800},
    {"id": "N->B", "from_node": "N", "to_node": "B", "lanes": 1, "length_m": 150, "demand_vph": 300},
    {"id": "B->E", "from_node": "B", "to_node": "E", "lanes": 2, "length_m": 200, "demand_vph": 600},
]

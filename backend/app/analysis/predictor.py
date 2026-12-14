"""Loads the trained artifacts and runs the full network analysis.

This is the web-app equivalent of notebook Steps 11 (road/node tables) and 12
(the diagnosis), using the same formulas and the same feature columns.
"""

from __future__ import annotations

from collections import Counter
from pathlib import Path

import joblib
import pandas as pd

from ..constants import CAUSE_TEXT, NODE_FEATURES, RISK_RATIO_CAP, ROAD_FEATURES, SPEED_MS
from .formulas import (
    green_share_for,
    load_ratio,
    queue_vehicles,
    road_capacity,
    status_from_ratio,
    storage_vehicles,
)

MODEL_FILES = {
    "road_time": "road_time_model.joblib",
    "road_cause": "road_cause_model.joblib",
    "node_status": "node_status_model.joblib",
    "node_cause": "node_cause_model.joblib",
    "kmeans": "kmeans_bundle.joblib",
}


def _r(value, digits: int = 2) -> float:
    return round(float(value), digits)


class ModelBundle:
    """Holds the five artifacts and turns a network into analysis results."""

    def __init__(self, models_dir: Path):
        self.models_dir = Path(models_dir)
        missing = [f for f in MODEL_FILES.values() if not (self.models_dir / f).exists()]
        if missing:
            raise FileNotFoundError(
                f"Missing model files in {self.models_dir}: {missing}. "
                "Run: .venv\\Scripts\\python.exe ml\\train_models.py"
            )

        self.road_time_model = joblib.load(self.models_dir / MODEL_FILES["road_time"])
        self.road_cause_model = joblib.load(self.models_dir / MODEL_FILES["road_cause"])
        self.node_status_model = joblib.load(self.models_dir / MODEL_FILES["node_status"])
        self.node_cause_model = joblib.load(self.models_dir / MODEL_FILES["node_cause"])

        bundle = joblib.load(self.models_dir / MODEL_FILES["kmeans"])
        self.scaler = bundle["scaler"]
        self.kmeans = bundle["kmeans"]
        self.risk_names = {int(k): str(v) for k, v in bundle["names"].items()}

    # ---------- metadata for /api/models ----------
    def metadata(self) -> dict:
        return {
            "models": list(MODEL_FILES.values()),
            "road_features": ROAD_FEATURES,
            "node_features": NODE_FEATURES,
            "road_causes": sorted(str(c) for c in self.road_cause_model.classes_),
            "node_causes": sorted(str(c) for c in self.node_cause_model.classes_),
            "node_statuses": sorted(str(c) for c in self.node_status_model.classes_),
            "risk_groups": sorted(self.risk_names.values()),
        }

    # ---------- K-Means risk group ----------
    def _risk_groups(self, load_ratios, extra_times) -> list[str]:
        frame = pd.DataFrame(
            {
                "load_ratio_capped": [min(float(r), RISK_RATIO_CAP) for r in load_ratios],
                "extra_time_s": [float(t) for t in extra_times],
            }
        )
        labels = self.kmeans.predict(self.scaler.transform(frame))
        return [self.risk_names[int(c)] for c in labels]

    # ---------- full analysis ----------
    def analyze(self, nodes, roads, growth_pct: float = 0, years: int = 0) -> dict:
        node_by_id = {n.id: n for n in nodes}
        factor = (1.0 + growth_pct / 100.0) ** max(0, int(years))

        records = [
            {
                "id": road.id,
                "from_node": road.from_node,
                "to_node": road.to_node,
                "lanes": max(1, int(road.lanes)),
                "length_m": max(1.0, float(road.length_m)),
                "demand_vph": max(0.0, float(road.demand_vph) * factor),
            }
            for road in roads
        ]

        if not records:
            return {
                "roads": [],
                "nodes": [],
                "summary": {"road_counts": {}, "node_counts": {}, "worst_road": None, "worst_node": None},
            }

        df = pd.DataFrame(records)
        df["enters_intersection"] = df["to_node"].map(
            lambda nid: bool(node_by_id[nid].is_intersection) if nid in node_by_id else False
        )

        incoming = df[df["enters_intersection"]].copy()
        if not incoming.empty:
            incoming["n_incoming"] = incoming.groupby("to_node")["id"].transform("count")
            incoming["green_share"] = incoming["n_incoming"].map(green_share_for)
            incoming["capacity_vph"] = [
                road_capacity(lanes, green)
                for lanes, green in zip(incoming["lanes"], incoming["green_share"])
            ]
            incoming["load_ratio"] = [
                load_ratio(lanes, demand, green)
                for lanes, demand, green in zip(
                    incoming["lanes"], incoming["demand_vph"], incoming["green_share"]
                )
            ]
            incoming["status"] = incoming["load_ratio"].map(status_from_ratio)

            features = incoming[ROAD_FEATURES]
            incoming["travel_time_s"] = self.road_time_model.predict(features)
            incoming["cause"] = self.road_cause_model.predict(features)
            incoming["extra_time_s"] = incoming["travel_time_s"] - incoming["length_m"] / SPEED_MS
            incoming["risk_group"] = self._risk_groups(incoming["load_ratio"], incoming["extra_time_s"])
            incoming["queue_vehicles"] = [
                queue_vehicles(demand, green)
                for demand, green in zip(incoming["demand_vph"], incoming["green_share"])
            ]
            incoming["storage_vehicles"] = [
                storage_vehicles(lanes, length)
                for lanes, length in zip(incoming["lanes"], incoming["length_m"])
            ]

        incoming_by_id = {row["id"]: row for _, row in incoming.iterrows()}

        road_results = []
        for rec in records:
            item = {
                "id": rec["id"],
                "to_node": rec["to_node"],
                "demand_vph": _r(rec["demand_vph"], 1),
                "analyzed": False,
            }
            row = incoming_by_id.get(rec["id"])
            if row is not None:
                cause = str(row["cause"])
                item.update(
                    {
                        "analyzed": True,
                        "n_incoming": int(row["n_incoming"]),
                        "green_share": _r(row["green_share"], 3),
                        "capacity_vph": _r(row["capacity_vph"], 1),
                        "load_ratio": _r(row["load_ratio"], 3),
                        "status": str(row["status"]),
                        "travel_time_s": _r(row["travel_time_s"], 2),
                        "cause": cause,
                        "cause_text": CAUSE_TEXT.get(cause, ""),
                        "risk_group": str(row["risk_group"]),
                        "queue_vehicles": _r(row["queue_vehicles"], 1),
                        "storage_vehicles": _r(row["storage_vehicles"], 1),
                    }
                )
            road_results.append(item)

        node_results = []
        if not incoming.empty:
            rows = []
            for node_id, group in incoming.groupby("to_node"):
                busiest = group.loc[group["demand_vph"].idxmax()]
                green = green_share_for(len(group))
                total_demand = float(group["demand_vph"].sum())
                total_lanes = int(group["lanes"].sum())
                rows.append(
                    {
                        "id": node_id,
                        "n_incoming": len(group),
                        "total_demand": total_demand,
                        "total_lanes": total_lanes,
                        "busiest_road_id": str(busiest["id"]),
                        "busiest_road_demand": float(busiest["demand_vph"]),
                        "busiest_road_lanes": int(busiest["lanes"]),
                        "busiest_road_load_ratio": load_ratio(
                            busiest["lanes"], busiest["demand_vph"], green
                        ),
                        "node_load_ratio": load_ratio(total_lanes, total_demand, green),
                    }
                )
            node_df = pd.DataFrame(rows)
            node_features = node_df[NODE_FEATURES]
            node_df["status"] = self.node_status_model.predict(node_features)
            node_df["cause"] = self.node_cause_model.predict(node_features)

            for _, row in node_df.iterrows():
                cause = str(row["cause"])
                node_results.append(
                    {
                        "id": str(row["id"]),
                        "n_incoming": int(row["n_incoming"]),
                        "total_demand": _r(row["total_demand"], 1),
                        "total_lanes": int(row["total_lanes"]),
                        "busiest_road_id": str(row["busiest_road_id"]),
                        "busiest_road_demand": _r(row["busiest_road_demand"], 1),
                        "busiest_road_lanes": int(row["busiest_road_lanes"]),
                        "busiest_road_load_ratio": _r(row["busiest_road_load_ratio"], 3),
                        "node_load_ratio": _r(row["node_load_ratio"], 3),
                        "status": str(row["status"]),
                        "cause": cause,
                        "cause_text": CAUSE_TEXT.get(cause, ""),
                    }
                )

        road_counts = Counter(r.get("status") or "not analyzed" for r in road_results)
        node_counts = Counter(n["status"] for n in node_results)
        analyzed_roads = [r for r in road_results if r["analyzed"]]
        return {
            "roads": road_results,
            "nodes": node_results,
            "summary": {
                "road_counts": dict(road_counts),
                "node_counts": dict(node_counts),
                "worst_road": max(analyzed_roads, key=lambda r: r["load_ratio"])["id"]
                if analyzed_roads
                else None,
                "worst_node": max(node_results, key=lambda n: n["node_load_ratio"])["id"]
                if node_results
                else None,
            },
        }

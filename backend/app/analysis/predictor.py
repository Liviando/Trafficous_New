"""Loads the trained artifacts and runs the full network analysis.

This is the web-app equivalent of notebook Steps 11 (road/node tables) and 12
(the diagnosis). Formulas and deterministic cause rules are shared with the
training script; the Random Forest models provide a cross-check confidence and
K-Means groups roads into risk bands.
"""

from __future__ import annotations

import json
import math
from collections import Counter
from datetime import datetime
from importlib import metadata as importlib_metadata
from pathlib import Path

import joblib
import numpy as np
import pandas as pd

from ..constants import (
    CAUSE_TEXT,
    NODE_FEATURES,
    OK_LIMIT,
    RISK_RATIO_CAP,
    ROAD_FEATURES,
)
from ..schemas import SimulationSettings
from . import rules
from .formulas import (
    free_flow_time,
    load_ratio,
    queue_vehicles,
    road_capacity,
    status_from_ratio,
    storage_vehicles,
    travel_time,
)

MODEL_FILES = {
    "road_time": "road_time_model.joblib",
    "road_cause": "road_cause_model.joblib",
    "node_status": "node_status_model.joblib",
    "node_cause": "node_cause_model.joblib",
    "kmeans": "kmeans_bundle.joblib",
}

MODEL_ROLES = {
    "road_time_model.joblib": (
        "Reference regressor trained on the synthetic BPR table. Live travel time "
        "uses the BPR formula directly so speed settings take effect immediately."
    ),
    "road_cause_model.joblib": (
        "Cross-check classifier. Live road cause comes from deterministic rules; "
        "the model prediction and its confidence are shown as a second opinion."
    ),
    "node_status_model.joblib": (
        "Cross-check classifier for intersection status, shown alongside the "
        "deterministic status."
    ),
    "node_cause_model.joblib": (
        "Cross-check classifier for intersection cause, shown alongside the "
        "deterministic cause."
    ),
    "kmeans_bundle.joblib": (
        "Unsupervised risk grouping into low / medium / high risk from load ratio "
        "and extra travel time."
    ),
}


def _r(value, digits: int = 2) -> float:
    return round(float(value), digits)


def _empty_summary() -> dict:
    return {
        "road_counts": {},
        "node_counts": {},
        "worst_road": None,
        "worst_node": None,
        "avg_travel_time_s": None,
        "avg_load_ratio": None,
        "total_length_m": 0.0,
        "congested_length_m": 0.0,
        "top_roads": [],
        "top_nodes": [],
    }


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
        training_metrics: dict | None = None
        metrics_path = self.models_dir.parents[1] / "ml" / "training_metrics.json"
        if metrics_path.is_file():
            try:
                training_metrics = json.loads(metrics_path.read_text(encoding="utf-8"))
            except Exception:
                training_metrics = None

        library_versions: dict[str, str | None] = {}
        for package in ("fastapi", "scikit-learn", "pandas", "numpy", "joblib"):
            try:
                library_versions[package] = importlib_metadata.version(package)
            except importlib_metadata.PackageNotFoundError:
                library_versions[package] = None

        trained_at: dict[str, str] = {}
        for filename in MODEL_FILES.values():
            path = self.models_dir / filename
            trained_at[filename] = datetime.fromtimestamp(path.stat().st_mtime).isoformat(
                timespec="seconds"
            )

        return {
            "models": list(MODEL_FILES.values()),
            "model_roles": MODEL_ROLES,
            "road_features": ROAD_FEATURES,
            "node_features": NODE_FEATURES,
            "road_causes": sorted(str(c) for c in self.road_cause_model.classes_),
            "node_causes": sorted(str(c) for c in self.node_cause_model.classes_),
            "node_statuses": sorted(str(c) for c in self.node_status_model.classes_),
            "risk_groups": sorted(self.risk_names.values()),
            "training_metrics": training_metrics,
            "library_versions": library_versions,
            "trained_at": trained_at,
        }

    # ---------- model helpers ----------
    @staticmethod
    def _predict_with_confidence(model, features: pd.DataFrame) -> tuple[list[str], list[float]]:
        if len(features) == 0:
            return [], []
        probabilities = np.asarray(model.predict_proba(features))
        classes = np.asarray(model.classes_)
        best = probabilities.argmax(axis=1)
        labels = [str(classes[i]) for i in best]
        confidences = [float(probabilities[row, col]) for row, col in enumerate(best)]
        return labels, confidences

    def _risk_groups(self, load_ratios, extra_times) -> list[str]:
        frame = pd.DataFrame(
            {
                "load_ratio_capped": [min(float(r), RISK_RATIO_CAP) for r in load_ratios],
                "extra_time_s": [float(t) for t in extra_times],
            }
        )
        labels = self.kmeans.predict(self.scaler.transform(frame))
        return [self.risk_names[int(c)] for c in labels]

    @staticmethod
    def _green_shares_for_group(
        group: pd.DataFrame, custom: dict[str, float] | None
    ) -> list[float]:
        ids = [str(road_id) for road_id in group["id"]]
        if not custom:
            share = 1.0 / max(1, len(ids))
            return [share] * len(ids)

        specified = {rid: float(custom[rid]) for rid in ids if rid in custom}
        used = sum(specified.values())
        unspecified = [rid for rid in ids if rid not in custom]
        remaining = max(0.0, 1.0 - used)
        fill = remaining / len(unspecified) if unspecified else 0.0
        return [
            min(1.0, max(0.0, specified.get(rid, fill)))
            for rid in ids
        ]

    @staticmethod
    def _road_suggestions(row: pd.Series, settings: SimulationSettings) -> list[dict]:
        suggestions: list[dict] = []
        ratio = float(row["load_ratio"])
        if ratio < OK_LIMIT:
            return suggestions
        lanes = int(row["lanes"])
        demand = float(row["demand_vph"])
        green = float(row["green_share"])
        capacity_per_lane = float(settings.capacity_per_lane)

        if lanes < 8:
            new_ratio = load_ratio(lanes + 1, demand, green, capacity_per_lane)
            suggestions.append(
                {
                    "key": "add_lane",
                    "label": "Add 1 lane",
                    "detail": f"Load ratio {ratio:.2f} → {new_ratio:.2f}",
                    "params": {"lanes": lanes + 1},
                }
            )

        queue = float(row["queue_vehicles"])
        storage = float(row["storage_vehicles"])
        if queue > storage and lanes > 0:
            needed_m = math.ceil(queue * float(settings.vehicle_space_m) / lanes)
            proposed = int(
                max(
                    math.ceil(float(row["length_m"])) + 50,
                    math.ceil(needed_m * 1.1 / 10) * 10,
                )
            )
            if proposed <= 10000 and proposed > float(row["length_m"]):
                suggestions.append(
                    {
                        "key": "lengthen_road",
                        "label": "Extend road",
                        "detail": f"Extend to about {proposed} m so the queue fits",
                        "params": {"length_m": proposed},
                    }
                )
        return suggestions

    # ---------- full analysis ----------
    def analyze(self, nodes, roads, growth_pct: float = 0, years: int = 0, settings=None) -> dict:
        if settings is None:
            settings = SimulationSettings()
        elif isinstance(settings, dict):
            settings = SimulationSettings.model_validate(settings)

        capacity_per_lane = float(settings.capacity_per_lane)
        speed_kmh = float(settings.speed_kmh)
        cycle_s = float(settings.cycle_s)
        vehicle_space_m = float(settings.vehicle_space_m)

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
                "summary": _empty_summary(),
                "settings": settings.model_dump(),
            }

        df = pd.DataFrame(records)
        df["enters_intersection"] = df["to_node"].map(
            lambda nid: bool(node_by_id[nid].is_intersection) if nid in node_by_id else False
        )

        parts: list[pd.DataFrame] = []
        signalized = df[df["enters_intersection"]].copy()
        if not signalized.empty:
            signalized["signalized"] = True
            signalized["n_incoming"] = (
                signalized.groupby("to_node")["id"].transform("count").astype(int)
            )
            signalized["green_share"] = 1.0 / signalized["n_incoming"]
            for node_id, group in signalized.groupby("to_node"):
                custom = settings.green_shares.get(str(node_id))
                if custom:
                    shares = self._green_shares_for_group(group, custom)
                    signalized.loc[group.index, "green_share"] = shares
            parts.append(signalized)

        unsignalized = df[~df["enters_intersection"]].copy()
        if not unsignalized.empty:
            unsignalized["signalized"] = False
            unsignalized["n_incoming"] = 1
            unsignalized["green_share"] = 1.0
            parts.append(unsignalized)

        combined = pd.concat(parts).copy()

        # Deterministic traffic metrics
        combined["capacity_vph"] = [
            road_capacity(lanes, green, capacity_per_lane)
            for lanes, green in zip(combined["lanes"], combined["green_share"])
        ]
        combined["load_ratio"] = [
            load_ratio(lanes, demand, green, capacity_per_lane)
            for lanes, demand, green in zip(
                combined["lanes"], combined["demand_vph"], combined["green_share"]
            )
        ]
        combined["status"] = combined["load_ratio"].map(status_from_ratio)
        combined["free_flow_time_s"] = [
            free_flow_time(length, speed_kmh) for length in combined["length_m"]
        ]
        combined["travel_time_s"] = [
            travel_time(length, ratio, speed_kmh)
            for length, ratio in zip(combined["length_m"], combined["load_ratio"])
        ]
        combined["extra_time_s"] = (
            combined["travel_time_s"] - combined["free_flow_time_s"]
        )
        combined["cause"] = [
            rules.road_cause(
                int(lanes),
                float(length),
                float(demand),
                int(n_in),
                float(green),
                capacity_per_lane=capacity_per_lane,
                cycle_s=cycle_s,
                vehicle_space_m=vehicle_space_m,
            )
            for lanes, length, demand, n_in, green in zip(
                combined["lanes"],
                combined["length_m"],
                combined["demand_vph"],
                combined["n_incoming"],
                combined["green_share"],
            )
        ]
        combined["queue_vehicles"] = [
            queue_vehicles(demand, green, cycle_s)
            for demand, green in zip(combined["demand_vph"], combined["green_share"])
        ]
        combined["queue_m"] = combined["queue_vehicles"] * vehicle_space_m
        combined["storage_vehicles"] = [
            storage_vehicles(lanes, length, vehicle_space_m)
            for lanes, length in zip(combined["lanes"], combined["length_m"])
        ]
        combined["spillback"] = combined["queue_vehicles"] > combined["storage_vehicles"]

        # ML cross-check for road cause
        road_features = combined[ROAD_FEATURES]
        model_causes, model_conf = self._predict_with_confidence(
            self.road_cause_model, road_features
        )
        combined["model_cause"] = model_causes
        combined["model_cause_confidence"] = model_conf
        combined["risk_group"] = self._risk_groups(
            combined["load_ratio"], combined["extra_time_s"]
        )

        # ---------- intersection aggregation ----------
        incoming = combined[combined["signalized"]].copy()
        node_results: list[dict] = []
        if not incoming.empty:
            rows = []
            for node_id, group in incoming.groupby("to_node"):
                busiest = group.loc[group["demand_vph"].idxmax()]
                total_demand = float(group["demand_vph"].sum())
                total_lanes = int(group["lanes"].sum())
                node_capacity = sum(
                    road_capacity(lanes, green, capacity_per_lane)
                    for lanes, green in zip(group["lanes"], group["green_share"])
                )
                node_ratio = total_demand / node_capacity if node_capacity > 0 else 0.0
                ratios = [float(r) for r in group["load_ratio"]]
                rows.append(
                    {
                        "id": str(node_id),
                        "n_incoming": int(len(group)),
                        "total_demand": total_demand,
                        "total_lanes": total_lanes,
                        "busiest_road_id": str(busiest["id"]),
                        "busiest_road_demand": float(busiest["demand_vph"]),
                        "busiest_road_lanes": int(busiest["lanes"]),
                        "busiest_road_green_share": float(busiest["green_share"]),
                        "busiest_road_load_ratio": float(busiest["load_ratio"]),
                        "node_load_ratio": node_ratio,
                        "status": status_from_ratio(max(ratios)) if ratios else "green",
                        "cause": rules.node_cause(ratios, int(len(group))),
                    }
                )
            node_df = pd.DataFrame(rows)
            node_features = node_df[NODE_FEATURES]
            node_df["model_status"], node_df["model_status_confidence"] = (
                self._predict_with_confidence(self.node_status_model, node_features)
            )
            node_df["model_cause"], node_df["model_cause_confidence"] = (
                self._predict_with_confidence(self.node_cause_model, node_features)
            )

            for _, row in node_df.iterrows():
                cause = str(row["cause"])
                status = str(row["status"])
                suggestions: list[dict] = []
                busiest_lanes = int(row["busiest_road_lanes"])
                if status != "green" and busiest_lanes < 8:
                    old_ratio = float(row["busiest_road_load_ratio"])
                    new_ratio = load_ratio(
                        busiest_lanes + 1,
                        float(row["busiest_road_demand"]),
                        float(row["busiest_road_green_share"]),
                        capacity_per_lane,
                    )
                    suggestions.append(
                        {
                            "key": "add_lane_busiest",
                            "label": f"Add 1 lane on {row['busiest_road_id']}",
                            "detail": f"Busiest road load ratio {old_ratio:.2f} → {new_ratio:.2f}",
                            "road_id": str(row["busiest_road_id"]),
                            "params": {"lanes": busiest_lanes + 1},
                        }
                    )
                node_results.append(
                    {
                        "id": str(row["id"]),
                        "n_incoming": int(row["n_incoming"]),
                        "total_demand": _r(row["total_demand"], 1),
                        "total_lanes": int(row["total_lanes"]),
                        "busiest_road_id": str(row["busiest_road_id"]),
                        "busiest_road_demand": _r(row["busiest_road_demand"], 1),
                        "busiest_road_lanes": busiest_lanes,
                        "busiest_road_load_ratio": _r(row["busiest_road_load_ratio"], 3),
                        "node_load_ratio": _r(row["node_load_ratio"], 3),
                        "status": status,
                        "cause": cause,
                        "cause_text": CAUSE_TEXT.get(cause, ""),
                        "model_status": str(row["model_status"]),
                        "model_status_confidence": _r(row["model_status_confidence"], 3),
                        "model_cause": str(row["model_cause"]),
                        "model_cause_confidence": _r(row["model_cause_confidence"], 3),
                        "suggestions": suggestions,
                    }
                )

        # ---------- per-road results ----------
        by_id = {str(row["id"]): row for _, row in combined.iterrows()}
        road_results: list[dict] = []
        for rec in records:
            item = {
                "id": rec["id"],
                "from_node": rec["from_node"],
                "to_node": rec["to_node"],
                "lanes": rec["lanes"],
                "length_m": rec["length_m"],
                "demand_vph": _r(rec["demand_vph"], 1),
                "analyzed": False,
            }
            row = by_id.get(rec["id"])
            if row is not None:
                cause = str(row["cause"])
                item.update(
                    {
                        "analyzed": True,
                        "signalized": bool(row["signalized"]),
                        "n_incoming": int(row["n_incoming"]),
                        "green_share": _r(row["green_share"], 4),
                        "capacity_vph": _r(row["capacity_vph"], 1),
                        "load_ratio": _r(row["load_ratio"], 3),
                        "status": str(row["status"]),
                        "travel_time_s": _r(row["travel_time_s"], 2),
                        "free_flow_time_s": _r(row["free_flow_time_s"], 2),
                        "extra_time_s": _r(row["extra_time_s"], 2),
                        "cause": cause,
                        "cause_text": CAUSE_TEXT.get(cause, ""),
                        "model_cause": str(row["model_cause"]),
                        "model_cause_confidence": _r(row["model_cause_confidence"], 3),
                        "risk_group": str(row["risk_group"]),
                        "queue_vehicles": _r(row["queue_vehicles"], 1),
                        "queue_m": _r(row["queue_m"], 1),
                        "storage_vehicles": _r(row["storage_vehicles"], 1),
                        "spillback": bool(row["spillback"]),
                        "suggestions": self._road_suggestions(row, settings),
                    }
                )
            road_results.append(item)

        # ---------- summary ----------
        road_counts = Counter(r.get("status") or "not analyzed" for r in road_results)
        node_counts = Counter(n["status"] for n in node_results)
        analyzed_roads = [r for r in road_results if r["analyzed"]]
        total_length = sum(float(r.get("length_m") or 0) for r in analyzed_roads)
        congested_length = sum(
            float(r.get("length_m") or 0)
            for r in analyzed_roads
            if r.get("status") == "red"
        )
        avg_travel = (
            sum(float(r["travel_time_s"]) for r in analyzed_roads) / len(analyzed_roads)
            if analyzed_roads
            else None
        )
        avg_ratio = (
            sum(float(r["load_ratio"]) for r in analyzed_roads) / len(analyzed_roads)
            if analyzed_roads
            else None
        )
        top_roads = sorted(
            analyzed_roads, key=lambda r: float(r["load_ratio"]), reverse=True
        )[:5]
        top_nodes = sorted(
            node_results, key=lambda n: float(n["node_load_ratio"]), reverse=True
        )[:5]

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
                "avg_travel_time_s": _r(avg_travel, 2) if avg_travel is not None else None,
                "avg_load_ratio": _r(avg_ratio, 3) if avg_ratio is not None else None,
                "total_length_m": _r(total_length, 1),
                "congested_length_m": _r(congested_length, 1),
                "top_roads": [
                    {
                        "id": r["id"],
                        "to_node": r["to_node"],
                        "load_ratio": r["load_ratio"],
                        "status": r["status"],
                    }
                    for r in top_roads
                ],
                "top_nodes": [
                    {
                        "id": n["id"],
                        "node_load_ratio": n["node_load_ratio"],
                        "status": n["status"],
                        "n_incoming": n["n_incoming"],
                    }
                    for n in top_nodes
                ],
            },
            "settings": settings.model_dump(),
        }

"""Retrain the Trafficous models from the notebook's exact logic.

The five .joblib files shipped with the project were pickled with an older
scikit-learn and cannot be unpickled by the scikit-learn version used here
(1.10 on Python 3.14). This script regenerates the same synthetic tables with
the same seed and constants as Trafficous_Predictor.ipynb and retrains all
five artifacts into backend/models/:

    road_time_model.joblib     RandomForestRegressor  (travel time)
    road_cause_model.joblib    RandomForestClassifier (road cause)
    node_status_model.joblib   RandomForestClassifier (intersection status)
    node_cause_model.joblib    RandomForestClassifier (intersection cause)
    kmeans_bundle.joblib       scaler + KMeans + group names (risk groups)

Run from anywhere:
    .venv\\Scripts\\python.exe ml\\train_models.py
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
from sklearn.cluster import KMeans
from sklearn.ensemble import RandomForestClassifier, RandomForestRegressor
from sklearn.metrics import accuracy_score, mean_absolute_error, r2_score
from sklearn.model_selection import train_test_split
from sklearn.preprocessing import StandardScaler

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))

from app.analysis.formulas import (  # noqa: E402
    load_ratio,
    queue_vehicles,
    status_from_ratio,
    storage_vehicles,
    travel_time,
)
from app.constants import (  # noqa: E402
    CAPACITY_PER_LANE,
    NODE_FEATURES,
    OK_LIMIT,
    RISK_RATIO_CAP,
    ROAD_FEATURES,
    SPEED_MS,
)

# ---------- notebook settings ----------
RANDOM_SEED = 42
N_ROADS = 5000
SHORT_ROAD_SHARE = 0.20
UNIFORM_DEMAND_SHARE = 0.20
MAX_DEMAND = 6000
NOISE_SHARE = 0.03

N_NODES = 3000
BUSY_MAX = 1.3
SPREAD_MAX = 1.5

TEST_SHARE = 0.2
N_TREES = 200
N_GROUPS = 3

MODELS_DIR = ROOT / "backend" / "models"
DATA_DIR = Path(__file__).resolve().parent / "data"


# ---------- the notebook's label rules ----------
def road_cause(lanes: int, length_m: int, demand: int, n_incoming: int) -> str:
    green = 1 / n_incoming
    ratio = load_ratio(lanes, demand, green)
    if ratio < OK_LIMIT:
        return "No issue"
    if queue_vehicles(demand, green) > storage_vehicles(lanes, length_m):
        return "Road too short"
    ratio_fewer_roads = load_ratio(lanes, demand, 1 / max(1, n_incoming - 1))
    ratio_one_more_lane = load_ratio(lanes + 1, demand, green)
    fewer_roads_fixes = ratio_fewer_roads < OK_LIMIT
    more_lane_fixes = ratio_one_more_lane < OK_LIMIT
    if fewer_roads_fixes and more_lane_fixes:
        if ratio_fewer_roads < ratio_one_more_lane - 1e-9:
            return "Shared green time"
        return "Too narrow road"
    if fewer_roads_fixes:
        return "Shared green time"
    if more_lane_fixes:
        return "Too narrow road"
    return "Volume overload"


def node_cause(road_ratios: list[float], n_incoming: int) -> str:
    n_over = sum(r >= OK_LIMIT for r in road_ratios)
    if n_over == 0:
        return "No issue"
    if n_over == 1:
        return "One problem road"
    if n_incoming >= 5:
        return "Too many roads sharing the signal"
    return "Whole node overloaded"


def risk_features(df: pd.DataFrame) -> pd.DataFrame:
    return pd.DataFrame(
        {
            "load_ratio_capped": df["load_ratio"].clip(upper=RISK_RATIO_CAP),
            "extra_time_s": df["extra_time_s"],
        }
    )


# ---------- Step 3: road training table ----------
def make_roads() -> pd.DataFrame:
    rng = np.random.default_rng(RANDOM_SEED)
    rows = []
    for _ in range(N_ROADS):
        lanes = int(rng.integers(1, 5))
        n_incoming = int(rng.integers(2, 7))
        green_share = 1 / n_incoming
        if rng.random() < SHORT_ROAD_SHARE:
            length_m = int(rng.uniform(20, 80))
        else:
            length_m = int(rng.uniform(30, 500))
        if rng.random() < UNIFORM_DEMAND_SHARE:
            demand = rng.uniform(100, MAX_DEMAND)
        else:
            demand = rng.uniform(0.1, 1.6) * lanes * CAPACITY_PER_LANE * green_share
        demand_vph = int(min(max(demand, 50), MAX_DEMAND))

        ratio = load_ratio(lanes, demand_vph, green_share)
        time_s = travel_time(length_m, ratio) * (1 + rng.normal(0, NOISE_SHARE))
        cause = road_cause(lanes, length_m, demand_vph, n_incoming)

        rows.append(
            {
                "lanes": lanes,
                "length_m": length_m,
                "demand_vph": demand_vph,
                "n_incoming": n_incoming,
                "green_share": round(green_share, 4),
                "load_ratio": round(ratio, 4),
                "travel_time_s": round(time_s, 2),
                "cause": cause,
            }
        )
    return pd.DataFrame(rows)


# ---------- Step 4: intersection training table ----------
def make_nodes() -> pd.DataFrame:
    rng = np.random.default_rng(RANDOM_SEED + 1)
    rows = []
    for _ in range(N_NODES):
        n_incoming = int(rng.integers(2, 7))
        green_share = 1 / n_incoming
        busy = rng.uniform(0.15, BUSY_MAX)

        lanes_list, demand_list = [], []
        for _road in range(n_incoming):
            lanes = int(rng.integers(1, 5))
            spread = rng.uniform(0.2, SPREAD_MAX)
            demand = busy * spread * lanes * CAPACITY_PER_LANE * green_share
            demand = int(min(max(demand, 50), MAX_DEMAND))
            lanes_list.append(lanes)
            demand_list.append(demand)

        ratios = [load_ratio(l, d, green_share) for l, d in zip(lanes_list, demand_list)]
        worst = max(ratios)
        k = int(np.argmax(demand_list))
        node_ratio = sum(demand_list) / (sum(lanes_list) * CAPACITY_PER_LANE * green_share)

        rows.append(
            {
                "n_incoming": n_incoming,
                "total_demand": sum(demand_list),
                "total_lanes": sum(lanes_list),
                "busiest_road_demand": demand_list[k],
                "busiest_road_lanes": lanes_list[k],
                "busiest_road_load_ratio": round(ratios[k], 4),
                "node_load_ratio": round(node_ratio, 4),
                "node_status": status_from_ratio(worst),
                "node_cause": node_cause(ratios, n_incoming),
            }
        )
    return pd.DataFrame(rows)


def main() -> None:
    MODELS_DIR.mkdir(parents=True, exist_ok=True)
    DATA_DIR.mkdir(parents=True, exist_ok=True)

    # ---------- data ----------
    roads = make_roads()
    nodes = make_nodes()
    roads.to_csv(DATA_DIR / "roads_train.csv", index=False)
    nodes.to_csv(DATA_DIR / "nodes_train.csv", index=False)
    print(f"Roads: {len(roads)} rows | Intersections: {len(nodes)} rows")

    metrics: dict = {}

    # ---------- Step 6: road models ----------
    X = roads[ROAD_FEATURES]
    y_time = roads["travel_time_s"]
    y_cause = roads["cause"]
    road_X_train, road_X_test, road_yt_train, road_yt_test, road_yc_train, road_yc_test = train_test_split(
        X, y_time, y_cause, test_size=TEST_SHARE, random_state=RANDOM_SEED, stratify=y_cause
    )
    road_time_model = RandomForestRegressor(n_estimators=N_TREES, random_state=RANDOM_SEED, n_jobs=-1)
    road_time_model.fit(road_X_train, road_yt_train)
    road_cause_model = RandomForestClassifier(n_estimators=N_TREES, random_state=RANDOM_SEED, n_jobs=-1)
    road_cause_model.fit(road_X_train, road_yc_train)
    joblib.dump(road_time_model, MODELS_DIR / "road_time_model.joblib")
    joblib.dump(road_cause_model, MODELS_DIR / "road_cause_model.joblib")

    pred_time = road_time_model.predict(road_X_test)
    metrics["road_time"] = {
        "mae_s": round(float(mean_absolute_error(road_yt_test, pred_time)), 3),
        "r2": round(float(r2_score(road_yt_test, pred_time)), 4),
    }
    metrics["road_cause_accuracy"] = round(
        float(accuracy_score(road_yc_test, road_cause_model.predict(road_X_test))), 4
    )
    print("Road models trained:", metrics["road_time"], "cause acc:", metrics["road_cause_accuracy"])

    # ---------- Step 7: intersection models ----------
    X = nodes[NODE_FEATURES]
    y_status = nodes["node_status"]
    y_cause = nodes["node_cause"]
    node_X_train, node_X_test, node_ys_train, node_ys_test, node_yc_train, node_yc_test = train_test_split(
        X, y_status, y_cause, test_size=TEST_SHARE, random_state=RANDOM_SEED, stratify=y_cause
    )
    node_status_model = RandomForestClassifier(n_estimators=N_TREES, random_state=RANDOM_SEED, n_jobs=-1)
    node_status_model.fit(node_X_train, node_ys_train)
    node_cause_model = RandomForestClassifier(n_estimators=N_TREES, random_state=RANDOM_SEED, n_jobs=-1)
    node_cause_model.fit(node_X_train, node_yc_train)
    joblib.dump(node_status_model, MODELS_DIR / "node_status_model.joblib")
    joblib.dump(node_cause_model, MODELS_DIR / "node_cause_model.joblib")

    metrics["node_status_accuracy"] = round(
        float(accuracy_score(node_ys_test, node_status_model.predict(node_X_test))), 4
    )
    metrics["node_cause_accuracy"] = round(
        float(accuracy_score(node_yc_test, node_cause_model.predict(node_X_test))), 4
    )
    print("Node models trained:", metrics["node_status_accuracy"], metrics["node_cause_accuracy"])

    # ---------- Step 9: K-Means risk groups ----------
    roads["extra_time_s"] = roads["travel_time_s"] - roads["length_m"] / SPEED_MS
    features = risk_features(roads)
    learn_rows = roads["load_ratio"] <= RISK_RATIO_CAP
    scaler = StandardScaler().fit(features[learn_rows])
    Z = scaler.transform(features)
    kmeans = KMeans(n_clusters=N_GROUPS, n_init=10, random_state=RANDOM_SEED)
    kmeans.fit(Z[learn_rows.values])

    centers = scaler.inverse_transform(kmeans.cluster_centers_)
    order = np.argsort(centers[:, 0])
    names_in_order = ["low risk", "medium risk", "high risk"]
    group_names = {int(cluster_id): names_in_order[rank] for rank, cluster_id in enumerate(order)}

    joblib.dump(
        {"scaler": scaler, "kmeans": kmeans, "names": group_names},
        MODELS_DIR / "kmeans_bundle.joblib",
    )
    metrics["kmeans"] = {
        "n_groups": N_GROUPS,
        "group_names": {str(k): v for k, v in group_names.items()},
        "inertia": round(float(kmeans.inertia_), 4),
    }
    print("K-Means trained:", group_names)

    (MODELS_DIR.parent.parent / "ml" / "training_metrics.json").write_text(
        json.dumps(metrics, indent=2), encoding="utf-8"
    )
    print(f"\nSaved 5 artifacts to {MODELS_DIR}")


if __name__ == "__main__":
    main()

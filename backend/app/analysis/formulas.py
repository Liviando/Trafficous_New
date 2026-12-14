"""Deterministic traffic formulas (no machine learning involved).

These mirror the notebook exactly:
    capacity    = lanes * CAPACITY_PER_LANE * green_share
    load ratio  = demand / capacity
    travel time = free-flow time * (1 + 0.15 * min(ratio, 2) ** 4)   (BPR)
    queue       = demand / 3600 * cycle * (1 - green_share)
    storage     = lanes * length / VEHICLE_SPACE_M
"""

from ..constants import (
    BPR_ALPHA,
    BPR_BETA,
    CAPACITY_PER_LANE,
    CYCLE_S,
    OK_LIMIT,
    RATIO_CAP_FOR_TIME,
    RED_LIMIT,
    SPEED_MS,
    VEHICLE_SPACE_M,
)


def green_share_for(n_incoming: int) -> float:
    """Every incoming road gets an equal share of the green time."""
    return 1.0 / max(1, int(n_incoming))


def road_capacity(lanes: int, green_share: float) -> float:
    return max(0.0, lanes) * CAPACITY_PER_LANE * max(0.0, green_share)


def load_ratio(lanes: int, demand: float, green_share: float) -> float:
    capacity = road_capacity(lanes, green_share)
    if capacity <= 0:
        return 0.0
    return float(demand) / capacity


def status_from_ratio(ratio: float) -> str:
    if ratio < OK_LIMIT:
        return "green"
    if ratio <= RED_LIMIT:
        return "yellow"
    return "red"


def travel_time(length_m: float, ratio: float) -> float:
    t0 = length_m / SPEED_MS
    r = min(ratio, RATIO_CAP_FOR_TIME)
    return t0 * (1 + BPR_ALPHA * r**BPR_BETA)


def queue_vehicles(demand: float, green_share: float) -> float:
    return demand / 3600 * CYCLE_S * (1 - green_share)


def storage_vehicles(lanes: int, length_m: float) -> float:
    return max(0, lanes) * length_m / VEHICLE_SPACE_M

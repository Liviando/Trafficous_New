"""Deterministic traffic formulas (no machine learning involved).

These mirror the notebook exactly, but accept optional parameter overrides so
the web app can run what-if scenarios with a different capacity per lane,
free-flow speed, signal cycle or vehicle footprint:

    capacity    = lanes * capacity_per_lane * green_share
    load ratio  = demand / capacity
    travel time = free-flow time * (1 + 0.15 * min(ratio, 2) ** 4)   (BPR)
    queue       = demand / 3600 * cycle * (1 - green_share)
    storage     = lanes * length / vehicle_space_m
"""

from ..constants import (
    BPR_ALPHA,
    BPR_BETA,
    CAPACITY_PER_LANE,
    CYCLE_S,
    OK_LIMIT,
    RATIO_CAP_FOR_TIME,
    RED_LIMIT,
    SPEED_KMH,
    SPEED_MS,
    VEHICLE_SPACE_M,
)


def green_share_for(n_incoming: int) -> float:
    """Every incoming road gets an equal share of the green time."""
    return 1.0 / max(1, int(n_incoming))


def road_capacity(
    lanes: int,
    green_share: float,
    capacity_per_lane: float = CAPACITY_PER_LANE,
) -> float:
    return max(0.0, lanes) * max(0.0, capacity_per_lane) * max(0.0, green_share)


def load_ratio(
    lanes: int,
    demand: float,
    green_share: float,
    capacity_per_lane: float = CAPACITY_PER_LANE,
) -> float:
    capacity = road_capacity(lanes, green_share, capacity_per_lane)
    if capacity <= 0:
        return 0.0
    return float(demand) / capacity


def status_from_ratio(ratio: float) -> str:
    if ratio < OK_LIMIT:
        return "green"
    if ratio <= RED_LIMIT:
        return "yellow"
    return "red"


def free_flow_time(length_m: float, speed_kmh: float = SPEED_KMH) -> float:
    speed_ms = max(0.1, float(speed_kmh) / 3.6)
    return max(0.0, float(length_m)) / speed_ms


def travel_time(
    length_m: float,
    ratio: float,
    speed_kmh: float = SPEED_KMH,
    alpha: float = BPR_ALPHA,
    beta: float = BPR_BETA,
) -> float:
    t0 = free_flow_time(length_m, speed_kmh)
    r = min(max(0.0, float(ratio)), RATIO_CAP_FOR_TIME)
    return t0 * (1 + alpha * r**beta)


def queue_vehicles(
    demand: float,
    green_share: float,
    cycle_s: float = CYCLE_S,
) -> float:
    return max(0.0, float(demand)) / 3600 * max(0.0, cycle_s) * (1 - min(1.0, max(0.0, green_share)))


def storage_vehicles(
    lanes: int,
    length_m: float,
    vehicle_space_m: float = VEHICLE_SPACE_M,
) -> float:
    if vehicle_space_m <= 0:
        return 0.0
    return max(0, lanes) * max(0.0, float(length_m)) / vehicle_space_m


def free_flow_speed_ms(speed_kmh: float = SPEED_KMH) -> float:
    """Kept for callers that need the default speed in m/s."""
    return SPEED_MS if speed_kmh == SPEED_KMH else speed_kmh / 3.6

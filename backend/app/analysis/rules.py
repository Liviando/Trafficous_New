"""Deterministic diagnosis rules shared by training and live analysis.

These rules are the single source of truth for the ``cause`` labels. Models
still expose a cross-check prediction, but the user-facing diagnosis comes
from here so a yellow/red road can never be labelled "No issue".
"""

from __future__ import annotations

from ..constants import CAPACITY_PER_LANE, CYCLE_S, OK_LIMIT, VEHICLE_SPACE_M
from .formulas import load_ratio, queue_vehicles, storage_vehicles


def road_cause(
    lanes: int,
    length_m: float,
    demand: float,
    n_incoming: int,
    green_share: float | None = None,
    *,
    capacity_per_lane: float = CAPACITY_PER_LANE,
    cycle_s: float = CYCLE_S,
    vehicle_space_m: float = VEHICLE_SPACE_M,
) -> str:
    green = (1.0 / max(1, n_incoming)) if green_share is None else green_share
    ratio = load_ratio(lanes, demand, green, capacity_per_lane)
    if ratio < OK_LIMIT:
        return "No issue"
    if queue_vehicles(demand, green, cycle_s) > storage_vehicles(lanes, length_m, vehicle_space_m):
        return "Road too short"

    ratio_fewer_roads = load_ratio(
        lanes, demand, 1.0 / max(1, n_incoming - 1), capacity_per_lane
    )
    ratio_one_more_lane = load_ratio(lanes + 1, demand, green, capacity_per_lane)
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

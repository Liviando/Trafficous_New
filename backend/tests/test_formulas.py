import pytest

from app.analysis import rules
from app.analysis.formulas import (
    free_flow_time,
    green_share_for,
    load_ratio,
    queue_vehicles,
    road_capacity,
    status_from_ratio,
    storage_vehicles,
    travel_time,
)


def test_capacity_and_ratio():
    assert green_share_for(4) == pytest.approx(0.25)
    assert green_share_for(0) == pytest.approx(1.0)
    assert road_capacity(2, 0.5) == pytest.approx(1800)
    assert load_ratio(2, 1800, 0.5) == pytest.approx(1.0)
    assert road_capacity(2, 0.5, capacity_per_lane=2000) == pytest.approx(2000)
    assert load_ratio(2, 1800, 0.5, capacity_per_lane=2000) == pytest.approx(0.9)


def test_status_thresholds():
    assert status_from_ratio(0.699) == "green"
    assert status_from_ratio(0.7) == "yellow"
    assert status_from_ratio(0.9) == "yellow"
    assert status_from_ratio(0.9001) == "red"


def test_travel_time_bpr_and_cap():
    # 200 m at 40 km/h (11.111 m/s) = 18 s free flow
    assert free_flow_time(200, 40) == pytest.approx(18.0)
    assert travel_time(200, 0) == pytest.approx(18.0)
    assert travel_time(200, 1) == pytest.approx(18.0 * 1.15)
    assert travel_time(200, 2) == pytest.approx(18.0 * (1 + 0.15 * 16))
    # ratio is capped at 2
    assert travel_time(200, 5) == pytest.approx(travel_time(200, 2))
    # speed setting changes the result
    assert free_flow_time(200, 72) == pytest.approx(10.0)


def test_queue_and_storage():
    assert queue_vehicles(3600, 0.5, 60) == pytest.approx(30.0)
    assert queue_vehicles(1000, 1.0, 60) == pytest.approx(0.0)
    assert storage_vehicles(2, 150, 7.5) == pytest.approx(40.0)
    assert queue_vehicles(3600, 0.5, 90) == pytest.approx(45.0)


def test_road_cause_rules():
    # Healthy road
    assert rules.road_cause(1, 500, 270, 1) == "No issue"
    # Queue longer than storage
    assert rules.road_cause(1, 20, 700, 2) == "Road too short"
    # Adding one lane fixes the issue, fewer roads do not
    assert rules.road_cause(1, 500, 1000, 2) == "Too narrow road"
    # Removing one incoming road fixes the issue, one extra lane does not
    assert rules.road_cause(4, 500, 1600, 4) == "Shared green time"
    # Nothing simple fixes a heavily overloaded single approach
    assert rules.road_cause(1, 1000, 4000, 1) == "Volume overload"


def test_node_cause_rules():
    assert rules.node_cause([0.2, 0.5], 2) == "No issue"
    assert rules.node_cause([0.2, 0.8], 2) == "One problem road"
    assert rules.node_cause([0.8, 0.9], 2) == "Whole node overloaded"
    assert (
        rules.node_cause([0.8, 0.8, 0.2, 0.2, 0.2], 5)
        == "Too many roads sharing the signal"
    )

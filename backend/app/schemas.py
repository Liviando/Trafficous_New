"""Request and response models for the Trafficous API."""

from __future__ import annotations

from typing import Any

from pydantic import BaseModel, Field, field_validator, model_validator

from .constants import (
    CAPACITY_PER_LANE,
    CYCLE_S,
    SPEED_KMH,
    VEHICLE_SPACE_M,
)

MAX_NODES = 500
MAX_ROADS = 2000


# ---------- input ----------
class NodeIn(BaseModel):
    id: str = Field(min_length=1, max_length=64)
    label: str = Field(default="", max_length=120)
    x: float = 0
    y: float = 0
    is_intersection: bool = True


class RoadIn(BaseModel):
    id: str = Field(min_length=1, max_length=128)
    from_node: str = Field(min_length=1, max_length=64)
    to_node: str = Field(min_length=1, max_length=64)
    lanes: int = Field(default=1, ge=1, le=8)
    length_m: float = Field(default=100, ge=1, le=10000)
    demand_vph: float = Field(default=0, ge=0, le=100000)


class SimulationSettings(BaseModel):
    """Optional what-if parameters. Defaults reproduce the notebook values."""

    capacity_per_lane: float = Field(default=CAPACITY_PER_LANE, ge=100, le=5000)
    speed_kmh: float = Field(default=SPEED_KMH, ge=5, le=150)
    cycle_s: float = Field(default=CYCLE_S, ge=10, le=600)
    vehicle_space_m: float = Field(default=VEHICLE_SPACE_M, ge=2, le=30)
    # node_id -> {road_id: green share in [0, 1]}. Missing roads split the rest equally.
    green_shares: dict[str, dict[str, float]] = Field(default_factory=dict)

    @field_validator("green_shares")
    @classmethod
    def validate_green_shares(cls, value: dict[str, dict[str, float]]):
        for node_id, shares in value.items():
            if len(shares) > MAX_ROADS:
                raise ValueError(f"Too many green shares for node {node_id}")
            total = 0.0
            for road_id, share in shares.items():
                if share < 0 or share > 1:
                    raise ValueError(
                        f"Green share for {road_id} entering {node_id} must be between 0 and 1"
                    )
                total += share
            if total > 1.0001:
                raise ValueError(
                    f"Green shares entering {node_id} add up to {total:.2f}, more than 1.0"
                )
        return value


class AnalyzeRequest(BaseModel):
    nodes: list[NodeIn] = Field(default_factory=list, max_length=MAX_NODES)
    roads: list[RoadIn] = Field(default_factory=list, max_length=MAX_ROADS)
    growth_pct: float = Field(default=0, ge=-100, le=100)
    years: int = Field(default=0, ge=0, le=50)
    settings: SimulationSettings = Field(default_factory=SimulationSettings)

    @model_validator(mode="after")
    def validate_graph(self) -> "AnalyzeRequest":
        node_ids: set[str] = set()
        for node in self.nodes:
            if not node.id.strip():
                raise ValueError("Node id must not be blank")
            if node.id in node_ids:
                raise ValueError(f"Duplicate node id: {node.id}")
            node_ids.add(node.id)

        road_ids: set[str] = set()
        pairs: set[tuple[str, str]] = set()
        for road in self.roads:
            if road.id in road_ids:
                raise ValueError(f"Duplicate road id: {road.id}")
            road_ids.add(road.id)
            if road.from_node not in node_ids:
                raise ValueError(
                    f"Road {road.id} starts at unknown node {road.from_node}"
                )
            if road.to_node not in node_ids:
                raise ValueError(f"Road {road.id} ends at unknown node {road.to_node}")
            if road.from_node == road.to_node:
                raise ValueError(f"Road {road.id} cannot start and end at the same node")
            pair = (road.from_node, road.to_node)
            if pair in pairs:
                raise ValueError(
                    f"Duplicate road direction: {road.from_node} -> {road.to_node}"
                )
            pairs.add(pair)

        for node_id in self.settings.green_shares:
            if node_id not in node_ids:
                raise ValueError(f"green_shares refers to unknown node {node_id}")
        for node_id, shares in self.settings.green_shares.items():
            for road_id in shares:
                road = next((r for r in self.roads if r.id == road_id), None)
                if road is None:
                    raise ValueError(
                        f"green_shares for {node_id} refers to unknown road {road_id}"
                    )
                if road.to_node != node_id:
                    raise ValueError(
                        f"Road {road_id} does not enter node {node_id}"
                    )
        return self


# ---------- output ----------
class Suggestion(BaseModel):
    key: str
    label: str
    detail: str = ""
    road_id: str | None = None
    params: dict[str, Any] = Field(default_factory=dict)


class RoadResult(BaseModel):
    id: str
    from_node: str | None = None
    to_node: str
    lanes: int | None = None
    length_m: float | None = None
    demand_vph: float
    analyzed: bool
    signalized: bool = True
    n_incoming: int | None = None
    green_share: float | None = None
    capacity_vph: float | None = None
    load_ratio: float | None = None
    status: str | None = None
    travel_time_s: float | None = None
    free_flow_time_s: float | None = None
    extra_time_s: float | None = None
    cause: str | None = None
    cause_text: str | None = None
    model_cause: str | None = None
    model_cause_confidence: float | None = None
    risk_group: str | None = None
    queue_vehicles: float | None = None
    queue_m: float | None = None
    storage_vehicles: float | None = None
    spillback: bool | None = None
    suggestions: list[Suggestion] = Field(default_factory=list)


class NodeResult(BaseModel):
    id: str
    n_incoming: int
    total_demand: float
    total_lanes: int
    busiest_road_id: str
    busiest_road_demand: float
    busiest_road_lanes: int
    busiest_road_load_ratio: float
    node_load_ratio: float
    status: str
    cause: str
    cause_text: str
    model_status: str | None = None
    model_status_confidence: float | None = None
    model_cause: str | None = None
    model_cause_confidence: float | None = None
    suggestions: list[Suggestion] = Field(default_factory=list)


class RankedRoad(BaseModel):
    id: str
    to_node: str
    load_ratio: float
    status: str


class RankedNode(BaseModel):
    id: str
    node_load_ratio: float
    status: str
    n_incoming: int


class Summary(BaseModel):
    road_counts: dict[str, int] = Field(default_factory=dict)
    node_counts: dict[str, int] = Field(default_factory=dict)
    worst_road: str | None = None
    worst_node: str | None = None
    avg_travel_time_s: float | None = None
    avg_load_ratio: float | None = None
    total_length_m: float = 0.0
    congested_length_m: float = 0.0
    top_roads: list[RankedRoad] = Field(default_factory=list)
    top_nodes: list[RankedNode] = Field(default_factory=list)


class AnalyzeResponse(BaseModel):
    roads: list[RoadResult]
    nodes: list[NodeResult]
    summary: Summary
    settings: SimulationSettings = Field(default_factory=SimulationSettings)

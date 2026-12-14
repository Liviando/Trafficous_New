"""Request and response models for the Trafficous API."""

from pydantic import BaseModel, Field


# ---------- input ----------
class NodeIn(BaseModel):
    id: str
    label: str = ""
    x: float = 0
    y: float = 0
    is_intersection: bool = True


class RoadIn(BaseModel):
    id: str
    from_node: str
    to_node: str
    lanes: int = Field(default=1, ge=0)
    length_m: float = Field(default=100, ge=0)
    demand_vph: float = Field(default=0, ge=0)


class AnalyzeRequest(BaseModel):
    nodes: list[NodeIn] = Field(default_factory=list)
    roads: list[RoadIn] = Field(default_factory=list)
    growth_pct: float = 0
    years: int = Field(default=0, ge=0, le=50)


# ---------- output ----------
class RoadResult(BaseModel):
    id: str
    to_node: str
    demand_vph: float
    analyzed: bool
    n_incoming: int | None = None
    green_share: float | None = None
    capacity_vph: float | None = None
    load_ratio: float | None = None
    status: str | None = None
    travel_time_s: float | None = None
    cause: str | None = None
    cause_text: str | None = None
    risk_group: str | None = None
    queue_vehicles: float | None = None
    storage_vehicles: float | None = None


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


class Summary(BaseModel):
    road_counts: dict[str, int]
    node_counts: dict[str, int]
    worst_road: str | None = None
    worst_node: str | None = None


class AnalyzeResponse(BaseModel):
    roads: list[RoadResult]
    nodes: list[NodeResult]
    summary: Summary

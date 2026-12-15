from conftest import PRESET_NODES, PRESET_ROADS


def analyze(client, **overrides):
    payload = {
        "nodes": PRESET_NODES,
        "roads": PRESET_ROADS,
        "growth_pct": 0,
        "years": 0,
    }
    payload.update(overrides)
    return client.post("/api/analyze", json=payload)


def test_health_and_models(client):
    health = client.get("/api/health")
    assert health.status_code == 200
    assert health.json()["models_loaded"] is True

    models = client.get("/api/models")
    assert models.status_code == 200
    body = models.json()
    assert "model_roles" in body
    assert "training_metrics" in body
    assert "library_versions" in body
    assert "road_cause_model.joblib" in body["model_roles"]


def test_analyze_preset(client):
    response = analyze(client)
    assert response.status_code == 200
    body = response.json()
    assert len(body["roads"]) == len(PRESET_ROADS)
    assert all(road["analyzed"] for road in body["roads"])

    for road in body["roads"]:
        # Cause and status now come from the same deterministic rules.
        if road["load_ratio"] < 0.7:
            assert road["status"] == "green"
            assert road["cause"] == "No issue"
        else:
            assert road["status"] in ("yellow", "red")
            assert road["cause"] != "No issue"
        assert road["suggestions"] is not None
        assert 0 <= road["model_cause_confidence"] <= 1

    summary = body["summary"]
    assert set(summary["road_counts"]) <= {"green", "yellow", "red"}
    assert summary["avg_travel_time_s"] > 0
    assert summary["total_length_m"] == 1350
    assert len(summary["top_roads"]) == 5
    assert len(summary["top_nodes"]) >= 1
    assert body["settings"]["capacity_per_lane"] == 1800


def test_empty_network(client):
    response = analyze(client, nodes=[], roads=[])
    assert response.status_code == 200
    body = response.json()
    assert body["roads"] == []
    assert body["nodes"] == []
    assert body["summary"]["worst_road"] is None


def test_terminal_road_is_analyzed_as_unsignalized(client):
    response = analyze(client)
    road = next(r for r in response.json()["roads"] if r["id"] == "B->E")
    assert road["analyzed"] is True
    assert road["signalized"] is False
    assert road["green_share"] == 1.0
    assert road["n_incoming"] == 1


def test_projection_growth(client):
    base = analyze(client).json()
    projected = analyze(client, growth_pct=10, years=2).json()
    base_road = next(r for r in base["roads"] if r["id"] == "A->B")
    projected_road = next(r for r in projected["roads"] if r["id"] == "A->B")
    assert projected_road["demand_vph"] == round(base_road["demand_vph"] * 1.21, 1)


def test_simulation_settings_affect_results(client):
    base = analyze(client).json()
    faster = analyze(client, settings={"speed_kmh": 80}).json()
    base_road = next(r for r in base["roads"] if r["id"] == "A->B")
    fast_road = next(r for r in faster["roads"] if r["id"] == "A->B")
    assert fast_road["travel_time_s"] < base_road["travel_time_s"]

    smaller = analyze(client, settings={"capacity_per_lane": 900}).json()
    small_road = next(r for r in smaller["roads"] if r["id"] == "A->B")
    assert small_road["load_ratio"] > base_road["load_ratio"]


def test_custom_green_share(client):
    settings = {"green_shares": {"A": {"W->A": 0.25}}}
    response = analyze(client, settings=settings)
    assert response.status_code == 200
    body = response.json()
    w_a = next(r for r in body["roads"] if r["id"] == "W->A")
    # A has 3 incoming roads; W->A gets 0.25, the other two split 0.75 -> 0.375
    assert w_a["green_share"] == 0.25
    other = next(r for r in body["roads"] if r["id"] == "S->A")
    assert other["green_share"] == 0.375


def test_validation_rejects_invalid_graph(client):
    unknown = [
        {
            "id": "X->Y",
            "from_node": "X",
            "to_node": "Y",
            "lanes": 1,
            "length_m": 100,
            "demand_vph": 100,
        }
    ]
    assert analyze(client, roads=unknown).status_code == 422

    duplicate_nodes = PRESET_NODES + [PRESET_NODES[0]]
    assert analyze(client, nodes=duplicate_nodes).status_code == 422

    self_loop = [
        {
            "id": "A->A",
            "from_node": "A",
            "to_node": "A",
            "lanes": 1,
            "length_m": 100,
            "demand_vph": 100,
        }
    ]
    assert analyze(client, roads=self_loop).status_code == 422

    duplicate_direction = PRESET_ROADS + [
        {
            "id": "dup",
            "from_node": "W",
            "to_node": "A",
            "lanes": 1,
            "length_m": 100,
            "demand_vph": 100,
        }
    ]
    assert analyze(client, roads=duplicate_direction).status_code == 422

    bad_lanes = [dict(PRESET_ROADS[0], lanes=0)]
    assert analyze(client, roads=bad_lanes).status_code == 422

    too_many = analyze(
        client,
        nodes=[
            {"id": f"N{i}", "label": "", "x": 0, "y": 0, "is_intersection": True}
            for i in range(501)
        ],
        roads=[],
    )
    assert too_many.status_code == 422

    bad_green = analyze(
        client,
        settings={"green_shares": {"A": {"W->A": 0.8, "S->A": 0.5}}},
    )
    assert bad_green.status_code == 422

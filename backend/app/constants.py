"""Traffic constants and shared definitions.

Ported 1:1 from the training notebook (Trafficous_Predictor.ipynb, Step 2) so the
web app and the models agree on every formula, feature order and threshold.
"""

# ---------- numbers (same values as the notebook) ----------
CAPACITY_PER_LANE = 1800   # vehicles per hour one lane passes with a permanent green
CYCLE_S = 60              # one full traffic-light cycle (seconds)
SPEED_KMH = 40            # free-flow speed (km/h)
VEHICLE_SPACE_M = 7.5     # road space one waiting vehicle needs (meters)

OK_LIMIT = 0.7            # load ratio below this = healthy (green)
RED_LIMIT = 0.9           # above this = congested (red), in between = busy (yellow)

RATIO_CAP_FOR_TIME = 2.0   # travel time stops growing above this load ratio
RISK_RATIO_CAP = 1.5      # K-Means ignores differences above this load ratio

BPR_ALPHA = 0.15          # standard BPR formula constants
BPR_BETA = 4
SPEED_MS = SPEED_KMH / 3.6  # speed in meters per second

# ---------- the feature columns the models were trained with ----------
ROAD_FEATURES = ["lanes", "length_m", "demand_vph", "n_incoming", "green_share"]
NODE_FEATURES = [
    "n_incoming",
    "total_demand",
    "total_lanes",
    "busiest_road_demand",
    "busiest_road_lanes",
    "busiest_road_load_ratio",
    "node_load_ratio",
]

STATUS_LABELS = {
    "green": "Healthy",
    "yellow": "Busy",
    "red": "Congested",
}

# ---------- plain-language explanation of every cause ----------
CAUSE_TEXT = {
    "No issue": "The road or intersection copes with the traffic.",
    "Road too short": "Cars waiting for the red light do not fit on the road, so the queue spills back into the previous intersection.",
    "Shared green time": "Too many roads share the same green light, so this road only gets a small part of the green time. A longer green time or fewer roads at this intersection would fix it.",
    "Too narrow road": "The road does not have enough lanes for its traffic. One more lane would bring it back to a safe level.",
    "Volume overload": "There are simply too many vehicles. Even one more lane or more green time would not be enough.",
    "One problem road": "Only one road at this intersection is over the limit. Fix that road and the intersection is fine.",
    "Too many roads sharing the signal": "This intersection has 5 or more incoming roads and several of them are overloaded. The signal is shared by too many roads.",
    "Whole node overloaded": "Several roads at this intersection are over the limit at the same time. The intersection as a whole is too small for its traffic.",
}

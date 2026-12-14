from collections import Counter, defaultdict
from datetime import date, timedelta
from time import perf_counter

from backend.algorithms import backtracking, dsatur, welsh_powell
from .graph import valid_coloring

ALGORITHMS = {"Welsh–Powell": welsh_powell.color, "DSATUR": dsatur.color,
              "Backtracking": backtracking.color}


def defaults(mode):
    days = (["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"] if mode == "class"
            else [(date.today()+timedelta(days=n)).isoformat() for n in range(1, 6)])
    return {
        "slots": [
            dict(id=f"D{i+1}P{j+1}", day=day, start=start, end=end)
            for i, day in enumerate(days)
            for j, (start, end) in enumerate([(540, 650), (660, 770), (810, 920), (930, 1040)])
        ],
        "rooms": [dict(id="R101", capacity=60, type="lecture"),
                  dict(id="R102", capacity=40, type="lecture"),
                  dict(id="LAB1", capacity=40, type="lab")],
        "faculty_availability": {}, "max_daily": 2, "node_limit": 50000,
        "max_colors": None, "placement_limit": 50000, "tie_break": "time",
    }


WEEKDAYS = ("Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday")


def day_order(day):
    return (0, WEEKDAYS.index(day)) if day in WEEKDAYS else (1, day)


def overlaps(a, b):
    return a["day"] == b["day"] and a["start"] < b["end"] and b["start"] < a["end"]


def candidates(activities, config):
    faculty = config["faculty_availability"]
    room_capacity = {r["id"]: r["capacity"] for r in config["rooms"]}
    return {
        v: {
            s["id"]: sorted(
                [r["id"] for r in config["rooms"] if r["capacity"] >= a["size"]
                 and a["room_type"] in ("any", r["type"])
                 and (r.get("available") is None or s["id"] in r["available"])],
                key=lambda rid: (room_capacity[rid], rid),
            )
            for s in config["slots"] if s["end"]-s["start"] >= a["duration"]
            and (a["faculty"] not in faculty or s["id"] in faculty[a["faculty"]])
        }
        for v, a in activities.items()
    }


def precheck(activities, config, mode, domain):
    errors = [f"{v} has no slot with sufficient duration, availability and room capacity/type"
              for v, options in domain.items() if not any(options.values())]
    if mode == "exam":
        required = Counter(group for a in activities.values() for group in a["groups"])
        capacity = len({s["day"] for s in config["slots"]}) * config["max_daily"]
        count = sum(amount > capacity for amount in required.values())
        if count:
            errors.append(f"{count} students exceed the maximum examination load across all available days")
    return errors


def validate(activities, graph, rows, config, mode):
    errors, occupied = [], defaultdict(list)
    slots = {s["id"]: s for s in config["slots"]}
    rooms = {r["id"]: r for r in config["rooms"]}
    by_vertex = {row["activity"]: row for row in rows}
    if set(by_vertex) != set(activities) or len(by_vertex) != len(rows):
        errors.append("Every activity must be assigned exactly once")
    daily = Counter()
    for v, row in by_vertex.items():
        if v not in activities:
            continue
        a, s, r = activities[v], slots.get(row["slot"]), rooms.get(row["room"])
        if not s or not r:
            errors.append(f"Unknown room or slot for {v}")
            continue
        if (row["day"] != s["day"] or row["start"] != s["start"]
                or row["end"] != row["start"]+a["duration"] or row["end"] > s["end"]):
            errors.append(f"Invalid duration or placement for {v}")
        if a["size"] > r["capacity"] or a["room_type"] not in ("any", r["type"]):
            errors.append(f"Room capacity or type violated for {v}")
        if r.get("available") is not None and s["id"] not in r["available"]:
            errors.append(f"Room unavailable for {v}")
        if a["faculty"] in config["faculty_availability"] and s["id"] not in config["faculty_availability"][a["faculty"]]:
            errors.append(f"Faculty unavailable for {v}")
        for other in occupied[row["room"]]:
            if overlaps(row, other):
                errors.append(f"Room overlap for {v} and {other['activity']}")
        occupied[row["room"]].append(row)
        for n in graph[v]:
            if n > v and n in by_vertex and overlaps(row, by_vertex[n]):
                errors.append(f"Conflict overlap for {v} and {n}")
        daily.update((g, row["day"]) for g in a["groups"])
    if mode == "exam":
        violations = sum(n > config["max_daily"] for n in daily.values())
        if violations:
            errors.append(f"{violations} student-day examination limits exceeded")
    return errors


def allocate(activities, graph, colors, config, mode, domain, keep_colors=True):
    slots = sorted(config["slots"], key=lambda s: (day_order(s["day"]), s["start"], s["id"]))
    by_color = defaultdict(list)
    for v, c in colors.items():
        by_color[c if keep_colors else v].append(v)
    domains = {
        c: [s for s in slots if all(domain[v].get(s["id"]) for v in vertices)]
        for c, vertices in by_color.items()
    }
    groups = sorted(by_color, key=lambda c: (len(domains[c]), -len(by_color[c]), colors[by_color[c][0]], c))
    if (keep_colors and len(groups) > len(slots)) or any(not domains[c] for c in groups):
        return [], 0, "Colour groups cannot be mapped to the available slots and rooms"
    used_slots, assignments, occupied, daily = Counter(), {}, defaultdict(list), Counter()
    used_days = Counter()
    nodes = 0
    deadline = perf_counter()+3

    class PlacementLimit(Exception):
        pass

    def count():
        nonlocal nodes
        nodes += 1
        if nodes > config["placement_limit"] or perf_counter() > deadline:
            raise PlacementLimit

    # An explicit DFS stack keeps allocation independent of Python's recursion limit.
    def options(task):
        count()
        action, key, slot = task
        if action == "group":
            ordered = sorted(domains[key], key=lambda s: (
                used_days[s["day"]] if mode == "class" else 0, -used_slots[s["id"]]))
            for slot in ordered:
                if keep_colors and used_slots[slot["id"]]:
                    continue
                vertices = sorted(by_color[key], key=lambda v: (len(domain[v][slot["id"]]), -activities[v]["size"], v))
                used_slots[slot["id"]] += 1
                used_days[slot["day"]] += 1
                try:
                    yield [("room", v, slot) for v in vertices]
                finally:
                    used_slots[slot["id"]] -= 1
                    used_days[slot["day"]] -= 1
            return
        a = activities[key]
        day_keys = [(g, slot["day"]) for g in a["groups"]]
        if mode == "exam" and any(daily[g] >= config["max_daily"] for g in day_keys):
            return
        row = dict(activity=key, course=a["course"], name=a["name"], faculty=a["faculty"],
                   batch=a["groups"][0] if mode == "class" else "", size=a["size"],
                   slot=slot["id"], day=slot["day"], start=slot["start"], end=slot["start"]+a["duration"],
                   color=colors[key])
        if any(n in assignments and overlaps(row, assignments[n]) for n in graph[key]):
            return
        for room in domain[key][slot["id"]]:
            if any(overlaps(row, other) for other in occupied[room]):
                continue
            row["room"] = room
            assignments[key] = row
            occupied[room].append(row)
            daily.update(day_keys)
            try:
                yield []
            finally:
                daily.subtract(day_keys)
                occupied[room].pop()
                del assignments[key]

    pending = [("group", c, None) for c in groups]
    stack = []
    try:
        while True:
            if not pending:
                rows = sorted((r.copy() for r in assignments.values()),
                              key=lambda r: (day_order(r["day"]), r["start"], r["room"], r["activity"]))
                return rows, nodes, None
            stack.append((options(pending[0]), pending[1:]))
            while stack:
                iterator, rest = stack[-1]
                extra = next(iterator, None)
                if extra is not None:
                    pending = extra + rest
                    break
                stack.pop()
            else:
                reason = ("No feasible placement exists for this colouring" if keep_colors
                          else "No feasible placement exists under the configured constraints")
                return [], nodes, reason
    except PlacementLimit:
        return [], nodes, "Room and slot placement reached its search limit"
    finally:
        for iterator, _ in reversed(stack):
            iterator.close()


def quality(activities, rows, mode):
    daily = Counter()
    for row in rows:
        daily.update((g, row["day"]) for g in activities[row["activity"]]["groups"])
    return {"daily_peak": max(daily.values(), default=0),
            "same_day_pairs": sum(n*(n-1)//2 for n in daily.values())}


def run(activities, graph, config, mode):
    domain = candidates(activities, config)
    issues = precheck(activities, config, mode, domain)
    class_target = min(len(activities), len({s["day"] for s in config["slots"]})) if mode == "class" else 0
    results = []
    for name, algorithm in ALGORITHMS.items():
        metric = algorithm(graph, trace_limit=300, node_limit=config["node_limit"], max_colors=config["max_colors"])
        proper = valid_coloring(graph, metric["colors"])
        errors = list(issues)
        rows, placement_nodes = [], 0
        if not proper:
            errors.append("No valid colouring was found within the configured limits")
        elif not errors:
            rows, placement_nodes, failure = allocate(activities, graph, metric["colors"], config, mode, domain)
            occupied_days = len({row["day"] for row in rows})
            if failure or occupied_days < class_target:
                alternative, extra_nodes, alternative_failure = allocate(
                    activities, graph, metric["colors"], config, mode, domain, keep_colors=False)
                placement_nodes += extra_nodes
                if failure or (not alternative_failure and len({row["day"] for row in alternative}) > occupied_days):
                    rows, failure = alternative, alternative_failure
            errors.extend([failure] if failure else validate(activities, graph, rows, config, mode))
        results.append(dict(name=name, **metric, coloring_valid=proper, rows=rows,
                            feasible=not errors, errors=errors, placement_nodes=placement_nodes,
                            occupied_days=len({row["day"] for row in rows}) if not errors else None,
                            occupied_slots=len({row["slot"] for row in rows}) if not errors else None,
                            quality=quality(activities, rows, mode) if not errors else None))
    feasible = [r for r in results if r["feasible"]]
    criteria = [
        ("used fewer time slots", lambda r: r["occupied_slots"]),
        ("had a lower daily peak for a student or group", lambda r: r["quality"]["daily_peak"]),
        ("had fewer same-day activity pairs", lambda r: r["quality"]["same_day_pairs"]),
        ("had a lower measured runtime", lambda r: r["elapsed_ms"]),
        ("used fewer counted operations", lambda r: r["operations"]),
    ]
    if config["tie_break"] == "operations":
        criteria[-2:] = reversed(criteria[-2:])
    if mode == "class":
        criteria.insert(0, ("covered more available teaching days", lambda r: -r["occupied_days"]))
    ranked = sorted(feasible, key=lambda r: tuple(key(r) for _, key in criteria))
    reason = "No feasible timetable was found among the three results."
    recommended = ranked[0]["name"] if ranked else None
    if len(ranked) == 1:
        reason = f"{recommended} produced the only feasible timetable, using {ranked[0]['occupied_slots']} slots."
    elif len(ranked) > 1:
        decision = next((label for label, key in criteria if key(ranked[0]) != key(ranked[1])), None)
        reason = (f"{recommended} ranked first because it {decision} than {ranked[1]['name']}."
                  if decision else f"{recommended} tied on every measured criterion and appears first in algorithm order.")
    return dict(results=results, recommended=recommended, reason=reason, preflight=issues)





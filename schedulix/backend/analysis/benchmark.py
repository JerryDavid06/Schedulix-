from bisect import bisect_right
from random import Random
from time import perf_counter

from backend.algorithms.common import Measurement, clock
from backend.core.graph import valid_coloring
from backend.core.schedule import ALGORITHMS

SIZES = (50, 100, 500, 1000, 5000)
MAX_EDGES = 350_000
COMPLEXITY = [
    {"algorithm": "Welsh–Powell", "time": "O(V log V + Vk + E)", "space": "O(V)",
     "detail": "Each colour pass scans the remaining vertices. k is the number of colours produced."},
    {"algorithm": "DSATUR", "time": "O((V + E) log(V + E))", "space": "O(V + E)",
     "detail": "Lazy heap updates replace a full vertex scan. Each distinct neighbouring colour causes at most one update per edge."},
    {"algorithm": "Backtracking", "time": "O(V log V + E + V² + V k^V)", "space": "O(V + E)",
     "detail": "Worst case is exponential across the searched colour limits. Clique bounds and colour symmetry reduce search. Budget cutoffs preserve the best known colouring."},
]


def random_graph(n, density, seed):
    total = n*(n-1)//2
    count = round(total*density)
    if count > MAX_EDGES:
        return None
    rng = Random(seed)
    order = [f"V{i:05}" for i in range(n)]
    graph = {v: set() for v in order}
    offsets = [i*(2*n-i-1)//2 for i in range(n)]
    for edge in rng.sample(range(total), count):
        i = bisect_right(offsets, edge)-1
        j = i+1+edge-offsets[i]
        graph[order[i]].add(order[j])
        graph[order[j]].add(order[i])
    return graph


def scan_dsatur(graph):
    """Baseline using the same priority rule as heap DSATUR."""
    start, m = clock(), Measurement()
    colors, forbidden = {}, {v: set() for v in graph}
    while forbidden:
        chosen, best = None, None
        for vertex, shades in forbidden.items():
            key = (-len(shades), -len(graph[vertex]), vertex)
            if best is not None:
                m.comparisons += 1
            if best is None or key < best:
                chosen, best = vertex, key
        shades = forbidden.pop(chosen)
        shade = 0
        while True:
            m.checks += 1
            if shade not in shades:
                break
            shade += 1
        colors[chosen] = shade
        m.assignments += 1
        for neighbor in graph[chosen]:
            if neighbor in forbidden and shade not in forbidden[neighbor]:
                forbidden[neighbor].add(shade)
                m.updates += 1
    return m.result(colors, start)


def run_benchmark(density, seed, progress=lambda **_: None):
    results = []
    start = perf_counter()
    for i, n in enumerate(SIZES):
        progress(current=i, total=len(SIZES), vertices=n)
        graph = random_graph(n, density, seed)
        if graph is None:
            results.append(dict(vertices=n, skipped=f"Requested density exceeds {MAX_EDGES:,} edges"))
            continue
        methods = list(ALGORITHMS.items()) + [("DSATUR (linear scan)", scan_dsatur)]
        for name, method in methods:
            progress(current=i, total=len(SIZES), vertices=n, algorithm=name)
            metric = method(graph)
            colors = metric.pop("colors")
            metric.pop("trace")
            results.append(dict(vertices=n, edges=sum(map(len, graph.values()))//2, algorithm=name,
                                valid=valid_coloring(graph, colors), **metric))
    comparisons = []
    for name in ALGORITHMS:
        measurements = {row["vertices"]: row for row in results if row.get("algorithm") == name}
        base = measurements[50]
        for n in (500, 5000):
            if n in measurements:
                current = measurements[n]
                comparisons.append(dict(algorithm=name, size_multiple=n//50,
                                        runtime_multiple=current["elapsed_ms"]/base["elapsed_ms"],
                                        operation_multiple=current["operations"]/base["operations"],
                                        base_status=base["status"], status=current["status"]))
    redesign = []
    for n in SIZES:
        pair = {row.get("algorithm"): row for row in results if row["vertices"] == n}
        if "DSATUR" in pair:
            heap, scan = pair["DSATUR"], pair["DSATUR (linear scan)"]
            redesign.append(dict(vertices=n, speedup=scan["elapsed_ms"]/heap["elapsed_ms"],
                                 heap_comparisons=heap["vertex_comparisons"], scan_comparisons=scan["vertex_comparisons"],
                                 same_color_count=heap["slots"] == scan["slots"]))
    return dict(density=density, seed=seed, results=results, scale=comparisons,
                redesign=redesign, wall_seconds=perf_counter()-start)

from heapq import heappop, heappush
from .common import Measurement, clock


def color(graph, trace_limit=0, **options):
    start, m = clock(), Measurement(trace_limit)
    colors = {}
    forbidden = {v: set() for v in graph}
    heap = []

    class Priority:
        def __init__(self, vertex):
            self.vertex = vertex
            self.saturation = len(forbidden[vertex])
            self.key = (-self.saturation, -len(graph[vertex]), vertex)

        def __lt__(self, other):
            m.comparisons += 1
            return self.key < other.key

    for v in graph:
        heappush(heap, Priority(v))
    while heap:
        entry = heappop(heap)
        v = entry.vertex
        if v in colors or entry.saturation != len(forbidden[v]):
            continue
        shade = 0
        while True:
            m.checks += 1
            if shade not in forbidden[v]:
                break
            shade += 1
        m.event("select", v, saturation=entry.saturation)
        colors[v] = shade
        m.assignments += 1
        m.event("assign", v, shade)
        for n in sorted(graph[v]) if trace_limit else graph[v]:
            if n not in colors and shade not in forbidden[n]:
                forbidden[n].add(shade)
                m.updates += 1
                heappush(heap, Priority(n))
                m.event("saturation", n, shade, saturation=len(forbidden[n]))
    return m.result(colors, start)

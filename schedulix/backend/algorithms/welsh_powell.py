from .common import Measurement, clock, degree_order


def color(graph, trace_limit=0, **options):
    start, m = clock(), Measurement(trace_limit)
    remaining = degree_order(graph, m)
    colors = {}
    shade = 0
    while remaining:
        excluded = set()
        next_round = []
        for vertex in remaining:
            m.checks += 1
            if vertex in excluded:
                next_round.append(vertex)
                continue
            colors[vertex] = shade
            m.assignments += 1
            excluded.update(graph[vertex])
            m.updates += len(graph[vertex])
            m.event("assign", vertex, shade)
        remaining = next_round
        shade += 1
    result = m.result(colors, start)
    if trace_limit:
        result["vertex_order"] = degree_order(graph, Measurement())
    return result

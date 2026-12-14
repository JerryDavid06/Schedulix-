from .common import Measurement, clock, degree_order


def color(graph, trace_limit=0, node_limit=50000, max_colors=None, exact_vertices=100,
          time_ms=1500, **options):
    start, m = clock(), Measurement(trace_limit)
    order = degree_order(graph, m)
    best = {}
    clique = []
    for vertex in order:
        used = set()
        for neighbor in graph[vertex]:
            m.checks += 1
            if neighbor in best:
                used.add(best[neighbor])
        shade = 0
        while True:
            m.checks += 1
            if shade not in used:
                break
            shade += 1
        best[vertex] = shade
        m.assignments += 1
        m.event("incumbent", vertex, shade)
        # A maximal clique supplies a certified lower bound.
        for neighbor in clique:
            m.checks += 1
            if neighbor not in graph[vertex]:
                break
        else:
            clique.append(vertex)
    upper = len(set(best.values()))
    lower = len(clique)
    if max_colors is not None and lower > max_colors:
        return m.result(None, start, "color_limit_impossible", lower)
    if upper == lower:
        return m.result(best, start, "optimal", lower)
    ceiling = upper - 1 if max_colors is None else min(upper - 1, max_colors)
    allowed_best = best if max_colors is None or upper <= max_colors else None
    if len(graph) > exact_vertices:
        return m.result(allowed_best, start, "size_limit", lower)
    active = {}
    deadline = start + time_ms * 1_000_000

    class LimitReached(Exception):
        pass

    def visit(depth, used, limit):
        if m.nodes >= node_limit or clock() >= deadline:
            raise LimitReached
        m.nodes += 1
        if depth == len(order):
            return True
        v = order[depth]
        forbidden = set()
        for neighbor in graph[v]:
            m.checks += 1
            if neighbor in active:
                forbidden.add(active[neighbor])
        for shade in range(min(used+1, limit)):
            m.checks += 1
            if shade in forbidden:
                m.pruned += 1
                m.event("prune", v, shade, limit=limit)
                continue
            active[v] = shade
            m.assignments += 1
            m.event("assign", v, shade, limit=limit)
            if visit(depth+1, max(used, shade+1), limit):
                return True
            del active[v]
            m.event("backtrack", v, shade)
        return False

    try:
        for limit in range(lower, ceiling+1):
            if visit(0, 0, limit):
                return m.result(active.copy(), start, "optimal", limit)
            lower = limit+1
    except LimitReached:
        return m.result(allowed_best, start, "search_limit", lower)
    return m.result(allowed_best, start, "optimal" if allowed_best is not None else "color_limit_impossible", lower)

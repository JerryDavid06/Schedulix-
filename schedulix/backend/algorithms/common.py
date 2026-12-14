from dataclasses import dataclass, field
from time import perf_counter_ns


@dataclass
class Measurement:
    trace_limit: int = 0
    comparisons: int = 0
    checks: int = 0
    assignments: int = 0
    updates: int = 0
    nodes: int = 0
    pruned: int = 0
    trace: list = field(default_factory=list)

    def event(self, action, vertex, color=None, **details):
        if len(self.trace) < self.trace_limit:
            self.trace.append(dict(action=action, vertex=vertex, color=color, **details))

    def result(self, colors, start, status="heuristic", lower_bound=None):
        elapsed = (perf_counter_ns() - start) / 1_000_000
        return dict(colors=colors, slots=len(set(colors.values())) if colors is not None else None,
                    elapsed_ms=elapsed, status=status, lower_bound=lower_bound,
                    operations=self.comparisons+self.checks+self.assignments+self.updates+self.nodes+self.pruned,
                    vertex_comparisons=self.comparisons, color_checks=self.checks,
                    assignments=self.assignments, saturation_updates=self.updates,
                    search_nodes=self.nodes, pruned=self.pruned, trace=self.trace)


def clock():
    return perf_counter_ns()


def degree_order(graph, m):
    class Degree:
        def __init__(self, vertex):
            self.key = (-len(graph[vertex]), vertex)

        def __lt__(self, other):
            m.comparisons += 1
            return self.key < other.key

    return sorted(graph, key=Degree)

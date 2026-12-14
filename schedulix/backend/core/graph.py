from collections import defaultdict
from itertools import combinations


def build(activities):
    adjacency = {vertex: set() for vertex in activities}
    index = defaultdict(list)
    for vertex, item in activities.items():
        for group in item["groups"]:
            index["group", group].append(vertex)
        if item["faculty"]:
            index["faculty", item["faculty"]].append(vertex)
        for resource in item["resources"]:
            index["resource", resource].append(vertex)
    for vertices in index.values():
        for a, b in combinations(vertices, 2):
            adjacency[a].add(b)
            adjacency[b].add(a)
    return adjacency


def stats(graph):
    degrees = {vertex: len(neighbors) for vertex, neighbors in graph.items()}
    count = len(graph)
    edges = sum(degrees.values()) // 2
    remaining = set(graph)
    components = []
    while remaining:
        stack = [remaining.pop()]
        size = 0
        while stack:
            size += 1
            for neighbor in graph[stack.pop()]:
                if neighbor in remaining:
                    remaining.remove(neighbor)
                    stack.append(neighbor)
        components.append(size)
    return dict(vertices=count, edges=edges, min_degree=min(degrees.values(), default=0),
                max_degree=max(degrees.values(), default=0), average_degree=2*edges/max(1, count),
                density=2*edges/(count*(count-1)) if count > 1 else 0,
                components=sorted(components, reverse=True), degrees=degrees)


def valid_coloring(graph, colors):
    return colors is not None and set(colors) == set(graph) and all(
        colors[v] != colors[n] for v, neighbors in graph.items() for n in neighbors
    )

import unittest

from backend.analysis.benchmark import random_graph, scan_dsatur, run_benchmark
from backend.algorithms.dsatur import color


class BenchmarkTests(unittest.TestCase):
    def test_heap_matches_scan(self):
        for n in (10, 50, 100):
            for density in (0, 0.08, 0.35, 1):
                graph = random_graph(n, density, 42)
                self.assertEqual(color(graph)["colors"], scan_dsatur(graph)["colors"])

    def test_seed_and_edge_guard(self):
        self.assertEqual(random_graph(100, 0.25, 42), random_graph(100, 0.25, 42))
        self.assertIsNone(random_graph(5000, 0.25, 42))

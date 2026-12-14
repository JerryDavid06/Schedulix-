import itertools
import unittest

from backend.algorithms import backtracking
from backend.core.data import prepare, synthetic
from backend.core.graph import build, stats, valid_coloring
from backend.core.schedule import defaults, run, validate


class EngineTests(unittest.TestCase):
    def test_normal_both_modes(self):
        for mode, size in [("exam", 7), ("class", 7)]:
            with self.subTest(mode=mode):
                data = prepare(mode, synthetic(mode, size))
                graph = build(data["activities"])
                config = defaults(mode)
                result = run(data["activities"], graph, config, mode)
                self.assertIsNotNone(result["recommended"])
                for item in result["results"]:
                    self.assertTrue(item["feasible"], item["errors"])
                    self.assertEqual(validate(data["activities"], graph, item["rows"], config, mode), [])

    def test_boundary_single_vertex_and_room_capacity(self):
        data = prepare("exam", [{"course_id": "A", "student_id": "S"}])
        graph = build(data["activities"])
        config = defaults("exam")
        self.assertEqual(stats(graph)["density"], 0)
        self.assertTrue(all(r["slots"] == 1 for r in run(data["activities"], graph, config, "exam")["results"]))
        config["rooms"] = []
        result = run(data["activities"], graph, config, "exam")
        self.assertIsNone(result["recommended"])
        self.assertTrue(all(r["coloring_valid"] for r in result["results"]))

    def test_validation_and_duplicate_counts(self):
        data = prepare("exam", [{"course_id": "A", "student_id": "S"}]*2)
        self.assertEqual(data["duplicates"], 1)
        self.assertEqual(data["activities"]["A"]["size"], 1)
        self.assertFalse(prepare("exam", [{"course_id": "@", "student_id": ""}])["valid"])
        data = prepare("class", [{"course_id": "C", "batch_id": "B", "faculty_id": "F",
                                  "class_size": 30, "weekly_minutes": 115}])
        self.assertFalse(data["valid"])

    def test_adversarial_daily_limit(self):
        data = prepare("exam", [{"course_id": c, "student_id": "S"} for c in "ABC"])
        graph = build(data["activities"])
        config = defaults("exam")
        config["slots"] = config["slots"][:4]
        result = run(data["activities"], graph, config, "exam")
        self.assertTrue(result["preflight"])
        self.assertIsNone(result["recommended"])
        self.assertTrue(all(r["slots"] == 3 for r in result["results"]))

    def test_independent_optimality_for_all_five_vertex_graphs(self):
        vertices = list("ABCDE")
        edges = list(itertools.combinations(vertices, 2))
        for mask in range(1 << len(edges)):
            graph = {v: set() for v in vertices}
            active = [edge for i, edge in enumerate(edges) if mask & (1 << i)]
            for a, b in active:
                graph[a].add(b)
                graph[b].add(a)
            exact = backtracking.color(graph)
            expected = next(k for k in range(1, 6) if any(
                all(values[vertices.index(a)] != values[vertices.index(b)] for a, b in active)
                for values in itertools.product(range(k), repeat=5)
            ))
            self.assertEqual(exact["slots"], expected)
            self.assertEqual(exact["status"], "optimal")
            self.assertTrue(valid_coloring(graph, exact["colors"]))

    def test_search_limit_and_color_cap(self):
        graph = build(prepare("exam", synthetic("exam", 5))["activities"])
        self.assertEqual(backtracking.color(graph, node_limit=0)["status"], "search_limit")
        self.assertEqual(backtracking.color(graph, max_colors=2)["status"], "color_limit_impossible")

    def test_overlapping_windows_and_room_availability(self):
        data = prepare("exam", [{"course_id": "A", "student_id": "S"},
                                {"course_id": "B", "student_id": "S"}])
        graph = build(data["activities"])
        config = defaults("exam")
        config["slots"] = [dict(id="a", day="2026-11-12", start=540, end=660),
                           dict(id="b", day="2026-11-12", start=570, end=690)]
        self.assertIsNone(run(data["activities"], graph, config, "exam")["recommended"])
        config["slots"][1]["start"], config["slots"][1]["end"] = 630, 750
        self.assertIsNotNone(run(data["activities"], graph, config, "exam")["recommended"])
        for room in config["rooms"]:
            room["available"] = ["a"]
        self.assertIsNone(run(data["activities"], graph, config, "exam")["recommended"])

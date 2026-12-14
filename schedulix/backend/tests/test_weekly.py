import unittest

from backend.core.data import prepare, synthetic
from backend.core.graph import build
from backend.core.schedule import WEEKDAYS, defaults, run, validate
from backend.exports.timetable import export


class WeeklyTests(unittest.TestCase):
    def test_spreads_class_sessions_across_available_teaching_days(self):
        data = prepare("class", [
            {"course_id": f"C{i}", "batch_id": f"B{i}", "faculty_id": f"F{i}", "class_size": 20}
            for i in range(5)
        ])
        activities = data["activities"]
        graph = build(activities)
        config = defaults("class")
        result = run(activities, graph, config, "class")
        for timetable in result["results"]:
            self.assertTrue(timetable["feasible"], timetable["errors"])
            self.assertEqual(timetable["occupied_days"], 5)
            self.assertEqual({row["day"] for row in timetable["rows"]}, set(WEEKDAYS[:5]))
            self.assertEqual(validate(activities, graph, timetable["rows"], config, "class"), [])

    def test_weekly_pdf_supports_older_runs_without_slot_snapshot(self):
        activities = prepare("class", synthetic("class", 4))["activities"]
        result = run(activities, build(activities), defaults("class"), "class")
        timetable = result["results"][0]
        rows = timetable["rows"]
        count = sum(len({row[key] for row in rows}) for key in ("batch", "faculty"))
        pdf = export(rows, timetable["name"], "class", "pdf")
        self.assertTrue(pdf.startswith(b"%PDF"))
        self.assertIn(f"/Count {count}".encode(), pdf)

    def test_dense_exports_keep_each_timetable_on_a_single_page(self):
        rows = [
            dict(day="Monday", start=480+i*25, end=505+i*25, room="R101",
                 course=f"C{i}", activity=f"C{i}/B1/1",
                 name="Advanced engineering methods and practical applications",
                 batch="B1", faculty="F1", size=32)
            for i in range(30)
        ]
        weekly = export(rows, "DSATUR", "class", "pdf", audience="batch", scope_id="B1")
        combined = export(rows, "DSATUR", "class", "pdf")
        exam = export(rows, "DSATUR", "exam", "pdf")
        self.assertIn(b"/Count 1", weekly)
        self.assertIn(b"/Count 2", combined)
        self.assertIn(b"/Count 1", exam)

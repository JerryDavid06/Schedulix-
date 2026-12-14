from io import BytesIO
from pathlib import Path
from tempfile import TemporaryDirectory
from time import monotonic, sleep
import unittest

from fastapi.testclient import TestClient
import pandas as pd

from backend.main import create_app


class ApiTests(unittest.TestCase):
    def setUp(self):
        self.directory = TemporaryDirectory()
        self.addCleanup(self.directory.cleanup)
        self.db = Path(self.directory.name)/"test.sqlite3"
        self.client = self.enterContext(TestClient(create_app(self.db, serve_frontend=False)))

    def await_job(self, job_id):
        deadline = monotonic()+25
        while monotonic() < deadline:
            response = self.client.get(f"/api/jobs/{job_id}")
            self.assertEqual(response.status_code, 200)
            result = response.json()
            if result["status"] in {"completed", "failed"}:
                self.assertEqual(result["status"], "completed", result)
                return result
            sleep(.03)
        self.fail("Job exceeded test deadline")

    def test_exam_csv_and_exports(self):
        csv = "course_id,student_id,course_name\nA,S1,Alpha\nB,S1,Bravo\nC,S2,Charlie\n"
        response = self.client.post("/api/datasets/upload?mode=exam", files={"file": ("test.csv", csv)})
        data = response.json()
        self.assertTrue(data["valid"], data)
        self.assertEqual(data["graph"]["edges"], 1)
        self.assertNotIn("S1", response.text)
        graph = self.client.get("/api/graph/visualisation", params={"dataset_id": data["id"]}).json()
        self.assertEqual(graph["edges"], [{"source": "A", "target": "B"}])
        request = {"dataset_id": data["id"], "constraints": self.client.get("/api/constraints/defaults?mode=exam").json()}
        self.assertTrue(self.client.post("/api/constraints/validate", json=request).json()["valid"])
        submitted = self.client.post("/api/scheduling/examination", json=request)
        self.assertEqual(submitted.status_code, 202, submitted.text)
        result = self.await_job(submitted.json()["id"])
        self.assertEqual(len(result["results"]), 3)
        self.assertTrue(all(r["feasible"] for r in result["results"]))
        self.assertEqual(self.client.get("/api/history").json()[0]["id"], result["id"])
        with TestClient(create_app(self.db, serve_frontend=False)) as reopened:
            self.assertEqual(reopened.get(f'/api/jobs/{result["id"]}').json()["recommended"], result["recommended"])
        for fmt, header in {"csv": b"\xef\xbb\xbf", "xlsx": b"PK", "pdf": b"%PDF"}.items():
            response = self.client.get("/api/reports/export", params={"job_id": result["id"], "format": fmt})
            self.assertEqual(response.status_code, 200)
            self.assertTrue(response.content.startswith(header))
        path = "/api/scheduling/recommended"
        self.assertEqual(self.client.get(path, params={"job_id": result["id"]}).json()["name"], result["recommended"])

    def test_class_xlsx_faculty_and_validation(self):
        sheet = BytesIO()
        pd.DataFrame([
            {"course_id": "C1", "batch_id": "B1", "faculty_id": "F1", "class_size": 25, "sessions": 2},
            {"course_id": "C2", "batch_id": "B2", "faculty_id": "F1", "class_size": 30, "sessions": 1},
        ]).to_excel(sheet, index=False)
        data = self.client.post("/api/datasets/upload?mode=class",
                                files={"file": ("class.xlsx", sheet.getvalue())}).json()
        self.assertEqual(data["graph"]["edges"], 3)
        request = {"dataset_id": data["id"], "constraints": self.client.get("/api/constraints/defaults?mode=class").json()}
        request["constraints"]["faculty_availability"] = {"F1": ["unknown"]}
        self.assertEqual(self.client.post("/api/algorithms/execute-all", json=request).status_code, 422)
        request["constraints"]["faculty_availability"] = {"F1": ["D1P1", "D1P2", "D1P3"]}
        submit = self.client.post("/api/scheduling/class", json=request)
        self.assertEqual(submit.status_code, 202, submit.text)
        result = self.await_job(submit.json()["id"])
        self.assertTrue(all(len(r["rows"]) == 3 and r["feasible"] for r in result["results"]))
        self.assertTrue(all(row["day"] == "Monday" for r in result["results"] for row in r["rows"]))

    def test_class_scoped_downloads(self):
        data = self.client.post("/api/datasets/synthetic", json={"mode": "class", "size": 4}).json()
        config = self.client.get("/api/constraints/defaults?mode=class").json()
        submit = self.client.post("/api/scheduling/class", json={"dataset_id": data["id"], "constraints": config})
        self.assertEqual(submit.status_code, 202)
        result = self.await_job(submit.json()["id"])
        self.assertEqual(result["slots"], config["slots"])
        recommended = next(r for r in result["results"] if r["name"] == result["recommended"])
        for audience, field in [("batch", "Batch"), ("faculty", "Faculty")]:
            identifier = recommended["rows"][0][audience]
            query = {"job_id": result["id"], "audience": audience, "scope_id": identifier}
            pdf = self.client.get("/api/reports/export", params={**query, "format": "pdf"})
            self.assertEqual(pdf.status_code, 200)
            self.assertIn(b"/Count 1", pdf.content)
            self.assertIn(identifier, pdf.headers["content-disposition"])
            for fmt in ("csv", "xlsx"):
                response = self.client.get("/api/reports/export", params={**query, "format": fmt})
                self.assertEqual(response.status_code, 200)
                read = pd.read_csv if fmt == "csv" else pd.read_excel
                rows = read(BytesIO(response.content))
                self.assertEqual(set(rows[field]), {identifier})
                self.assertEqual(len(rows), sum(r[audience] == identifier for r in recommended["rows"]))
            missing = self.client.get("/api/reports/export",
                                      params={**query, "scope_id": "missing", "format": "pdf"})
            self.assertEqual(missing.status_code, 404)

    def test_resource_uploads(self):
        for kind, sample, expected in [
            ("slots", "id,day,start,end\nD1P1,Monday,09:00,10:50\n",
             [{"id": "D1P1", "day": "Monday", "start": 540, "end": 650}]),
            ("rooms", "id,capacity,type,available\nR1,40,lab,D1P1\nR2,30,lecture,-\n",
             [{"id": "R1", "capacity": 40, "type": "lab", "available": ["D1P1"]},
              {"id": "R2", "capacity": 30, "type": "lecture", "available": []}]),
            ("faculty", "faculty_id,available\nF1,D1P1\nF2,-\nF3,\n",
             {"F1": ["D1P1"], "F2": []}),
        ]:
            with self.subTest(kind=kind):
                response = self.client.post(f"/api/constraints/import?kind={kind}",
                                            files={"file": (f"{kind}.csv", sample)})
                self.assertEqual(response.status_code, 200, response.text)
                self.assertEqual(response.json(), expected)
        invalid = self.client.post("/api/constraints/import?kind=slots", files={
            "file": ("slots.csv", "id,day,start,end\nD1P1,Monday,25:00,26:00\n"),
        })
        self.assertEqual(invalid.status_code, 422)

    def test_invalid_upload_and_benchmark_job(self):
        invalid = self.client.post("/api/datasets/upload?mode=exam", files={"file": ("bad.exe", b"bad")})
        self.assertEqual(invalid.status_code, 422)
        bad = self.client.post("/api/datasets/upload?mode=exam",
                               files={"file": ("bad.csv", b"course_id,student_id\n?,S")})
        self.assertFalse(bad.json()["valid"])
        submitted = self.client.post("/api/benchmark/run", json={"density": 0.15, "seed": 32})
        self.assertEqual(submitted.status_code, 202)
        result = self.await_job(submitted.json()["id"])
        self.assertTrue(any("skipped" in row for row in result["results"]))
        self.assertTrue(any(row.get("valid") for row in result["results"]))


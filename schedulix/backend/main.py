from collections import OrderedDict
from concurrent.futures import ThreadPoolExecutor
from contextlib import asynccontextmanager
from logging import getLogger
from os import getenv
from pathlib import Path
from threading import Lock
from typing import Literal
from uuid import uuid4

from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse, Response
from fastapi.staticfiles import StaticFiles

from backend.analysis.benchmark import COMPLEXITY, run_benchmark
from backend.api.schemas import BenchmarkRequest, Mode, ScheduleRequest, SyntheticRequest, validate_days
from backend.core.data import parse_file, prepare, public_dataset, synthetic
from backend.core.graph import build, stats
from backend.core.resources import import_resources
from backend.core.schedule import candidates, defaults, precheck, run
from backend.database.store import Store
from backend.exports.timetable import MIMES, export

log = getLogger(__name__)


def create_app(db_path=None, serve_frontend=True):
    store = Store(db_path or getenv("SCHEDULIX_DB") or Path(__file__).with_name("schedulix.sqlite3"))
    datasets = OrderedDict()
    lock = Lock()
    active = set()

    @asynccontextmanager
    async def lifespan(app):
        store.initialize()
        with ThreadPoolExecutor(max_workers=1, thread_name_prefix="schedulix") as pool:
            app.state.pool = pool
            yield

    app = FastAPI(title="SCHEDULIX", version="1.0.0", lifespan=lifespan)

    @app.middleware("http")
    async def reject_large_requests(request, call_next):
        length = request.headers.get("content-length", "")
        digits = length.lstrip("0")
        if digits.isdecimal() and (len(digits) > 7 or int(digits) > 5_100_000):
            return JSONResponse(status_code=413, content={"detail": "Request exceeds the 5 MB upload limit"})
        return await call_next(request)

    @app.exception_handler(ValueError)
    async def value_error(request, error):
        return JSONResponse(status_code=422, content={"detail": str(error)})

    @app.exception_handler(RequestValidationError)
    async def invalid_request(request, error):
        return JSONResponse(status_code=422, content={"detail": [
            {"loc": list(item["loc"]), "msg": item["msg"]} for item in error.errors()
        ]})

    def add_dataset(mode, rows, name, generated=False):
        data = prepare(mode, rows)
        if not data["valid"]:
            return data
        graph = build(data["activities"])
        dataset_id = uuid4().hex
        summary = dict(**public_dataset(data), id=dataset_id, mode=mode, name=name, synthetic=generated,
                       graph=stats(graph))
        with lock:
            datasets[dataset_id] = (data, graph, summary)
            if len(datasets) > 12:
                datasets.popitem(last=False)
        return summary

    def dataset(dataset_id):
        with lock:
            item = datasets.get(dataset_id)
            if item is None:
                raise HTTPException(404, "Dataset expired or was not found. Load the input again.")
            datasets.move_to_end(dataset_id)
            return item

    def job(job_id, kind=None, complete=False):
        item = store.get(job_id)
        if item is None or (kind and item["kind"] != kind):
            raise HTTPException(404, "Execution not found")
        if complete and item["status"] != "completed":
            raise HTTPException(409, "Execution has no completed result")
        return item

    def submit(kind, operation):
        job_id = uuid4().hex
        with lock:
            if len(active) >= 4:
                raise HTTPException(429, "Execution queue is full. Try again after a job finishes.")
            store.create(job_id, kind)
            active.add(job_id)

        def worker():
            def progress(**payload):
                store.update(job_id, "running", payload)

            try:
                progress()
                store.update(job_id, "completed", operation(progress))
            except Exception:
                log.exception("Execution %s failed", job_id)
                store.update(job_id, "failed", {"message": "Execution failed. Check the input and server log."})
            finally:
                with lock:
                    active.remove(job_id)
        app.state.pool.submit(worker)
        return dict(id=job_id, status="queued")

    @app.get("/api/health")
    def health():
        return {"status": "ok"}

    @app.get("/api/constraints/defaults")
    def default_constraints(mode: Mode):
        return defaults(mode)

    @app.post("/api/constraints/import")
    def resources(kind: Literal["rooms", "slots", "faculty"], file: UploadFile = File(...)):
        return import_resources(kind, parse_file(file.filename or "", file.file.read(5_000_001)))

    @app.post("/api/datasets/upload")
    def upload(mode: Mode, file: UploadFile = File(...)):
        payload = file.file.read(5_000_001)
        filename = Path((file.filename or "").replace(chr(92), "/")).name[:150]
        return add_dataset(mode, parse_file(filename, payload), filename)

    @app.post("/api/datasets/synthetic")
    def sample(body: SyntheticRequest):
        return add_dataset(body.mode, synthetic(body.mode, body.size),
                           f"Synthetic {'examination' if body.mode == 'exam' else 'class'} dataset", True)

    @app.get("/api/graph/statistics")
    def graph_statistics(dataset_id: str):
        return dataset(dataset_id)[2]["graph"]

    @app.get("/api/graph/visualisation")
    def visualisation(dataset_id: str):
        data, graph, summary = dataset(dataset_id)
        return dict(
            vertices=[dict(id=v, label=data["activities"][v]["name"], degree=len(neighbors))
                      for v, neighbors in graph.items()],
            edges=[dict(source=v, target=n) for v, neighbors in graph.items() for n in sorted(neighbors) if v < n],
            statistics=summary["graph"],
        )

    def resolve(body):
        data, graph, summary = dataset(body.dataset_id)
        config = body.constraints.model_dump()
        validate_days(summary["mode"], body.constraints.slots)
        return data, graph, summary, config

    @app.post("/api/constraints/validate")
    def check_constraints(body: ScheduleRequest):
        data, graph, summary, config = resolve(body)
        activities = data["activities"]
        errors = precheck(activities, config, summary["mode"], candidates(activities, config))
        return dict(valid=not errors, errors=errors, graph=summary["graph"])

    @app.post("/api/algorithms/execute-all", status_code=202)
    @app.post("/api/scheduling/{mode}", status_code=202)
    def schedule(body: ScheduleRequest, mode: Literal["examination", "class"] | None = None):
        data, graph, summary, config = resolve(body)
        actual_mode = summary["mode"]
        if mode and {"examination": "exam", "class": "class"}[mode] != actual_mode:
            raise HTTPException(422, "Scheduling mode must match the dataset")
        def operation(progress):
            progress(stage="Executing all three algorithms and validating placements")
            result = run(data["activities"], graph, config, actual_mode)
            return dict(**result, mode=actual_mode, dataset_name=summary["name"],
                        dataset_id=summary["id"], graph=summary["graph"], courses=summary["courses"],
                        students=summary["students"], synthetic=summary["synthetic"], slots=config["slots"])
        return submit("schedule", operation)

    @app.get("/api/jobs/{job_id}")
    def status(job_id: str):
        return job(job_id)

    @app.get("/api/history")
    def history(kind: Literal["schedule", "benchmark"] = "schedule"):
        return store.history(kind)

    @app.get("/api/algorithms/comparison")
    def comparison(job_id: str):
        item = job(job_id, "schedule", complete=True)
        return dict(recommended=item["recommended"], reason=item["reason"], results=[
            {key: value for key, value in r.items() if key not in {"rows", "colors", "trace", "vertex_order"}}
            for r in item["results"]
        ])

    @app.get("/api/scheduling/timetables")
    def timetables(job_id: str):
        item = job(job_id, "schedule", complete=True)
        return {r["name"]: r["rows"] for r in item["results"]}

    def selected_result(item, algorithm):
        name = item["recommended"] if algorithm == "recommended" else algorithm
        selected = next((r for r in item["results"] if r["name"] == name and r["feasible"]), None)
        if selected is None:
            raise HTTPException(404, "No feasible timetable for the selected algorithm")
        return selected

    @app.get("/api/scheduling/recommended")
    def recommended(job_id: str):
        item = job(job_id, "schedule", complete=True)
        return {"reason": item["reason"], **selected_result(item, "recommended")}

    @app.get("/api/analysis/complexity")
    def complexity():
        return COMPLEXITY

    @app.post("/api/benchmark/run", status_code=202)
    def benchmark(body: BenchmarkRequest):
        return submit("benchmark", lambda progress: run_benchmark(body.density, body.seed, progress))

    @app.get("/api/reports/export")
    def report(job_id: str, format: Literal["csv", "xlsx", "pdf"], algorithm: str = "recommended",
               audience: Literal["all", "batch", "faculty"] = "all", scope_id: str | None = None):
        item = job(job_id, "schedule", complete=True)
        result = selected_result(item, algorithm)
        rows = result["rows"]
        if audience == "all":
            if scope_id is not None:
                raise HTTPException(422, "Choose student batch or staff to filter the timetable")
        else:
            if item["mode"] != "class" or not scope_id:
                raise HTTPException(422, "Choose a student batch or staff member from a class timetable")
            rows = [row for row in rows if row[audience] == scope_id]
            if not rows:
                raise HTTPException(404, "This timetable has no assignments for the selected ID")
        payload = export(rows, result["name"], item["mode"], format, slots=item.get("slots") or result["rows"],
                         audience=None if audience == "all" else audience, scope_id=scope_id)
        suffix = "" if audience == "all" else f"-{audience}-{scope_id}"
        return Response(payload, media_type=MIMES[format],
                        headers={"Content-Disposition": f'attachment; filename="schedulix-{item["mode"]}{suffix}.{format}"'})

    dist = Path(__file__).resolve().parent.parent / "frontend" / "dist"
    if serve_frontend and (dist / "index.html").exists():
        app.mount("/", StaticFiles(directory=dist, html=True), name="frontend")
    return app


app = create_app()




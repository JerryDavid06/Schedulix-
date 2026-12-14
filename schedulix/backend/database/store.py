from contextlib import closing, contextmanager
import json
from pathlib import Path
import sqlite3


class Store:
    def __init__(self, path):
        self.path = Path(path)

    @contextmanager
    def connection(self):
        with closing(sqlite3.connect(self.path, timeout=10)) as db:
            db.row_factory = sqlite3.Row
            yield db

    def initialize(self):
        self.path.parent.mkdir(parents=True, exist_ok=True)
        with self.connection() as db:
            db.execute("PRAGMA journal_mode=WAL")
            db.execute("""CREATE TABLE IF NOT EXISTS jobs (
                       id TEXT PRIMARY KEY, kind TEXT NOT NULL, status TEXT NOT NULL,
                       created TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, payload TEXT NOT NULL)""")
            db.execute("UPDATE jobs SET status='failed', payload=? WHERE status IN ('queued','running')",
                       (json.dumps({"message": "Execution was interrupted by a server restart"}),))
            db.commit()

    def create(self, job_id, kind):
        with self.connection() as db:
            db.execute("INSERT INTO jobs(id,kind,status,payload) VALUES(?,?,'queued','{}')", (job_id, kind))
            db.commit()

    def update(self, job_id, status, payload):
        with self.connection() as db:
            db.execute("UPDATE jobs SET status=?,payload=? WHERE id=?", (status, json.dumps(payload), job_id))
            db.commit()

    def get(self, job_id):
        with self.connection() as db:
            row = db.execute("SELECT * FROM jobs WHERE id=?", (job_id,)).fetchone()
            if row:
                return dict(id=row["id"], kind=row["kind"], status=row["status"], created=row["created"],
                            **json.loads(row["payload"]))
        return None

    def history(self, kind):
        with self.connection() as db:
            items = db.execute(
                "SELECT * FROM jobs WHERE kind=? AND status IN ('completed','failed') ORDER BY rowid DESC LIMIT 20",
                (kind,),
            ).fetchall()
        output = []
        for row in items:
            payload = json.loads(row["payload"])
            output.append(dict(id=row["id"], kind=kind, status=row["status"], created=row["created"],
                               mode=payload.get("mode"), recommended=payload.get("recommended"),
                               density=payload.get("density"), dataset_name=payload.get("dataset_name")))
        return output


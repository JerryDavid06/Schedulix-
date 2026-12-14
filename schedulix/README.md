# SCHEDULIX

SCHEDULIX generates and compares university examination and weekly class timetables. Each run builds one validated conflict graph and independently executes Welsh–Powell, DSATUR and bounded Backtracking. A placement engine assigns rooms and time windows and validates every completed timetable.

## Run locally

Install Python 3.11+ and Node.js 20.19+ or 22.12+. From this directory, run these commands in PowerShell. On macOS or Linux, use `npm` in place of `npm.cmd`.

```powershell
python -m pip install -r requirements.txt
Push-Location frontend
npm.cmd install --include=dev
npm.cmd run build
Pop-Location
python -m uvicorn backend.main:app --host 127.0.0.1 --port 8000
```

Open [http://127.0.0.1:8000](http://127.0.0.1:8000). FastAPI serves the compiled frontend and the API. Interactive API documentation is at [http://127.0.0.1:8000/docs](http://127.0.0.1:8000/docs). For frontend development, keep FastAPI running and run `npm.cmd --prefix frontend run dev` in a second terminal.

Use one Uvicorn worker. The background queue saves runs to SQLite at `backend/schedulix.sqlite3`. Set `SCHEDULIX_DB` to use another local path. Enrolment records stay in memory and expire after server restart or eviction. Exam student IDs are omitted from saved results and exports.

## Workflow

1. **Overview** shows a clearly labelled synthetic exam graph, workspace statistics and recent runs.
2. **Data & Constraints** imports enrolment and resource files, previews validation results, explores the graph and configures rooms, time windows and faculty availability.
3. **Generate & Compare** executes all three algorithms on the same graph. Review graph colours, occupied slots, runtime, operation counts and traces.
4. **Results & Reports** displays and exports feasible timetables and provides feasibility reports and scalability experiments.

| Input | Required columns | Optional columns |
|---|---|---|
| Exams | `course_id`, `student_id` | `course_name`, `duration` (minutes, default 90), `room_type` |
| Classes | `course_id`, `batch_id`, `faculty_id`, `class_size` | `course_name`, `duration` (minutes, default 50), `sessions`, `weekly_minutes`, `room_type`, `activity_id`, `resource_ids` |
| Time windows | `id`, `day`, `start`, `end` | |
| Rooms | `id`, `capacity` | `type`, `available` |
| Faculty availability | `faculty_id`, `available` | |

CSV and Excel `.xlsx` files are supported. Excel imports read the first worksheet. Use one exam row per enrolment and one class row per activity and batch. Distinct activity IDs distinguish lectures and labs for the same course. Weekly minutes must equal duration times sessions. Use ISO dates for exams, full English weekday names for classes and `HH:MM` for times. Separate resource and availability IDs with `|`. For availability, blank means all slots and a hyphen means none. The `examples` directory contains sample input and measured benchmark results.

## Scheduling and benchmarks

The graph uses inverted indexes of shared students, batches, faculty and exclusive resources. Placement and post-placement validation check duration, room capacity and type, resource availability, overlapping windows and exam daily limits. Each exam uses a single room. Activities start at the beginning of a window and fit within that window. If a colour group cannot share a window, the placer tries a bounded activity-by-activity search seeded by colour order.

Recommendation filters infeasible results and ranks remaining timetables by occupied slots, daily peak, same-day pairs, then runtime and counted operations. Class schedules prioritise coverage of available teaching days before comparing slots. The computational tie-breaks can be swapped. Backtracking optimality applies to graph colouring. Runtime and size limits can yield a best-found incumbent. Placement has its own search budget.

Benchmarks use seeded graphs of 50, 100, 500, 1,000 and 5,000 vertices. The 10× and 100× comparisons use the 50-vertex baseline. A linear-scan DSATUR baseline uses the same selection and tie-breaks as the heap implementation. Graphs over 350,000 edges are skipped. Timings vary by host and run.

## Verification

```powershell
python -m unittest discover -s backend/tests -v
npm.cmd --prefix frontend run build
```

| Phase | Implementation and checks |
|---|---|
| Foundation | Separate Python and React projects. No existing Streamlit source or reference image was available, so the frontend follows the written Z-shaped layout. |
| Scheduling | Both modes, normal, boundary and adversarial cases, independent validation and all 1,024 five-vertex graphs checked against brute force. |
| Analysis | Seeded benchmark and heap redesign measured at all five target sizes. See `examples/benchmark-005.json`. |
| API and integration | In-process API tests cover uploads, job polling, SQLite persistence, validation and CSV, Excel and PDF exports. |
| Frontend | Four sections, interactive charts and graph explorer, responsive layout and theme switch. See the delivery note for verification status. |

## Weekly class timetables

Generate a Class timetable, then open **Results & Reports > Timetables**.
Choose **Students** to select a batch, **Staff** to select a faculty member, or
**Master timetable** to see all sessions. All views come from the same validated
assignments. The grid shows Monday through Sunday. Free periods and days with
no configured windows are labelled separately. Availability, room capacity
and time conflicts still constrain placement.

Use **PDF** to download the selected timetable or **All weekly timetables (PDF)**
for a combined document with a separate section for each batch and staff
member. CSV and Excel downloads also follow the selected view. A finished
sample is included in `examples/weekly-timetable-sample.pdf`.

To try the sample, upload `examples/classes.csv` in Class mode, then import
`examples/class-slots.csv`, `examples/rooms.csv` and `examples/faculty.csv` in
that order. The sample provides Monday-Friday slots and F1 is restricted to
Monday, Wednesday and Friday.

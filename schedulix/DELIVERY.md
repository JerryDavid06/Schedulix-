# Weekly timetable update

- Student batch, staff and master views cover Monday through Sunday from one validated class schedule.
- Class placement prefers covering available teaching days while respecting every hard constraint.
- PDF exports use a landscape grid with orange headers and marked breaks. The combined PDF includes each batch and staff member.
- Both scoped and combined exports are covered by backend tests. All 17 tests passed. TypeScript checks and a production frontend build passed. Browser end-to-end testing was not performed.
- The ZIP includes a rendered weekly sample and Monday-Friday demo inputs.

## Run from D: on Windows

Extract the ZIP on D: and open Command Prompt in the inner schedulix folder.
Create the virtual environment there so project dependencies are on D:.

```cmd
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
cd frontend
npm.cmd install --include=dev
npm.cmd run build
cd ..
.\.venv\Scripts\python.exe -m uvicorn backend.main:app --host 127.0.0.1 --port 8000
```

Open http://localhost:8000. If C: is still very low, first create a scratch folder
on D: and set TEMP and TMP to it in the same Command Prompt. If you want npm
and pip to cache new downloads on D:, set npm_config_cache and PIP_CACHE_DIR
to folders on D: before installing.

The compiled frontend is included. The npm steps can be skipped when running this ZIP as delivered.

## Interface update

The root URL opens the landing page. Use Open workspace for the dashboard
or Import a dataset to begin setup. The gear opens workspace preferences.
Tables scroll with the page, with horizontal scrolling available for wide grids.

## Theme and PDF update

The landing header shows the Workspace button. Appearance and settings are
available inside the workspace. Light mode uses a warm ivory and terracotta
palette. Dark mode uses a black canvas, higher-contrast charcoal surfaces and mint accents.

Each selected timetable is exported on one page. Combined weekly exports
use one page per student batch or staff member. Typical exports use A4.
Dense timetables can use a larger sheet to keep the text readable.

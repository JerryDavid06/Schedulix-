"""Canonical input records for both scheduling modes."""
from io import BytesIO
from xml.etree.ElementTree import ParseError
import re

import pandas as pd

ID = re.compile(r"[A-Za-z0-9][A-Za-z0-9_.-]{0,63}\Z")
EXAM = {"course_id", "student_id"}
CLASS = {"course_id", "batch_id", "faculty_id", "class_size"}
MAX_ACTIVITIES = 500


def identifier(value, field):
    value = str(value).strip()
    if not ID.fullmatch(value):
        raise ValueError(f"{field} must be a nonempty ID using letters, digits, dots, hyphens or underscores")
    return value


def integer(value, field, low, high):
    value = str(value).strip()
    if not value.isascii() or not value.isdecimal() or not low <= int(value) <= high:
        raise ValueError(f"{field} must be an integer from {low} to {high}")
    return int(value)


def parse_file(filename, data):
    if not 0 < len(data) <= 5_000_000:
        raise ValueError("Upload must be between 1 byte and 5 MB")
    suffix = filename.lower().rsplit(".", 1)[-1]
    if suffix == "xlsx":
        from zipfile import ZipFile, BadZipFile
        from openpyxl.utils.exceptions import InvalidFileException
        try:
            with ZipFile(BytesIO(data)) as archive:
                expanded_size = sum(entry.file_size for entry in archive.infolist())
            if expanded_size > 50_000_000:
                raise OverflowError
            frame = pd.read_excel(BytesIO(data), dtype=str, keep_default_na=False, nrows=50001)
        except OverflowError as error:
            raise ValueError("Expanded Excel file exceeds 50 MB") from error
        except (BadZipFile, InvalidFileException, KeyError, OSError, ValueError, ParseError, SyntaxError) as error:
            raise ValueError("Could not read the Excel workbook") from error
    elif suffix == "csv":
        try:
            frame = pd.read_csv(BytesIO(data), dtype=str, keep_default_na=False, nrows=50001)
        except (UnicodeError, pd.errors.ParserError, pd.errors.EmptyDataError) as error:
            raise ValueError("Could not read UTF-8 CSV") from error
    else:
        raise ValueError("Upload a CSV or .xlsx file")
    frame.columns = [str(col).strip().lower() for col in frame.columns]
    if frame.columns.duplicated().any():
        raise ValueError("Column names must be unique")
    if len(frame) > 50000:
        raise ValueError("Upload is limited to 50,000 rows")
    return frame.to_dict(orient="records")


def prepare(mode, rows):
    if mode not in {"exam", "class"}:
        raise ValueError("Choose exam or class mode")
    if not rows or len(rows) > 50000:
        raise ValueError("Provide between 1 and 50,000 data rows")
    required = EXAM if mode == "exam" else CLASS
    missing = required - rows[0].keys()
    if missing:
        raise ValueError("Missing columns: " + ", ".join(sorted(missing)))
    courses, batches, errors = {}, {}, []
    seen = set()
    duplicates = 0
    for line, row in enumerate(rows, start=2):
        def field(key, default):
            return str(row.get(key, "")).strip() or default
        try:
            course = identifier(row.get("course_id", ""), "course_id")
            name = field("course_name", course)
            if len(name) > 120:
                raise ValueError("course_name may contain at most 120 characters")
            duration = integer(field("duration", "90" if mode == "exam" else "50"), "duration", 1, 720)
            room_type = identifier(field("room_type", "any"), "room_type")
            if mode == "exam":
                student = identifier(row.get("student_id", ""), "student_id")
                key, values, membership = course, (name, duration, room_type), (course, student)
            else:
                batch = identifier(row.get("batch_id", ""), "batch_id")
                faculty = identifier(row.get("faculty_id", ""), "faculty_id")
                size = integer(row.get("class_size", ""), "class_size", 1, 100000)
                weekly_hours = field("weekly_minutes", "")
                default_sessions = "1"
                if weekly_hours:
                    minutes = integer(weekly_hours, "weekly_minutes", 1, 7200)
                    if minutes % duration:
                        raise ValueError("weekly_minutes must be divisible by duration")
                    default_sessions = str(minutes // duration)
                sessions = integer(field("sessions", default_sessions), "sessions", 1, 20)
                if weekly_hours and minutes != sessions * duration:
                    raise ValueError("weekly_minutes must equal sessions times duration")
                activity = identifier(field("activity_id", course), "activity_id")
                resources = tuple(sorted({
                    identifier(value.strip(), "resource ID")
                    for value in field("resource_ids", "").split("|") if value.strip()
                }))
                key = (activity, batch)
                values = (course, name, duration, room_type, faculty, size, sessions, resources)
                membership = key
                if batch in batches and batches[batch] != size:
                    raise ValueError(f"Inconsistent class_size for batch {batch}")
                batches[batch] = size
            if key in courses and courses[key]["values"] != values:
                raise ValueError(f"Inconsistent metadata for {course}")
            if membership in seen:
                duplicates += 1
                continue
            seen.add(membership)
            record = courses.setdefault(key, {"values": values, "students": []})
            if mode == "exam":
                record["students"].append(student)
        except (TypeError, ValueError) as error:
            errors.append({"row": line, "message": str(error)})
            if len(errors) == 30:
                break
    if errors:
        return {"valid": False, "errors": errors, "duplicates": duplicates}
    activities = {}
    for key, record in sorted(courses.items()):
        if mode == "exam":
            name, duration, room_type = record["values"]
            students = record["students"]
            activities[key] = dict(id=key, course=key, name=name, duration=duration,
                                   room_type=room_type, size=len(students), groups=students, faculty="", resources=[])
        else:
            course, name, duration, room_type, faculty, size, sessions, resources = record["values"]
            activity, batch = key
            for session in range(1, sessions + 1):
                vertex = f"{activity}/{batch}/{session}"
                activities[vertex] = dict(id=vertex, course=course, name=name, duration=duration,
                                          room_type=room_type, size=size, groups=[batch],
                                          faculty=faculty, resources=list(resources), session=session, batch=batch)
    if len(activities) > MAX_ACTIVITIES:
        raise ValueError(f"Timetabling supports at most {MAX_ACTIVITIES} activities. Use benchmarks for larger graphs.")
    return dict(valid=True, errors=[], duplicates=duplicates, rows=len(rows), activities=activities,
                courses=len({activity["course"] for activity in activities.values()}),
                students=len({student for _, student in seen}) if mode == "exam" else sum(batches.values()))


def public_dataset(data):
    if not data["valid"]:
        return data
    summary = {key: value for key, value in data.items() if key != "activities"}
    summary["activities"] = [
        {key: value for key, value in activity.items() if key != "groups"}
        for activity in data["activities"].values()
    ]
    return summary


def synthetic(mode, size):
    if mode == "exam":
        return [
            {"course_id": f"C{i+1:03}", "course_name": f"Course {i+1}",
             "student_id": student, "duration": 90}
            for i in range(size)
            for student in (f"S{i:03}", f"S{(i+1)%size:03}", f"P{i:03}")
        ]
    return [
        {"course_id": f"C{i+1:03}", "course_name": f"Subject {i+1}",
         "batch_id": f"B{i%4+1}", "faculty_id": f"F{i%5+1}", "class_size": 32,
         "duration": 100 if i % 5 == 0 else 50, "sessions": 2,
         "room_type": "lab" if i % 5 == 0 else "any"}
        for i in range(size)
    ]



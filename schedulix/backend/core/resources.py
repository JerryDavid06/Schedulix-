"""Import individual scheduling resource tables from CSV or Excel."""
from .data import identifier, integer


def clock_minutes(value, field):
    parts = str(value).strip().split(":")
    if len(parts) not in (2, 3) or (len(parts) == 3 and parts[2] != "00"):
        raise ValueError(f"{field} must use HH:MM")
    hour = integer(parts[0], field, 0, 24)
    minute = integer(parts[1], field, 0, 59)
    if hour == 24 and minute:
        raise ValueError(f"{field} must be at or before 24:00")
    return hour*60+minute


def import_resources(kind, rows):
    if not rows:
        raise ValueError("Resource file contains no rows")
    required = {"rooms": {"id", "capacity"}, "slots": {"id", "day", "start", "end"},
                "faculty": {"faculty_id", "available"}}
    missing = required[kind] - rows[0].keys()
    if missing:
        raise ValueError("Missing resource columns: " + ", ".join(sorted(missing)))
    limits = {"rooms": 100, "slots": 240, "faculty": 500}
    if len(rows) > limits[kind]:
        raise ValueError(f"Resource import allows at most {limits[kind]} rows")
    records, availability, seen = [], {}, set()
    for index, row in enumerate(rows, start=2):
        try:
            key = identifier(row["faculty_id" if kind == "faculty" else "id"], "resource ID")
            if key in seen:
                raise ValueError(f"Duplicate ID {key}")
            seen.add(key)
            availability_cell = str(row.get("available", "")).strip()
            allowed = [identifier(slot, "availability slot ID") for slot in
                       availability_cell.replace(",", "|").split("|") if slot.strip() and availability_cell != "-"]
            if kind == "faculty":
                if allowed:
                    availability[key] = allowed
                elif row["available"].strip() == "-":
                    availability[key] = []
            elif kind == "rooms":
                records.append(dict(id=key, capacity=integer(row["capacity"], "capacity", 1, 100000),
                                    type=identifier(row.get("type") or "lecture", "room type"),
                                    available=allowed or ([] if row.get("available", "").strip() == "-" else None)))
            else:
                records.append(dict(id=key, day=row["day"].strip(),
                                    start=clock_minutes(row["start"], "start"), end=clock_minutes(row["end"], "end")))
        except ValueError as error:
            raise ValueError(f"Resource row {index}: {error}") from error
    return availability if kind == "faculty" else records

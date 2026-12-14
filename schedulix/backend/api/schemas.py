from datetime import date
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator
from backend.core.data import identifier
from backend.core.schedule import WEEKDAYS

Mode = Literal["exam", "class"]
Id = str


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid")


class Slot(Strict):
    id: Id
    day: str
    start: int = Field(ge=0, lt=1440)
    end: int = Field(gt=0, le=1440)


class Room(Strict):
    id: Id
    capacity: int = Field(ge=1, le=100000)
    type: Id = "lecture"
    available: list[Id] | None = Field(default=None, max_length=240)


class Constraints(Strict):
    slots: list[Slot] = Field(min_length=1, max_length=240)
    rooms: list[Room] = Field(min_length=1, max_length=100)
    faculty_availability: dict[Id, list[Id]] = Field(default_factory=dict, max_length=500)
    max_daily: int = Field(default=2, ge=1, le=20)
    node_limit: int = Field(default=50000, ge=1, le=1000000)
    max_colors: int | None = Field(default=None, ge=1, le=500)
    placement_limit: int = Field(default=50000, ge=100, le=200000)
    tie_break: Literal["time", "operations"] = "time"

    @model_validator(mode="after")
    def resources(self):
        slot_ids = {identifier(s.id, "slot ID") for s in self.slots}
        rooms = {identifier(r.id, "room ID") for r in self.rooms}
        if len(slot_ids) != len(self.slots) or len(rooms) != len(self.rooms):
            raise ValueError("Slot and room IDs must be unique")
        starts = {(s.day, s.start) for s in self.slots}
        if len(starts) != len(self.slots):
            raise ValueError("Start times must be unique within each day")
        if any(s.start >= s.end for s in self.slots):
            raise ValueError("Each slot end must be after its start")
        for room in self.rooms:
            identifier(room.type, "room type")
            if room.available is not None and not set(room.available) <= slot_ids:
                raise ValueError(f"Unknown slot in room {room.id} availability")
        for faculty, slots in self.faculty_availability.items():
            identifier(faculty, "faculty ID")
            if not set(slots) <= slot_ids:
                raise ValueError(f"Unknown slot in faculty {faculty} availability")
        return self


def validate_days(mode, slots):
    for slot in slots:
        if mode == "class":
            if slot.day not in WEEKDAYS:
                raise ValueError("Class slots must use full English weekday names")
        else:
            try:
                if date.fromisoformat(slot.day).isoformat() != slot.day:
                    raise ValueError
            except ValueError as error:
                raise ValueError("Examination slots must use dates in YYYY-MM-DD format") from error


class ScheduleRequest(Strict):
    dataset_id: str
    constraints: Constraints


class SyntheticRequest(Strict):
    mode: Mode
    size: int = Field(default=8, ge=1, le=50)


class BenchmarkRequest(Strict):
    density: float = Field(default=.005, ge=0, le=1)
    seed: int = Field(default=42, ge=0, le=2147483647)

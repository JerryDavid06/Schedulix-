import { time } from "./ui";
import type { Slot, TimetableAudience, TimetableRow } from "../types";

const days = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const cellKey = (day: string, start: number) => day + ":" + start;

export function WeeklyTimetable({ rows, slots, audience }: {
  rows: TimetableRow[]; slots?: Slot[]; audience: TimetableAudience;
}) {
  const windows = new Map((slots?.length ? slots : rows).map(slot => [cellKey(slot.day, slot.start), slot.end]));
  const entries = new Map<string, TimetableRow[]>();
  for (const row of rows) {
    const key = row.day;
    const existing = entries.get(key);
    if (existing) existing.push(row);
    else entries.set(key, [row]);
  }
  const starts = [...new Set([...(slots ?? []), ...rows].map(row => row.start))].sort((a, b) => a - b);
  return <>
    <div className="table-wrap weekly-wrap">
      <table className="weekly-grid" aria-label="Weekly class timetable">
        <thead><tr><th scope="col">Time</th>{days.map(day => <th key={day} scope="col">{day}</th>)}</tr></thead>
        <tbody>{starts.map(start => {
          const ends = new Set(days.map(day => windows.get(cellKey(day, start))).filter(end => end !== undefined));
          const [end] = ends;
          return <tr key={start}>
            <th scope="row">{time(start)}{ends.size === 1 && end !== undefined ? " - " + time(end) : ""}</th>
            {days.map(day => {
              const key = cellKey(day, start);
              const activities = (entries.get(day) ?? []).filter(row => row.start <= start && start < row.end);
              const available = windows.has(key);
              return <td key={day} className={activities.length ? "weekly-assigned" : available ? "weekly-free" : "weekly-closed"}>
                {activities.length ? activities.map(row => <div className="weekly-activity" key={row.activity}>
                  <strong>{row.start < start ? "Continued: " : ""}{row.name}</strong>
                  <span>{row.course} · Room {row.room}</span>
                  <span>{audience === "batch" ? "Staff " + row.faculty :
                    audience === "faculty" ? "Batch " + row.batch : row.batch + " · " + row.faculty}</span>
                  <span>{time(row.start)} - {time(row.end)}</span>
                </div>) : <span>{available ? "Free" : "No slot"}</span>}
              </td>;
            })}
          </tr>;
        })}</tbody>
      </table>
    </div>
    <div className="summary-strip">Free = no assignment in this period. No slot = no period configured.</div>
  </>;
}

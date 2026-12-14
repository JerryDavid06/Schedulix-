import { ArrowRight, CalendarDays, Check, GitFork, GraduationCap, Users } from "lucide-react";
import { Button } from "../components/ui";

const days = ["Mon", "Tue", "Wed", "Thu", "Fri"];
const periods = [
  { time: "09:00", classes: ["Algorithms", "", "Operating Systems", "", "Algorithms"] },
  { time: "11:00", classes: ["", "Databases", "", "Networks", ""] },
  { time: "14:00", classes: ["Networks Lab", "", "Databases", "", "Systems Lab"] },
];

export function Landing({ enter, importData }: { enter: () => void; importData: () => void }) {
  return <div className="landing">
    <section className="landing-hero" aria-labelledby="landing-title">
      <div className="landing-copy">
        <p className="landing-kicker"><GraduationCap size={17} aria-hidden="true" /> University timetable planner</p>
        <h1 id="landing-title">Build a timetable<br />that <em>fits.</em></h1>
        <p className="landing-intro">Plan weekly classes and examinations around student conflicts, staff availability and room capacity.</p>
        <div className="button-row landing-actions">
          <Button onClick={enter}>Open workspace <ArrowRight size={17} /></Button>
          <Button variant="outline" onClick={importData}>Import a dataset</Button>
        </div>
      </div>
      <div className="landing-visual">
        <div className="landing-calendar">
          <div className="landing-calendar-head">
            <span className="landing-calendar-icon"><CalendarDays size={20} aria-hidden="true" /></span>
            <div><h2>Weekly timetable</h2><p>Sample student batch</p></div>
          </div>
          <div className="table-wrap landing-table"><table aria-label="Illustrative weekly class timetable">
            <thead><tr><th scope="col">Time</th>{days.map(day => <th key={day} scope="col">{day}</th>)}</tr></thead>
            <tbody>{periods.map(({ time, classes }) => <tr key={time}><th scope="row">{time}</th>
              {classes.map((subject, index) => <td key={days[index]}>
                {subject ? <span className={subject.includes("Lab") ? "landing-course lab" : "landing-course"}>{subject}</span> : <span className="landing-free" aria-label="Free">·</span>}
              </td>)}
            </tr>)}</tbody>
          </table></div>
          <div className="landing-calendar-footer"><Check size={15} aria-hidden="true" /> Student and staff views share the same schedule</div>
        </div>
      </div>
    </section>
    <section className="landing-features" aria-label="Scheduling capabilities">
      <article><CalendarDays aria-hidden="true" size={21} /><div><h2>Classes and exams</h2><p>Use teaching periods or examination dates with your own rooms and constraints.</p></div></article>
      <article><GitFork aria-hidden="true" size={21} /><div><h2>Compare three algorithms</h2><p>Review Welsh–Powell, DSATUR and Backtracking before selecting a schedule.</p></div></article>
      <article><Users aria-hidden="true" size={21} /><div><h2>Student and staff views</h2><p>Share weekly class timetables by batch or staff member and export them to PDF.</p></div></article>
    </section>
  </div>;
}

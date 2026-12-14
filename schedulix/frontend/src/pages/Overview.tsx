import { ArrowRight, CalendarDays, GitFork, GraduationCap, Network, Play, Timer, Users } from "lucide-react";
import { Badge, Button, Panel, millis, number, runDate } from "../components/ui";
import type { Dataset, Graph, History, Schedule } from "../types";
import { GraphView } from "../visuals";

export function Overview({ dataset, graph, run, history, dark, goData, goGenerate, goResults, openRun }:
  { dataset?: Dataset; graph?: Graph; run?: Schedule; history: History[]; dark: boolean;
    goData: () => void; goGenerate: () => void; goResults: () => void; openRun: (id: string) => void }) {
  const active = dataset ?? run;
  const result = run?.results.find(r => r.name === run.recommended);
  const metrics = [
    { icon: GraduationCap, label: "Courses", value: active?.courses },
    { icon: Users, label: "Students", value: active?.students },
    { icon: GitFork, label: "Conflict edges", value: active?.graph.edges },
    { icon: Network, label: "Graph density", value: active ? (active.graph.density * 100).toFixed(1) + "%" : "—" },
  ];
  return <>
    <div className="z-grid">
      <section className="hero">
        <span className="hero-context"><CalendarDays size={15} /> {active?.mode === "class" ? "Weekly class scheduling" : "Examination scheduling"}</span>
        <h1>Scheduling overview</h1>
        <p>Build a conflict graph, compare three colouring algorithms and choose a timetable that meets your constraints.</p>
        <div className="button-row">
          <Button onClick={goGenerate}><Play size={16} /> Generate timetables</Button>
          <Button variant="outline" onClick={goData}>Manage input <ArrowRight size={16} /></Button>
        </div>
        <div className="hero-metrics">{metrics.map(({ icon: Icon, label, value }) =>
          <div key={label}><Icon size={17} /><strong>{typeof value === "string" ? value : number(value)}</strong><span>{label}</span></div>)}</div>
      </section>
      <Panel title="Conflict graph" caption={dataset?.name ?? "Current scheduling input"} className="overview-graph"
        aside={dataset?.synthetic ? <Badge tone="blue">Synthetic</Badge> : undefined}>
        {graph ? <GraphView graph={graph} dark={dark} compact /> : <div className="empty small"><Network size={27} /><p>Load a dataset to inspect its conflicts.</p></div>}
      </Panel>
      <Panel title="Recent executions" caption="Saved timetable experiments" className="overview-history">
        {history.length ? <div className="table-wrap"><table><thead><tr><th>Dataset</th><th>Recommended</th><th>Run time</th><th></th></tr></thead>
          <tbody>{history.slice(0, 5).map(item => <tr key={item.id}><td>{item.dataset_name ?? "Scheduling run"}</td>
            <td>{item.recommended ?? (item.status === "failed" ? "Failed" : "None feasible")}</td><td>{runDate(item.created)}</td>
            <td><Button variant="quiet" disabled={item.status === "failed"} onClick={() => openRun(item.id)} aria-label="Open execution"><ArrowRight size={16} /></Button></td></tr>)}</tbody></table></div>
          : <div className="empty small"><Timer size={25} /><p>Your completed runs will appear here.</p></div>}
      </Panel>
      <Panel title="Latest timetable" caption={run?.dataset_name ?? "Most recent scheduling result"} className="overview-result"
        aside={result ? <Badge tone="green">Feasible</Badge> : undefined}>
        {run ? <div className="result-summary"><h3>{result?.name ?? "No feasible timetable"}</h3><p>{run.reason}</p>
          {result && <div className="inline-metrics"><strong>{result.occupied_slots} slots</strong><span>{millis(result.elapsed_ms)} colouring time</span></div>}
          <Button variant="outline" onClick={goResults}>Inspect results <ArrowRight size={16} /></Button>
        </div> : <div className="empty small"><CalendarDays size={25} /><p>Generate a timetable to see the recommendation.</p></div>}
      </Panel>
    </div>
    <div className="status-grid">
      <div><GitFork size={19} /><div><strong>Input data</strong><span>{dataset ? dataset.name : "No dataset selected"}</span></div></div>
      <div><Timer size={19} /><div><strong>Algorithm runs</strong><span>{run ? run.results.length + " results in latest execution" : "Ready to execute"}</span></div></div>
      <div><CalendarDays size={19} /><div><strong>Timetable validation</strong><span>{run ? run.results.filter(r => r.feasible).length + " feasible alternatives" : "Awaiting generation"}</span></div></div>
    </div>
  </>;
}

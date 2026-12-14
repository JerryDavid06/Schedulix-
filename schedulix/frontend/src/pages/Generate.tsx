import { useMemo, useState } from "react";
import { ArrowRight, CircleCheck, GitBranch, Layers, Play, Timer } from "lucide-react";
import { Badge, Button, Notice, Panel, Tabs, millis, number, time } from "../components/ui";
import { algorithms } from "../types";
import type { Algorithm, Dataset, Graph, JobBase, Run, Schedule, TimetableRow } from "../types";
import { Chart, GraphView, visualPalette } from "../visuals";

export function Timetable({ rows, classMode, small = false }: { rows: TimetableRow[]; classMode: boolean; small?: boolean }) {
  if (!rows.length) return <div className="empty small">No feasible timetable rows for this result.</div>;
  return <div className={"table-wrap " + (small ? "" : "tall")}><table>
    <thead><tr><th>{classMode ? "Weekday" : "Date"}</th><th>Time</th><th>Course</th><th>Room</th>
      {classMode && !small && <><th>Batch</th><th>Faculty</th></>}<th>Seats</th></tr></thead>
    <tbody>{rows.map(r => <tr key={r.activity}><td>{r.day}</td><td className="mono nowrap">{time(r.start)}–{time(r.end)}</td>
      <td><strong>{r.name}</strong><small>{r.activity}</small></td><td>{r.room}</td>
      {classMode && !small && <><td>{r.batch}</td><td>{r.faculty}</td></>}<td>{r.size}</td></tr>)}</tbody></table></div>;
}

const metrics = ["Time slots", "Runtime", "Operations", "Search nodes and pruning"] as const;
const statusLabels: Record<string, string> = {
  optimal: "Proven optimal", heuristic: "Not proven", size_limit: "Best found · size limit",
  search_limit: "Best found · search limit", color_limit_impossible: "Colour cap proven impossible",
};
export const optimality = (r: Run) => r.colors || r.status === "color_limit_impossible"
  ? statusLabels[r.status] ?? r.status : "No colouring found · " + r.status.replaceAll("_", " ");

export function GeneratePage({ dataset, graph, result, job, canRun, run, manage, report, dark }:
  { dataset?: Dataset; graph?: Graph; result?: Schedule; job?: JobBase; canRun: boolean;
    run: () => void; manage: () => void; report: (algorithm?: Algorithm) => void; dark: boolean }) {
  const [algorithm, select] = useState<Algorithm>("Welsh–Powell");
  const [metric, setMetric] = useState<typeof metrics[number]>("Time slots");
  const [step, setStep] = useState(0);
  const selected = result?.results.find(r => r.name === algorithm);
  const traces = useMemo(() => {
    if (!result) return [];
    const names = result.results.map(r => r.name);
    if (metric === "Search nodes and pruning") return [
      { type: "bar", name: "Search nodes", x: names, y: result.results.map(r => r.search_nodes) },
      { type: "bar", name: "Pruned branches", x: names, y: result.results.map(r => r.pruned) },
    ];
    if (metric === "Time slots") return [
      { type: "bar", name: "Graph colours", x: names, y: result.results.map(r => r.slots) },
      { type: "bar", name: "Occupied slots", x: names, y: result.results.map(r => r.occupied_slots) },
    ];
    return [{ type: "bar", name: metric, x: names, y: result.results.map(r => metric === "Runtime" ? r.elapsed_ms : r.operations),
      marker: { color: visualPalette(dark).shades.slice(0, 3) } }];
  }, [result, metric, dark]);
  const active = selected?.trace[Math.min(step, (selected?.trace.length ?? 1) - 1)];
  const traceColors = useMemo(() => {
    const colors: Record<string, number> = {};
    selected?.trace.slice(0, step + 1).forEach(event => {
      if (event.action === "backtrack") delete colors[event.vertex];
      if ((event.action === "assign" || event.action === "incumbent") && event.color != null) colors[event.vertex] = event.color;
    });
    return colors;
  }, [selected, step]);
  const busy = !!job && ["queued", "running"].includes(job.status);
  return <>
    <div className="page-head"><div><h1>Generate &amp; Compare</h1><p>Execute all three algorithms on the same input and compare their validated schedules.</p></div>
      <Button disabled={!canRun || busy} onClick={run}><Play size={16} /> {busy ? "Running algorithms" : "Run all algorithms"}</Button></div>
    <div className="status-grid">
      <div><GitBranch size={19} /><div><strong>Conflict graph</strong><span>{dataset ? dataset.graph.vertices + " activities · " + dataset.graph.edges + " edges" : "No validated dataset"}</span></div></div>
      <div><Layers size={19} /><div><strong>Algorithms</strong><span>Welsh–Powell · DSATUR · Backtracking</span></div></div>
      <div><CircleCheck size={19} /><div><strong>Selection order</strong><span>{dataset?.mode === "class" ? "Feasibility, teaching days, slots, quality, compute" : "Feasibility, slots, quality, compute"}</span></div></div>
    </div>
    {busy && <Notice tone="busy">{job?.stage ?? "Execution queued. The workspace remains available."}</Notice>}
    {!dataset && <Notice>Load or upload a dataset before scheduling. <button className="text-button" onClick={manage}>Open data workspace</button></Notice>}
    {result ? <>
      <div className={"recommendation " + (result.recommended ? "" : "no-result")}>
        <CircleCheck size={27} /><div><strong>{result.recommended ? "Best recommended timetable · " + result.recommended : "No feasible timetable"}</strong>
          <p>{result.reason}</p></div><Button variant="outline" onClick={() => report()}>Open reports <ArrowRight size={16} /></Button>
      </div>
      <div className="algorithm-grid">{result.results.map(r => <Panel key={r.name} title={r.name}
        className={result.recommended === r.name ? "winner" : ""}
        aside={<Badge tone={r.feasible ? "green" : "red"}>{r.feasible ? "Feasible" : "Infeasible"}</Badge>}>
        <div className="panel-body stack">
          <div className="algorithm-metric"><strong>{number(r.occupied_slots)}</strong><span>occupied slots</span></div>
          <dl className="stat-list">{result.mode === "class" && <div><dt>Teaching days</dt><dd>{number(r.occupied_days)}</dd></div>}<div><dt>Graph colours</dt><dd>{number(r.slots)}</dd></div>
            <div><dt>Colouring runtime</dt><dd>{millis(r.elapsed_ms)}</dd></div><div><dt>Operations</dt><dd>{number(r.operations)}</dd></div>
            <div><dt>Colour optimality</dt><dd>{optimality(r)}</dd></div></dl>
          <Button variant={algorithm === r.name ? "primary" : "outline"} onClick={() => { select(r.name); setStep(0); }}>Inspect timetable</Button>
        </div>
      </Panel>)}</div>
      <div className="z-grid">
        <Panel title="Performance comparison" caption="Measurements from this execution.">
          <div className="panel-body compact-body"><Tabs values={metrics} value={metric} onChange={setMetric} label="Comparison metric" /></div>
          <Chart traces={traces} title="Algorithm performance" dark={dark} yTitle={metric === "Runtime" ? "Milliseconds" : undefined} />
        </Panel>
        <Panel title="Algorithm timetable" caption={algorithm} aside={selected && <Badge tone={selected.feasible ? "green" : "red"}>{selected.feasible ? "Feasible" : "Infeasible"}</Badge>}>
          {selected && <><Timetable rows={selected.rows.slice(0, 5)} classMode={result.mode === "class"} small />
            <div className="panel-body compact-body"><Button variant="outline" onClick={() => report(algorithm)}>View all timetable rows <ArrowRight size={16} /></Button></div></>}
        </Panel>
      </div>
      <Panel title="Algorithm comparison" caption="Graph colouring and timetable feasibility are validated separately.">
        <div className="table-wrap"><table><thead><tr><th>Algorithm</th><th>Colouring</th><th>Occupied slots</th><th>Daily peak</th><th>Same-day pairs</th>
          <th>Vertex comparisons</th><th>Colour checks</th><th>Search nodes</th><th>Pruned</th><th>Placement nodes</th></tr></thead>
          <tbody>{result.results.map(r => <tr key={r.name}><td>{r.name}</td><td>{r.coloring_valid ? "Valid" : "Unavailable"}</td>
            <td>{number(r.occupied_slots)}</td><td>{number(r.quality?.daily_peak)}</td><td>{number(r.quality?.same_day_pairs)}</td>
            <td>{number(r.vertex_comparisons)}</td><td>{number(r.color_checks)}</td><td>{number(r.search_nodes)}</td>
            <td>{number(r.pruned)}</td><td>{number(r.placement_nodes)}</td></tr>)}</tbody></table></div>
      </Panel>
      <Panel title="Execution trace" caption="Replay recorded selection, assignment, saturation and search events."
        aside={<Tabs values={algorithms} value={algorithm} onChange={value => { select(value); setStep(0); }} label="Trace algorithm" />}>
        {selected && selected.trace.length > 0 ? <div className="z-grid trace-grid">
          <div className="panel-body stack"><label>Event {step + 1} of {selected.trace.length}<input type="range" min={0} max={selected.trace.length - 1}
            value={step} onChange={e => setStep(Number(e.target.value))} /></label>
            {active && <dl className="stat-list">{Object.entries(active).map(([key, value]) =>
              <div key={key}><dt>{key}</dt><dd>{value == null ? "—" : String(value)}</dd></div>)}</dl>}
            <div className="button-row"><Button variant="outline" disabled={step === 0} onClick={() => setStep(step - 1)}>Previous</Button>
              <Button variant="outline" disabled={step >= selected.trace.length - 1} onClick={() => setStep(step + 1)}>Next</Button></div>
          </div>
          {graph && dataset?.id === result.dataset_id && <GraphView graph={graph} dark={dark} compact colors={traceColors} selected={active?.vertex} />}
        </div> : <div className="empty small">No execution events were recorded.</div>}
      </Panel>
    </> : <Panel title="Ready to compare" caption={dataset?.name}>
      <div className="empty"><Timer size={30} /><p>Run the three algorithms to compare measured performance and check timetable feasibility.</p></div>
    </Panel>}
  </>;
}



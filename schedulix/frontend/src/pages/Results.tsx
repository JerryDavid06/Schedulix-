import { useMemo, useState } from "react";
import { ArrowRight, ChartNoAxesCombined, Download, FlaskConical, ShieldCheck } from "lucide-react";
import { api } from "../api";
import { Badge, Button, Notice, Panel, Tabs, millis, number, runDate } from "../components/ui";
import { algorithms } from "../types";
import type { Algorithm, Benchmark, Complexity, History, JobBase, Schedule, TimetableAudience } from "../types";
import { WeeklyTimetable } from "../components/WeeklyTimetable";
import { Chart } from "../visuals";
import { optimality, Timetable } from "./Generate";

const tabs = ["Timetables", "Validation", "Benchmarks"] as const;
const choices = ["Recommended", ...algorithms] as const;

export function ResultsPage({ initialChoice, result, benchmark, job, history, complexity, start, openBenchmark, dark, generate }:
  { initialChoice: Algorithm | "Recommended"; result?: Schedule; benchmark?: Benchmark; job?: JobBase; history: History[]; complexity: Complexity[];
    start: (density: number, seed: number) => void; openBenchmark: (id: string) => void;
    dark: boolean; generate: () => void }) {
  const [tab, setTab] = useState<typeof tabs[number]>("Timetables");
  const [choice, setChoice] = useState<Algorithm | "Recommended">(initialChoice);
  const [audience, setAudience] = useState<TimetableAudience>("batch");
  const [scope, setScope] = useState("");
  const [density, setDensity] = useState("0.5");
  const [seed, setSeed] = useState("42");
  const [benchmarkMetric, setBenchmarkMetric] = useState<"Runtime" | "Operations">("Runtime");
  const selected = result?.results.find(r => r.name === (choice === "Recommended" ? result.recommended : choice));
  const weekly = result?.mode === "class";
  const rows = selected?.rows ?? [];
  const view = weekly ? audience : "all";
  const identifiers = view === "all" ? [] : [...new Set(rows.map(row => row[view]).filter(Boolean))].sort();
  const scopeId = identifiers.includes(scope) ? scope : identifiers[0];
  const shown = view === "all" ? rows : rows.filter(row => row[view] === scopeId);
  const chart = useMemo(() => {
    if (!benchmark) return [];
    return [...algorithms, "DSATUR (linear scan)"].map(name => {
      const rows = benchmark.results.filter(r => "algorithm" in r && r.algorithm === name);
      return { name, type: "scatter", mode: "lines+markers", x: rows.map(r => r.vertices),
        y: rows.map(r => "algorithm" in r ? benchmarkMetric === "Runtime" ? r.elapsed_ms : r.operations : null) };
    });
  }, [benchmark, benchmarkMetric]);
  const pending = job && (job.status === "running" || job.status === "queued");
  return <>
    <div className="page-head"><div><h1>Results &amp; Reports</h1><p>Review schedules, check feasibility evidence and measure algorithm scalability.</p></div></div>
    <div className="toolbar"><Tabs values={tabs} value={tab} onChange={setTab} label="Reports workspace" /></div>
    {tab === "Timetables" && (result ? <Panel title={result.mode === "class" ? "Weekly class timetable" : "Examination timetable"}
      caption={result.dataset_name} aside={result.synthetic ? <Badge tone="blue">Synthetic</Badge> : undefined}>
      <div className="panel-body report-toolbar">
        <Tabs values={choices} value={choice} onChange={setChoice} label="Timetable to display" />
        {selected?.feasible && <div className="button-row">
          {weekly && view !== "all" && <Button asChild variant="outline">
            <a href={api.export(result.id, choice === "Recommended" ? "recommended" : choice, "pdf")}>
              <Download size={15} /> All weekly timetables (PDF)
            </a>
          </Button>}{["csv", "xlsx", "pdf"].map(fmt =>
          <Button asChild variant="outline" key={fmt}><a href={api.export(result.id, choice === "Recommended" ? "recommended" : choice, fmt, view, scopeId)}>
            <Download size={15} />{fmt === "xlsx" ? "Excel" : fmt.toUpperCase()}</a></Button>)}</div>}
      </div>
      {weekly && selected?.feasible && <div className="panel-body weekly-controls">
        <Tabs values={["batch", "faculty", "all"] as const} value={audience}
          labels={{ batch: "Students", faculty: "Staff", all: "Master timetable" }}
          onChange={value => { setAudience(value); setScope(""); }} label="Timetable audience" />
        {view !== "all" && <label>{view === "batch" ? "Student batch" : "Staff member"}
          <select value={scopeId ?? ""} onChange={event => setScope(event.target.value)}>
            {identifiers.map(id => <option key={id} value={id}>{id}</option>)}
          </select>
        </label>}
      </div>}
      <div className="summary-strip">{selected?.feasible ? <><strong>{selected.name}</strong>
        <span>{shown.length} assigned activities</span>
        {!weekly && <span>{selected.occupied_slots} occupied slots</span>}
        {weekly && <span>{new Set(shown.map(row => row.day)).size} teaching days</span>}</>
        : <span>{selected?.errors[0] ?? result.reason}</span>}</div>
      {weekly && selected?.feasible ? <WeeklyTimetable rows={shown} slots={result.slots ?? rows.map(row => ({ ...row, id: row.slot }))} audience={view} />
        : <Timetable rows={shown} classMode={false} />}
    </Panel> : <Panel title="Timetable reports"><div className="empty"><p>Generate a schedule to review and export timetables.</p>
      <Button onClick={generate}>Open generation <ArrowRight size={16} /></Button></div></Panel>)}
    {tab === "Validation" && (result ? <>
      <Notice tone={result.recommended ? "success" : "error"}>{result.reason}</Notice>
      {result.preflight.length > 0 && <Panel title="Preflight findings"><div className="panel-body"><ul className="list">{result.preflight.map(e => <li key={e}>{e}</li>)}</ul></div></Panel>}
      <div className="algorithm-grid">{result.results.map(r => <Panel key={r.name} title={r.name}
        aside={<Badge tone={r.feasible ? "green" : "red"}>{r.feasible ? "Feasible" : "Infeasible"}</Badge>}>
        <div className="panel-body stack"><dl className="stat-list">
          <div><dt>Graph colouring</dt><dd>{r.coloring_valid ? "Valid" : "Unavailable"}</dd></div>
          <div><dt>Colour optimality</dt><dd>{optimality(r)}</dd></div><div><dt>Colour lower bound</dt><dd>{number(r.lower_bound)}</dd></div>
        </dl>{r.errors.length ? <ul className="list">{r.errors.slice(0, 30).map((e, i) => <li key={i}>{e}</li>)}</ul>
          : <p className="subnote"><ShieldCheck size={16} /> Activity coverage, overlaps, room fit, duration and availability passed validation.</p>}</div>
      </Panel>)}</div>
    </> : <Notice>Generate a schedule to review validation results.</Notice>)}
    {tab === "Benchmarks" && <>
      <div className="z-grid">
        <Panel title="Run scalability experiment" caption="Synthetic graphs at 50, 100, 500, 1,000 and 5,000 vertices."
          aside={<FlaskConical size={20} />}>
          <div className="panel-body stack">
            <div className="form-grid">
              <label>Graph density (%)<input type="number" min={0} max={100} step={0.1} value={density} onChange={e => setDensity(e.target.value)} /></label>
              <label>Random seed<input type="number" min={0} max={2147483647} value={seed} onChange={e => setSeed(e.target.value)} /></label>
            </div>
            <Button disabled={!!pending || !density || Number(density) < 0 || Number(density) > 100 || !seed || !Number.isInteger(Number(seed)) || Number(seed) < 0 || Number(seed) > 2147483647}
              onClick={() => start(Number(density) / 100, Number(seed))}><FlaskConical size={17} /> Run benchmark</Button>
            {pending && <Notice tone="busy">{job?.vertices ? "Testing " + number(job.vertices) + " vertices" + (job.algorithm ? " · " + job.algorithm : "") : "Benchmark queued"}</Notice>}
            <p className="subnote">Runs over the 350,000-edge budget are marked skipped. Exact search reports its proof or cutoff status.</p>
          </div>
        </Panel>
        <Panel title="Benchmark history" caption="Reopen a saved experiment.">
          <div className="panel-body stack">{history.length ? history.map(item => <div className="history-row" key={item.id}>
            <div><strong>{item.density == null ? "Benchmark" : (item.density * 100).toFixed(1) + "% density"}</strong><small>{runDate(item.created)}</small></div>
            <Button variant="outline" disabled={item.status === "failed"} onClick={() => openBenchmark(item.id)}>{item.status === "failed" ? "Failed" : "Open"}</Button>
          </div>) : <p className="subnote">No completed benchmarks yet.</p>}</div>
        </Panel>
      </div>
      {benchmark && <>
        <Panel title="Scalability measurements" caption={(benchmark.density * 100).toFixed(2) + "% density · seed " + benchmark.seed + " · " + benchmark.wall_seconds.toFixed(2) + " s total"}
          aside={<Tabs values={["Runtime", "Operations"] as const} value={benchmarkMetric} onChange={setBenchmarkMetric} label="Scalability metric" />}>
          <Chart traces={chart} title="Measured scalability by algorithm" dark={dark} log xTitle="Vertices"
            yTitle={benchmarkMetric === "Runtime" ? "Milliseconds (log)" : "Operations (log)"} />
          <div className="table-wrap tall"><table><thead><tr><th>Vertices</th><th>Algorithm</th><th>Edges</th><th>Colours</th><th>Runtime</th><th>Operations</th><th>Nodes</th><th>Pruned</th><th>Status</th></tr></thead>
            <tbody>{benchmark.results.map((r, i) => "algorithm" in r ? <tr key={i}>
              <td>{number(r.vertices)}</td><td>{r.algorithm}</td><td>{number(r.edges)}</td><td>{number(r.slots)}</td>
              <td>{millis(r.elapsed_ms)}</td><td>{number(r.operations)}</td><td>{number(r.search_nodes)}</td>
              <td>{number(r.pruned)}</td><td>{r.valid ? r.status.replaceAll("_", " ") : "Invalid"}</td></tr>
              : <tr key={i}><td>{number(r.vertices)}</td><td colSpan={8}>{r.skipped}</td></tr>)}</tbody></table></div>
        </Panel>
        <div className="z-grid">
          <Panel title="10× and 100× challenge" caption="Each ratio uses the 50-vertex run as its baseline.">
            <div className="table-wrap"><table><thead><tr><th>Algorithm</th><th>Scale</th><th>Time ratio</th><th>Operation ratio</th><th>Search status</th></tr></thead>
              <tbody>{benchmark.scale.map(row => <tr key={row.algorithm + row.size_multiple}><td>{row.algorithm}</td><td>{row.size_multiple}×</td>
                <td>{row.runtime_multiple.toFixed(2)}×</td><td>{row.operation_multiple.toFixed(2)}×</td>
                <td>{row.base_status === row.status ? row.status.replaceAll("_", " ") : row.base_status.replaceAll("_", " ") + " → " + row.status.replaceAll("_", " ")}</td></tr>)}</tbody></table></div>
          </Panel>
          <Panel title="DSATUR redesign" caption="Heap updates trade additional memory for fewer vertex comparisons.">
            <div className="table-wrap"><table><thead><tr><th>Vertices</th><th>Heap speedup</th><th>Heap checks</th><th>Scan checks</th><th>Equal colours</th></tr></thead>
              <tbody>{benchmark.redesign.map(row => <tr key={row.vertices}><td>{number(row.vertices)}</td><td>{row.speedup.toFixed(2)}×</td>
                <td>{number(row.heap_comparisons)}</td><td>{number(row.scan_comparisons)}</td><td>{row.same_color_count ? "Yes" : "No"}</td></tr>)}</tbody></table></div>
          </Panel>
        </div>
      </>}
      <Panel title="Theoretical complexity" caption="Auxiliary space excludes the input graph. Timetable placement has its own search budget."
        aside={<ChartNoAxesCombined size={20} />}>
        <div className="table-wrap"><table><thead><tr><th>Algorithm</th><th>Time</th><th>Space</th><th>Basis</th></tr></thead>
          <tbody>{complexity.map(item => <tr key={item.algorithm}><td>{item.algorithm}</td><td className="mono nowrap">{item.time}</td><td className="mono nowrap">{item.space}</td><td>{item.detail}</td></tr>)}</tbody></table></div>
      </Panel>
    </>}
  </>;
}



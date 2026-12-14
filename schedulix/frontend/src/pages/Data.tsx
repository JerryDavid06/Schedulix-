import { useEffect, useMemo, useRef, useState } from "react";
import { api } from "../api";
import { ArrowRight, Check, FileSpreadsheet, GitFork, Plus, Trash2, UploadCloud } from "lucide-react";
import { Badge, Button, Notice, Panel, Tabs, number, time } from "../components/ui";
import type { Constraints, Dataset, Graph, InvalidDataset, Mode, Room, Slot, Vertex } from "../types";
import { Chart, GraphView, visualPalette } from "../visuals";

const weekdays = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const tabs = ["Dataset", "Conflict graph", "Constraints"] as const;
const parseTime = (value: string) => {
  const [h, m] = value.split(":").map(Number);
  return h * 60 + m;
};
const parseAvailability = (text: string) => text.trim().split(/[\s,]+/).filter(Boolean);

export function DataPage({ initialTab, mode, setMode, dataset, graph, settings, setSettings, invalid, busy,
  upload, synthetic, validate, validation, dark, next }:
  { initialTab: typeof tabs[number]; mode: Mode; setMode: (v: Mode) => void; dataset?: Dataset; graph?: Graph; settings?: Constraints;
    setSettings: (v: Constraints) => void; invalid?: InvalidDataset; busy: boolean;
    upload: (file: File) => void; synthetic: (size: number) => void; validate: () => void;
    validation?: { valid: boolean; errors: string[] }; dark: boolean; next: () => void }) {
  const [tab, setTab] = useState<typeof tabs[number]>(initialTab);
  const [size, setSize] = useState(8);
  const [vertex, setVertex] = useState<Vertex>();
  const [graphTab, setGraphTab] = useState<"Network" | "Heatmap">("Network");
  const [resourceNotice, setResourceNotice] = useState<{ error: boolean; message: string }>();
  const [resourceBusy, setResourceBusy] = useState(false);
  const latestSettings = useRef(settings);
  const mounted = useRef(true);
  latestSettings.current = settings;
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  const [fullGraph, setFullGraph] = useState(false);
  const [faculty, setFaculty] = useState("");
  const focused = graph?.vertices.find(v => v.id === vertex?.id);
  const facultyIds = [...new Set(dataset?.activities.map(a => a.faculty).filter(Boolean) ?? [])].sort();
  const heatmap = useMemo(() => {
    if (!graph) return [];
    const vertices = [...graph.vertices].sort((a, b) => b.degree - a.degree).slice(0, 40).map(v => v.id);
    const edges = new Set(graph.edges.flatMap(e => [e.source + "|" + e.target, e.target + "|" + e.source]));
    return [{ type: "heatmap", x: vertices, y: vertices,
      z: vertices.map(a => vertices.map(b => edges.has(a + "|" + b) ? 1 : 0)),
      zmin: 0, zmax: 1, colorscale: [[0, visualPalette(dark).surface], [1, visualPalette(dark).accent]],
      showscale: false, hovertemplate: "%{x} / %{y}: %{z}<extra></extra>" }];
  }, [graph, dark]);
  const neighbors = focused && graph ? graph.edges.flatMap(e => e.source === focused.id ? [e.target] : e.target === focused.id ? [e.source] : []) : [];
  const setSlot = (index: number, patch: Partial<Slot>) => settings && setSettings({
    ...settings, slots: settings.slots.map((s, i) => i === index ? { ...s, ...patch } : s),
  });
  const setRoom = (index: number, patch: Partial<Room>) => settings && setSettings({
    ...settings, rooms: settings.rooms.map((r, i) => i === index ? { ...r, ...patch } : r),
  });
  const template = mode === "exam"
    ? "course_id,student_id,course_name,duration,room_type\nCS101,S001,Algorithms,90,any\nCS102,S001,Databases,90,any\n"
    : "course_id,course_name,batch_id,faculty_id,class_size,duration,sessions,room_type\nCS101,Algorithms,B1,F1,32,50,2,lecture\nCS102,Databases Lab,B1,F2,32,100,1,lab\n";
  async function importTable(kind: "rooms" | "slots" | "faculty", file: File) {
    if (!settings) return;
    setResourceBusy(true); setResourceNotice(undefined);
    try {
      if (kind === "slots") {
        const slots = await api.resources<Slot[]>(kind, file);
        const current = latestSettings.current;
        if (!mounted.current || !current) return;
        const ids = new Set(slots.map(s => s.id));
        setSettings({ ...current, slots,
          rooms: current.rooms.map(r => ({ ...r, available: r.available?.filter(id => ids.has(id)) ?? null })),
          faculty_availability: Object.fromEntries(Object.entries(current.faculty_availability).map(([id, values]) => [id, values.filter(v => ids.has(v))])),
        });
      } else if (kind === "rooms") {
        const rooms = await api.resources<Room[]>(kind, file);
        if (!mounted.current || !latestSettings.current) return;
        setSettings({ ...latestSettings.current, rooms });
      } else {
        const faculty_availability = await api.resources<Record<string, string[]>>(kind, file);
        if (!mounted.current || !latestSettings.current) return;
        setSettings({ ...latestSettings.current, faculty_availability });
      }
      setResourceNotice({ error: false, message: "Resource table imported. Check feasibility before running." });
    } catch (error) {
      if (mounted.current) setResourceNotice({ error: true, message: error instanceof Error ? error.message : "Resource import failed." });
    } finally { if (mounted.current) setResourceBusy(false); }
  }
  const activeFaculty = facultyIds.includes(faculty) ? faculty : facultyIds[0];
  return <>
    <div className="page-head"><div><h1>Data &amp; Constraints</h1><p>Prepare your input, inspect conflicts and define scheduling resources.</p></div>
      <Button disabled={!dataset || busy} onClick={next}>Continue to generation <ArrowRight size={16} /></Button></div>
    <div className="toolbar"><Tabs values={tabs} value={tab} onChange={setTab} label="Data workspace" />
      <Tabs values={["exam", "class"] as const} value={mode} onChange={setMode} label="Scheduling mode"
        labels={{ exam: "Examination", class: "Class" }} /></div>
    {tab === "Dataset" && <>
      <div className="z-grid">
        <Panel title="Import dataset" caption="Upload a UTF-8 CSV or Excel workbook (.xlsx), up to 5 MB.">
          <div className="upload-area"><UploadCloud size={28} /><strong>Choose a scheduling dataset</strong>
            <label className={"button button-primary file-button " + (busy ? "disabled" : "")}>
              Browse files <input aria-label="Upload dataset" type="file" disabled={busy} accept=".csv,.xlsx"
                onChange={e => { const file = e.currentTarget.files?.[0]; if (file) upload(file); e.currentTarget.value = ""; }} />
            </label></div>
          <div className="panel-body compact-body"><Button variant="outline" asChild><a download={"schedulix-" + mode + "-template.csv"}
            href={"data:text/csv;charset=utf-8," + encodeURIComponent(template)}><FileSpreadsheet size={16} /> Download CSV template</a></Button></div>
        </Panel>
        <Panel title="Synthetic dataset" caption="Load reproducible sample input for this scheduling mode.">
          <div className="panel-body stack">
            <label>Number of courses <input type="number" min={1} max={50} value={size} onChange={e => setSize(Number(e.target.value))} /></label>
            <Button variant="outline" disabled={busy || !Number.isInteger(size) || size < 1 || size > 50} onClick={() => synthetic(size)}>Load synthetic data</Button>
            <div className="subnote">{mode === "exam" ? "Required columns: course_id, student_id." : "Required columns: course_id, batch_id, faculty_id, class_size."}
              {mode === "class" && " Use sessions or weekly_minutes to specify the weekly workload."}</div>
          </div>
        </Panel>
      </div>
      {invalid && <Notice tone="error"><strong>Dataset validation failed</strong><ul>{invalid.errors.map(e => <li key={e.row}>Row {e.row}: {e.message}</li>)}</ul></Notice>}
      {dataset && <Panel title="Dataset preview" caption={dataset.name}
        aside={<Badge tone={dataset.synthetic ? "blue" : "green"}>{dataset.synthetic ? "Synthetic" : "Validated"}</Badge>}>
        <div className="summary-strip"><span>{number(dataset.rows)} source rows</span><span>{number(dataset.activities.length)} activities</span>
          <span>{number(dataset.duplicates)} duplicates removed</span><span>Showing up to 50 activities</span></div>
        <div className="table-wrap tall"><table><thead><tr><th>Activity ID</th><th>Course</th>{mode === "class" && <><th>Batch</th><th>Faculty</th></>}
          <th>Duration</th><th>Capacity needed</th><th>Room type</th></tr></thead>
          <tbody>{dataset.activities.slice(0, 50).map(a => <tr key={a.id}><td className="mono">{a.id}</td><td>{a.name}</td>
            {mode === "class" && <><td>{a.batch}</td><td>{a.faculty}</td></>}<td>{a.duration} min</td><td>{a.size}</td><td>{a.room_type}</td></tr>)}</tbody></table></div>
      </Panel>}
    </>}
    {tab === "Conflict graph" && (graph ? <div className="z-grid graph-grid">
      <Panel title="Conflict explorer" caption="Select a vertex to inspect its neighbours."
        aside={<Tabs values={["Network", "Heatmap"] as const} value={graphTab} onChange={setGraphTab} label="Conflict graph display" />}>
        {graphTab === "Network" ? <GraphView graph={graph} dark={dark} full={fullGraph} selected={focused?.id} onSelect={setVertex} />
          : <><Chart traces={heatmap} dark={dark} title="Conflict adjacency heatmap" height={410} />
            <div className="summary-strip">Showing up to 40 highest-degree vertices. Blue cells indicate conflicts.</div></>}
      </Panel>
      <Panel title="Vertex and graph details" caption="Metrics computed from the validated dataset." aside={<GitFork size={19} />}>
        <div className="panel-body stack">
          <dl className="stat-list">{Object.entries({
            Vertices: graph.statistics.vertices, Edges: graph.statistics.edges, "Minimum degree": graph.statistics.min_degree,
            "Maximum degree": graph.statistics.max_degree, "Mean degree": graph.statistics.average_degree.toFixed(2),
            Density: (graph.statistics.density * 100).toFixed(2) + "%", Components: graph.statistics.components.length,
          }).map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
          {graph.vertices.length > 160 && graphTab === "Network" && <Button variant="outline" onClick={() => setFullGraph(!fullGraph)}>{fullGraph ? "Show highest-degree vertices" : "Show full graph"}</Button>}
          <label>Inspect vertex <select value={focused?.id ?? ""} onChange={e => setVertex(graph.vertices.find(v => v.id === e.target.value))}>
            <option value="">Select an activity</option>{[...graph.vertices].sort((a, b) => b.degree - a.degree).map(v =>
              <option value={v.id} key={v.id}>{v.id} · degree {v.degree}</option>)}</select></label>
          {focused && <div><strong>{focused.label}</strong><p className="subnote">{neighbors.length ? neighbors.join(", ") : "No adjacent vertices"}</p></div>}
        </div>
      </Panel>
    </div> : <Notice>Load a dataset to view the conflict graph.</Notice>)}
    {tab === "Constraints" && settings && <>
      <Panel title="Import resource tables" caption="Upload a CSV or Excel file to replace each resource table.">
        <div className="panel-body stack">
          <div className="button-row">{(["slots", "rooms", ...(mode === "class" ? ["faculty"] : [])] as ("slots" | "rooms" | "faculty")[]).map(kind =>
            <label className="button button-outline file-button" key={kind}><UploadCloud size={15} /> Import {kind}
              <input type="file" aria-label={"Import " + kind} accept=".csv,.xlsx" disabled={busy || resourceBusy}
                onChange={e => { const file = e.currentTarget.files?.[0]; if (file) void importTable(kind, file); e.currentTarget.value = ""; }} />
            </label>)}</div>
          <p className="subnote">Slots use id, day, start, end (HH:MM). Rooms use id, capacity, type and available. Faculty uses faculty_id and available. Separate availability slot IDs with |. Leave blank for all slots or use a hyphen for none.</p>
          {resourceNotice && <Notice tone={resourceNotice.error ? "error" : "success"}>{resourceNotice.message}</Notice>}
        </div>
      </Panel>
      <Panel title="Scheduling rules" caption="Set limits for feasibility, exact colouring and tie-breaking.">
        <div className="panel-body form-grid">
          {mode === "exam" && <label>Maximum exams per student per day<input type="number" min={1} max={20} value={settings.max_daily}
            onChange={e => setSettings({ ...settings, max_daily: Number(e.target.value) })} /></label>}
          <label>Exact search nodes<input type="number" min={1} max={1000000} value={settings.node_limit}
            onChange={e => setSettings({ ...settings, node_limit: Number(e.target.value) })} /></label>
          <label>Backtracking colour limit<input type="number" min={1} max={500} placeholder="Automatic" value={settings.max_colors ?? ""}
            onChange={e => setSettings({ ...settings, max_colors: e.target.value ? Number(e.target.value) : null })} /></label>
          <label>Placement search nodes<input type="number" min={100} max={200000} value={settings.placement_limit}
            onChange={e => setSettings({ ...settings, placement_limit: Number(e.target.value) })} /></label>
          <label>First computational tie-break<select value={settings.tie_break}
            onChange={e => setSettings({ ...settings, tie_break: e.target.value === "time" ? "time" : "operations" })}>
            <option value="time">Measured runtime</option><option value="operations">Operation count</option></select></label>
        </div>
      </Panel>
      <div className="z-grid constraints-grid">
        <Panel title="Available time windows" caption="Each activity must fit within a single window."
          aside={<Button variant="outline" onClick={() => {
            const ids = new Set(settings.slots.map(s => s.id));
            let i = settings.slots.length + 1; while (ids.has("S" + i)) i += 1;
            setSettings({ ...settings, slots: [...settings.slots, { id: "S" + i, day: settings.slots.at(-1)?.day ?? (mode === "class" ? "Monday" : ""), start: 1050, end: 1160 }] });
          }}><Plus size={16} /> Add window</Button>}>
          <div className="table-wrap tall"><table className="form-table"><thead><tr><th>Slot ID</th><th>{mode === "exam" ? "Date" : "Day"}</th><th>Start</th><th>End</th><th></th></tr></thead>
            <tbody>{settings.slots.map((s, i) => <tr key={i}><td><input aria-label="Slot ID" value={s.id} onChange={e => setSlot(i, { id: e.target.value })} /></td>
              <td>{mode === "exam" ? <input aria-label="Exam date" type="date" value={s.day} onChange={e => setSlot(i, { day: e.target.value })} />
                : <select aria-label="Weekday" value={s.day} onChange={e => setSlot(i, { day: e.target.value })}>{weekdays.map(d => <option key={d}>{d}</option>)}</select>}</td>
              <td><input aria-label="Start" type="time" value={time(s.start)} onChange={e => e.target.value && setSlot(i, { start: parseTime(e.target.value) })} /></td>
              <td><input aria-label="End" type="time" value={time(s.end)} onChange={e => e.target.value && setSlot(i, { end: parseTime(e.target.value) })} /></td>
              <td><Button aria-label={"Remove slot " + s.id} variant="quiet" onClick={() => setSettings({
                ...settings, slots: settings.slots.filter((_, n) => n !== i),
                rooms: settings.rooms.map(r => ({ ...r, available: r.available?.filter(id => id !== s.id) ?? null })),
                faculty_availability: Object.fromEntries(Object.entries(settings.faculty_availability).map(([id, slots]) => [id, slots.filter(v => v !== s.id)])),
              })}><Trash2 size={16} /></Button></td></tr>)}</tbody></table></div>
        </Panel>
        <Panel title="Rooms" caption="Leave availability unrestricted or enter comma-separated slot IDs."
          aside={<Button variant="outline" onClick={() => {
            const ids = new Set(settings.rooms.map(r => r.id));
            let i = settings.rooms.length + 1; while (ids.has("R" + i)) i += 1;
            setSettings({ ...settings, rooms: [...settings.rooms, { id: "R" + i, capacity: 40, type: "lecture" }] });
          }}><Plus size={16} /> Add room</Button>}>
          <div className="table-wrap tall"><table className="form-table"><thead><tr><th>Room ID</th><th>Capacity</th><th>Type</th><th>Available slots</th><th></th></tr></thead>
            <tbody>{settings.rooms.map((r, i) => <tr key={i}><td><input aria-label="Room ID" value={r.id} onChange={e => setRoom(i, { id: e.target.value })} /></td>
              <td><input aria-label="Room capacity" type="number" min={1} value={r.capacity} onChange={e => setRoom(i, { capacity: Number(e.target.value) })} /></td>
              <td><input aria-label="Room type" value={r.type} onChange={e => setRoom(i, { type: e.target.value })} /></td>
              <td><input key={r.available?.join("|") ?? "all"} aria-label="Room availability" defaultValue={r.available?.join(", ") ?? ""} placeholder="All slots"
                onBlur={e => setRoom(i, { available: e.target.value.trim() ? parseAvailability(e.target.value) : null })} /></td>
              <td><Button aria-label={"Remove room " + r.id} variant="quiet" onClick={() => setSettings({
                ...settings, rooms: settings.rooms.filter((_, n) => n !== i),
              })}><Trash2 size={16} /></Button></td></tr>)}</tbody></table></div>
          {mode === "class" && activeFaculty && <div className="panel-body form-grid">
            <label>Faculty member<select value={activeFaculty} onChange={e => setFaculty(e.target.value)}>{facultyIds.map(id => <option key={id}>{id}</option>)}</select></label>
            <label>Faculty availability<input key={activeFaculty + ":" + settings.faculty_availability[activeFaculty]?.join("|")}
              defaultValue={settings.faculty_availability[activeFaculty]?.join(", ") ?? ""} placeholder="All slots"
              onBlur={e => { const availability = { ...settings.faculty_availability }; if (e.target.value.trim()) availability[activeFaculty] = parseAvailability(e.target.value); else delete availability[activeFaculty]; setSettings({ ...settings, faculty_availability: availability }); }} /></label>
          </div>}
        </Panel>
      </div>
      <div className="status-grid">
        <div><GitFork size={19} /><div><strong>Activities</strong><span>{number(dataset?.activities.length)} in current graph</span></div></div>
        <div><FileSpreadsheet size={19} /><div><strong>Resources</strong><span>{settings.slots.length} windows · {settings.rooms.length} rooms</span></div></div>
        <div><Button variant="outline" disabled={!dataset || busy} onClick={validate}><Check size={16} /> Check feasibility</Button></div>
      </div>
      {validation && <Notice tone={validation.valid ? "success" : "error"}>{validation.valid
        ? "Input passed basic resource checks. Each generated timetable still requires complete validation."
        : <ul>{validation.errors.slice(0, 25).map(e => <li key={e}>{e}</li>)}</ul>}</Notice>}
    </>}
  </>;
}





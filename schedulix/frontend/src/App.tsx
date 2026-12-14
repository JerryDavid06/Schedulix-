import { useEffect, useRef, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { Activity, CalendarDays, Database, GitFork, LayoutDashboard, Moon, Settings, Sun, Workflow } from "lucide-react";
import { api } from "./api";
import { Button, Notice } from "./components/ui";
import { Preferences } from "./components/Preferences";
import type { Density } from "./components/Preferences";
import { Landing } from "./pages/Landing";
import { Overview } from "./pages/Overview";
import { DataPage } from "./pages/Data";
import { GeneratePage } from "./pages/Generate";
import { ResultsPage } from "./pages/Results";
import type { Algorithm, Benchmark, Complexity, Constraints, Dataset, Graph, History, InvalidDataset, JobBase, Mode, Page, Schedule } from "./types";

const navigation = [
  { label: "Overview", icon: LayoutDashboard },
  { label: "Data & Constraints", icon: Database },
  { label: "Generate & Compare", icon: Workflow },
  { label: "Results & Reports", icon: Activity },
] as const;
type Screen = Page | "Home";
const routes = {
  Home: "", Overview: "#overview", "Data & Constraints": "#data",
  "Generate & Compare": "#generate", "Results & Reports": "#results",
} satisfies Record<Screen, string>;
const screen = () => (Object.keys(routes) as Screen[]).find(key => routes[key] === location.hash) ?? "Home";
function preference(key: string, fallback: string) {
  try { return localStorage.getItem("schedulix-" + key) ?? fallback; }
  catch { return fallback; }
}
function remember(key: string, value: string) {
  try { localStorage.setItem("schedulix-" + key, value); }
  catch { /* Preferences can still be used when storage is unavailable. */ }
}
const describe = (error: unknown) => error instanceof Error ? error.message : "The request could not be completed.";
const pending = (job?: JobBase) => job?.status === "queued" || job?.status === "running";

export default function App() {
  const [page, setPage] = useState<Screen>(screen);
  const [settingsKey, setSettingsKey] = useState(0);
  const [defaultMode, setDefaultMode] = useState<Mode>(() => preference("default-mode", "exam") === "class" ? "class" : "exam");
  const [mode, setMode] = useState<Mode>(defaultMode);
  const [dark, setDark] = useState(() => preference("theme", "light") === "dark");
  const [density, setDensity] = useState<Density>(() => preference("density", "comfortable") === "compact" ? "compact" : "comfortable");
  const [lessMotion, setLessMotion] = useState(() => preference("less-motion", "false") === "true");
  const [preferences, setPreferences] = useState(false);
  const [dataset, setDataset] = useState<Dataset>();
  const [graph, setGraph] = useState<Graph>();
  const [invalid, setInvalid] = useState<InvalidDataset>();
  const [settings, setSettings] = useState<Constraints>();
  const [validation, setValidation] = useState<{ valid: boolean; errors: string[] }>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [scheduleJob, setScheduleJob] = useState<JobBase>();
  const [benchmarkJob, setBenchmarkJob] = useState<JobBase>();
  const [reportChoice, setReportChoice] = useState<Algorithm | "Recommended">("Recommended");
  const [schedule, setSchedule] = useState<Schedule>();
  const [benchmark, setBenchmark] = useState<Benchmark>();
  const [scheduleHistory, setScheduleHistory] = useState<History[]>([]);
  const [benchmarkHistory, setBenchmarkHistory] = useState<History[]>([]);
  const [complexity, setComplexity] = useState<Complexity[]>([]);
  const inputVersion = useRef(0);
  const validationVersion = useRef(0);
  const mounted = useRef(true);
  const reducedMotion = useReducedMotion();

  function open(next: Screen, constraints = false) {
    if (screen() !== next) history.pushState(null, "", location.pathname + location.search + routes[next]);
    setSettingsKey(key => constraints ? key + 1 : 0);
    setReportChoice("Recommended");
    setPage(next);
    window.scrollTo({ top: 0 });
  }
  function refresh(kind: JobBase["kind"]) {
    return api.history(kind).then(items => {
      if (mounted.current) (kind === "schedule" ? setScheduleHistory : setBenchmarkHistory)(items);
      return items;
    });
  }
  async function loadDataset(operation: () => Promise<Dataset | InvalidDataset>) {
    const version = ++inputVersion.current;
    setBusy(true); setError(""); setInvalid(undefined); setValidation(undefined);
    validationVersion.current++;
    try {
      const data = await operation();
      if (version !== inputVersion.current) return;
      if (!data.valid) { setInvalid(data); return; }
      setDataset(data); setGraph(undefined);
      const network = await api.graph(data.id);
      if (version === inputVersion.current) setGraph(network);
    } catch (cause) {
      if (version === inputVersion.current) setError(describe(cause));
    } finally {
      if (version === inputVersion.current) setBusy(false);
    }
  }
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? "dark" : "light";
    document.documentElement.dataset.density = density;
    document.documentElement.dataset.motion = lessMotion ? "reduced" : "normal";
    remember("theme", dark ? "dark" : "light");
    remember("density", density);
    remember("less-motion", String(lessMotion));
    remember("default-mode", defaultMode);
  }, [dark, density, lessMotion, defaultMode]);

  useEffect(() => {
    function syncPage() { setPage(screen()); setSettingsKey(0); setReportChoice("Recommended"); }
    window.addEventListener("popstate", syncPage);
    window.addEventListener("hashchange", syncPage);
    return () => {
      window.removeEventListener("popstate", syncPage);
      window.removeEventListener("hashchange", syncPage);
    };
  }, []);

  useEffect(() => {
    let current = true;
    setSettings(undefined);
    void api.defaults(mode).then(value => { if (current) setSettings(value); })
      .catch(cause => { if (current) setError(describe(cause)); });
    return () => { current = false; };
  }, [mode]);

  useEffect(() => {
    mounted.current = true;
    void loadDataset(() => api.synthetic(mode, 8));
    void refresh("schedule").then(async items => {
      const latest = items.find(item => item.status === "completed");
      if (!latest) return;
      const job = await api.job(latest.id);
      if (mounted.current && job.kind === "schedule" && job.status === "completed" && "results" in job) {
        setSchedule(value => value ?? job);
      }
    }).catch(cause => { if (mounted.current) setError(describe(cause)); });
    void refresh("benchmark").catch(cause => { if (mounted.current) setError(describe(cause)); });
    void api.complexity().then(data => { if (mounted.current) setComplexity(data); })
      .catch(cause => { if (mounted.current) setError(describe(cause)); });
    return () => { mounted.current = false; inputVersion.current++; };
  }, []);

  const scheduleId = pending(scheduleJob) ? scheduleJob?.id : undefined;
  const benchmarkId = pending(benchmarkJob) ? benchmarkJob?.id : undefined;
  useEffect(() => {
    const abort = new AbortController();
    const timers: number[] = [];
    for (const id of [scheduleId, benchmarkId]) {
      if (!id) continue;
      const kind = id === scheduleId ? "schedule" : "benchmark";
      let attempts = 0;
      const update = kind === "schedule" ? setScheduleJob : setBenchmarkJob;
      async function poll() {
        if (!id || abort.signal.aborted) return;
        try {
          const job = await api.job(id, abort.signal);
          if (abort.signal.aborted) return;
          attempts = 0;
          update(job);
          if (job.status === "failed") setError(job.message ?? "Execution failed.");
          if (job.status === "completed" && "results" in job) {
            if (job.kind === "schedule") setSchedule(job);
            else setBenchmark(job);
          }
          if (pending(job)) timers.push(window.setTimeout(poll, 450));
          else void refresh(kind).catch(cause => setError(describe(cause)));
        } catch (cause) {
          if (abort.signal.aborted) return;
          if (++attempts < 4) timers.push(window.setTimeout(poll, 900));
          else { update(undefined); setError(describe(cause)); }
        }
      }
      void poll();
    }
    return () => { abort.abort(); timers.forEach(window.clearTimeout); };
  }, [scheduleId, benchmarkId]);

  function selectMode(value: Mode) {
    if (mode === value) return;
    inputVersion.current++;
    validationVersion.current++;
    setSettingsKey(0);
    setMode(value); setDataset(undefined); setGraph(undefined); setInvalid(undefined); setValidation(undefined);
    setBusy(false); setError("");
  }
  async function validate() {
    if (!dataset || !settings) return;
    const version = ++validationVersion.current;
    setBusy(true); setError("");
    try {
      const value = await api.validate(dataset.id, settings);
      if (version === validationVersion.current) setValidation(value);
    } catch (cause) { if (version === validationVersion.current) setError(describe(cause)); }
    finally { if (version === validationVersion.current) setBusy(false); }
  }
  async function generate() {
    if (!dataset || !settings) return;
    setError(""); setBusy(true);
    try { setScheduleJob(await api.schedule(dataset.id, settings)); }
    catch (cause) { setError(describe(cause)); }
    finally { setBusy(false); }
  }
  async function startBenchmark(density: number, seed: number) {
    setError("");
    setBenchmarkJob({ id: "", created: "", kind: "benchmark", status: "queued" });
    try { setBenchmarkJob(await api.benchmark(density, seed)); }
    catch (cause) { setBenchmarkJob(undefined); setError(describe(cause)); }
  }
  async function openHistory(id: string) {
    setError("");
    try {
      const item = await api.job(id);
      if (item.status === "completed" && "results" in item) {
        if (item.kind === "schedule") { setSchedule(item); open("Results & Reports"); }
        else setBenchmark(item);
      }
    } catch (cause) { setError(describe(cause)); }
  }
  const activeSchedule = schedule?.dataset_id === dataset?.id ? schedule : undefined;
  return <div className={"app-shell" + (page === "Home" ? " is-landing" : "")}>
    <header className="topbar">
      <div className="topbar-inner">
        <button type="button" className="brand" onClick={() => open("Home")} aria-label="SCHEDULIX home">
          <span className="brand-mark"><GitFork size={21} /></span><span className="brand-name"><strong>Schedulix</strong><span>Academic scheduling</span></span>
        </button>
        {page !== "Home" && <nav aria-label="Main navigation">{navigation.map(({ label, icon: Icon }) =>
          <button key={label} className={page === label ? "active" : ""} aria-current={page === label ? "page" : undefined} onClick={() => open(label)}>
            <Icon size={15} /><span>{label}</span>
          </button>)}</nav>}
        <div className="header-actions">
          {page !== "Home" && <span className="mode-context"><CalendarDays size={15} />{mode === "exam" ? "Examination" : "Weekly classes"}</span>}
          {page !== "Home" && <>
          <button className="icon-button" aria-label={dark ? "Switch to light theme" : "Switch to dark theme"} onClick={() => setDark(!dark)}>
            {dark ? <Sun size={18} /> : <Moon size={18} />}</button>
          <button className="icon-button" aria-label="Workspace preferences" aria-haspopup="dialog" onClick={() => setPreferences(true)}>
            <Settings size={18} /></button>
          </>}
          {page === "Home" && <Button variant="outline" className="landing-nav-cta" onClick={() => open("Overview")}>Workspace</Button>}
        </div>
      </div>
    </header>
    <main className="workspace">
      {page !== "Home" && error && <Notice tone="error">{error} <button className="text-button" onClick={() => setError("")}>Dismiss</button></Notice>}
      {busy && page !== "Home" && page !== "Generate & Compare" && <Notice tone="busy">Preparing scheduling input…</Notice>}
      <motion.div key={page} className="page-content" initial={reducedMotion || lessMotion ? false : { opacity: 0, y: 5 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: reducedMotion || lessMotion ? 0 : .16 }}>
        {page === "Home" && <Landing enter={() => open("Overview")} importData={() => open("Data & Constraints")} />}
        {page === "Overview" && <Overview dataset={dataset} graph={graph} run={schedule} history={scheduleHistory} dark={dark}
          goData={() => open("Data & Constraints")} goGenerate={() => open("Generate & Compare")} goResults={() => open("Results & Reports")} openRun={openHistory} />}
        {page === "Data & Constraints" && <DataPage key={mode + ":" + settingsKey} initialTab={settingsKey ? "Constraints" : "Dataset"}
          mode={mode} setMode={selectMode} dataset={dataset} graph={graph} settings={settings}
          setSettings={value => { validationVersion.current++; setBusy(false); setSettings(value); setValidation(undefined); }}
          invalid={invalid} busy={busy} upload={file => void loadDataset(() => api.upload(mode, file))}
          synthetic={size => void loadDataset(() => api.synthetic(mode, size))} validate={validate} validation={validation}
          dark={dark} next={() => open("Generate & Compare")} />}
        {page === "Generate & Compare" && <GeneratePage key={activeSchedule?.id ?? dataset?.id ?? "generate"}
          dataset={dataset} graph={graph} result={activeSchedule} job={scheduleJob} canRun={!!dataset && !!settings && !busy}
          run={generate} manage={() => open("Data & Constraints")} report={algorithm => { open("Results & Reports"); if (algorithm) setReportChoice(algorithm); }} dark={dark} />}
        {page === "Results & Reports" && <ResultsPage initialChoice={reportChoice} result={schedule} benchmark={benchmark} job={benchmarkJob} history={benchmarkHistory}
          complexity={complexity} start={startBenchmark} openBenchmark={openHistory} dark={dark} generate={() => open("Generate & Compare")} />}
      </motion.div>
    </main>
    <Preferences open={preferences} onClose={() => setPreferences(false)} dark={dark} setDark={setDark}
      density={density} setDensity={setDensity} lessMotion={lessMotion} setLessMotion={setLessMotion}
      defaultMode={defaultMode} setDefaultMode={setDefaultMode}
      openConstraints={() => { setPreferences(false); open("Data & Constraints", true); }} />
    <footer className="footer"><span>SCHEDULIX</span><span>Graph-based timetable optimisation</span></footer>
  </div>;
}



import type { Benchmark, Complexity, Constraints, Dataset, Graph, History, InvalidDataset, JobBase, Mode, Schedule, TimetableAudience } from "./types";

export async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch("/api" + path, init);
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    const detail = body?.detail;
    throw new Error(Array.isArray(detail)
      ? detail.map((item) => item.msg).join(" · ")
      : detail || ("Request failed (" + response.status + ")"));
  }
  return body as T;
}
const json = (body: unknown): RequestInit => ({
  method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
});
export const api = {
  defaults: (mode: Mode) => request<Constraints>("/constraints/defaults?mode=" + mode),
  synthetic: (mode: Mode, size: number) => request<Dataset | InvalidDataset>("/datasets/synthetic", json({ mode, size })),
  upload: (mode: Mode, file: File) => {
    const form = new FormData(); form.set("file", file);
    return request<Dataset | InvalidDataset>("/datasets/upload?mode=" + mode, { method: "POST", body: form });
  },
  resources: <T,>(kind: "slots" | "rooms" | "faculty", file: File) => {
    const form = new FormData(); form.set("file", file);
    return request<T>("/constraints/import?kind=" + kind, { method: "POST", body: form });
  },
  graph: (id: string) => request<Graph>("/graph/visualisation?dataset_id=" + encodeURIComponent(id)),
  validate: (id: string, constraints: Constraints) =>
    request<{ valid: boolean; errors: string[] }>("/constraints/validate", json({ dataset_id: id, constraints })),
  schedule: (id: string, constraints: Constraints) =>
    request<JobBase>("/algorithms/execute-all", json({ dataset_id: id, constraints })),
  benchmark: (density: number, seed: number) => request<JobBase>("/benchmark/run", json({ density, seed })),
  job: (id: string, signal?: AbortSignal) => request<JobBase | Schedule | Benchmark>("/jobs/" + encodeURIComponent(id), { signal }),
  history: (kind: JobBase["kind"]) => request<History[]>("/history?kind=" + kind),
  complexity: () => request<Complexity[]>("/analysis/complexity"),
  export: (job: string, algorithm: string, format: string, audience: TimetableAudience = "all", scopeId?: string) => {
    const params = new URLSearchParams({ job_id: job, algorithm, format, audience });
    if (audience !== "all" && scopeId) params.set("scope_id", scopeId);
    return "/api/reports/export?" + params.toString();
  },
};



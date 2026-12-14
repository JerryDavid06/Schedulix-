export type Mode = "exam" | "class";
export type Algorithm = "Welsh–Powell" | "DSATUR" | "Backtracking";
export const algorithms: Algorithm[] = ["Welsh–Powell", "DSATUR", "Backtracking"];
export type Page = "Overview" | "Data & Constraints" | "Generate & Compare" | "Results & Reports";

export interface Stats {
  vertices: number; edges: number; density: number; min_degree: number; max_degree: number;
  average_degree: number; components: number[]; degrees: Record<string, number>;
}
export interface Vertex { id: string; label: string; degree: number }
export interface Graph {
  vertices: Vertex[];
  edges: { source: string; target: string }[];
  statistics: Stats;
}
export interface Activity {
  id: string; course: string; name: string; duration: number; size: number;
  room_type: string; faculty: string; resources: string[]; session?: number; batch?: string;
}
export interface Dataset {
  valid: true; id: string; name: string; mode: Mode; synthetic: boolean;
  rows: number; activities: Activity[]; students: number; courses: number;
  duplicates: number; graph: Stats; errors: [];
}
export interface InvalidDataset {
  valid: false; errors: { row: number; message: string }[]; duplicates: number;
}
export interface Slot { id: string; day: string; start: number; end: number }
export interface Room { id: string; capacity: number; type: string; available?: string[] | null }
export interface Constraints {
  slots: Slot[]; rooms: Room[]; faculty_availability: Record<string, string[]>;
  max_daily: number; node_limit: number; max_colors: number | null;
  placement_limit: number; tie_break: "time" | "operations";
}
export type TimetableAudience = "all" | "batch" | "faculty";
export interface TimetableRow {
  activity: string; course: string; name: string; faculty: string; batch: string; size: number;
  slot: string; day: string; start: number; end: number; color: number; room: string;
}
export interface Metric {
  slots: number | null; elapsed_ms: number; status: string; lower_bound: number | null; operations: number;
  vertex_comparisons: number; color_checks: number; assignments: number; saturation_updates: number;
  search_nodes: number; pruned: number;
}
export interface Trace { action: string; vertex: string; color?: number | null; saturation?: number; limit?: number }
export interface Run extends Metric {
  name: Algorithm; feasible: boolean; coloring_valid: boolean; errors: string[];
  rows: TimetableRow[]; colors: Record<string, number> | null; trace: Trace[]; vertex_order?: string[];
  occupied_days?: number | null; occupied_slots: number | null; placement_nodes: number;
  quality: { daily_peak: number; same_day_pairs: number } | null;
}
export interface JobBase {
  id: string; created: string; status: "queued" | "running" | "completed" | "failed";
  kind: "schedule" | "benchmark"; message?: string; stage?: string;
  current?: number; total?: number; vertices?: number; algorithm?: string;
}
export interface Schedule extends JobBase {
  kind: "schedule"; status: "completed"; mode: Mode; dataset_id: string; dataset_name: string;
  courses: number; students: number; graph: Stats; synthetic: boolean;
  slots?: Slot[]; results: Run[]; recommended: Algorithm | null; reason: string; preflight: string[];
}
export interface Benchmark extends JobBase {
  kind: "benchmark"; status: "completed"; density: number; seed: number; wall_seconds: number;
  results: ((Metric & { algorithm: string; vertices: number; edges: number; valid: boolean; skipped?: never })
    | { vertices: number; skipped: string })[];
  scale: { algorithm: string; size_multiple: number; runtime_multiple: number; operation_multiple: number; base_status: string; status: string }[];
  redesign: { vertices: number; speedup: number; heap_comparisons: number; scan_comparisons: number; same_color_count: boolean }[];
}
export interface History {
  id: string; status: "completed" | "failed"; created: string; mode?: Mode;
  dataset_name?: string; recommended?: Algorithm; density?: number;
}
export interface Complexity { algorithm: string; time: string; space: string; detail: string }


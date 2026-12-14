import { useEffect, useMemo, useRef, useState } from "react";
import type { Graph, Vertex } from "./types";
import { Badge, number } from "./components/ui";

const light = { accent: "#943e2a", grid: "#e9d8c8", text: "#675249", ink: "#32221b", surface: "#fffbf6", edge: "#ad8b78",
  shades: ["#943e2a", "#32604a", "#825275", "#a16828", "#59764a", "#b45266", "#795c4b", "#9a7b33"] };
const night = { accent: "#a1f0cb", grid: "#516158", text: "#ced9d2", ink: "#f4f8f5", surface: "#202723", edge: "#91aa9c",
  shades: ["#a1f0cb", "#f3c57c", "#e4a6bd", "#e19471", "#d1e394", "#e9aa98", "#c8bba9", "#d2ac80"] };
export const visualPalette = (dark: boolean) => dark ? night : light;
export function GraphView({ graph, colors, compact = false, full = false, dark = false, selected, onSelect }:
  { graph: Graph; colors?: Record<string, number> | null; compact?: boolean; full?: boolean; dark?: boolean;
    selected?: string; onSelect?: (vertex: Vertex) => void }) {
  const theme = visualPalette(dark);
  const element = useRef<HTMLDivElement>(null);
  const instance = useRef<import("cytoscape").Core | null>(null);
  const selectRef = useRef(onSelect);
  const appearance = useRef({ selected, colors });
  appearance.current = { selected, colors };
  selectRef.current = onSelect;
  const [error, setError] = useState("");
  const preview = useMemo(() => {
    const limit = full ? graph.vertices.length : compact ? 24 : 160;
    const vertices = [...graph.vertices].sort((a, b) => b.degree - a.degree || a.id.localeCompare(b.id)).slice(0, limit);
    const ids = new Set(vertices.map(v => v.id));
    const edges = graph.edges.filter(e => ids.has(e.source) && ids.has(e.target));
    return { vertices, edges };
  }, [graph, compact, full]);
  function applyAppearance(cy: import("cytoscape").Core) {
    const { selected: focus, colors: palette } = appearance.current;
    cy.batch(() => {
      const all = cy.elements();
      all.removeClass("muted focus");
      cy.nodes().forEach(node => {
        const shade = palette?.[node.id()];
        node.data("shade", shade === undefined ? theme.accent : theme.shades[shade % theme.shades.length]);
      });
      if (!focus) return;
      const node = cy.getElementById(focus);
      if (node.length) {
        const neighborhood = node.closedNeighborhood();
        all.difference(neighborhood).addClass("muted");
        neighborhood.addClass("focus");
      }
    });
  }
  useEffect(() => {
    let cancelled = false;
    void import("cytoscape").then(({ default: cytoscape }) => {
      if (cancelled || !element.current) return;
      const cy = cytoscape({
        container: element.current,
        elements: [
          ...preview.vertices.map(v => ({
            data: { ...v, label: v.id.length > 22 ? v.id.slice(0, 20) + "…" : v.id,
              shade: theme.accent,
              size: 15 + Math.min(v.degree, 16) },
          })),
          ...preview.edges.map((edge, i) => ({ data: { id: "edge:" + i, ...edge } })),
        ],
        style: [
          { selector: "node", style: { "background-color": "data(shade)", width: "data(size)", height: "data(size)",
            label: preview.vertices.length > 45 ? "" : "data(label)", color: theme.ink,
            "font-size": 9, "font-weight": 600, "text-valign": "bottom", "text-margin-y": 5,
            "border-color": theme.surface, "border-width": 1.5 } },
          { selector: "edge", style: { width: 1.25, "line-color": theme.edge, opacity: .65 } },
          { selector: ".muted", style: { opacity: .2 } },
          { selector: ".focus", style: { opacity: 1, "line-color": theme.accent, "border-width": 3 } },
        ],
        layout: preview.vertices.length > 75
          ? { name: "circle", animate: false, padding: 35 }
          : { name: "cose", animate: false, randomize: true, padding: compact ? 30 : 45 },
        minZoom: .16, maxZoom: 4, wheelSensitivity: .2,
      });
      instance.current = cy;
      applyAppearance(cy);
      cy.on("tap", "node", event => {
        const id = event.target.id();
        const v = graph.vertices.find(item => item.id === id);
        if (v) selectRef.current?.(v);
      });
      const resize = new ResizeObserver(() => cy.resize());
      resize.observe(element.current);
      const dispose = () => { resize.disconnect(); cy.destroy(); };
      if (cancelled) dispose();
      else cleanup = dispose;
    }).catch(() => { if (!cancelled) setError("The interactive graph could not load."); });
    let cleanup: (() => void) | undefined;
    return () => { cancelled = true; cleanup?.(); instance.current = null; };
  }, [preview, compact, dark, graph]);
  useEffect(() => {
    if (instance.current) applyAppearance(instance.current);
  }, [selected, colors]);
  return <div className={"graph-wrap " + (compact ? "compact" : "")}>
    <div className="graph-canvas" ref={element} aria-label="Interactive course conflict graph" />
    {error && <p className="graph-error">{error}</p>}
    <div className="graph-footer">
      <span>{number(preview.vertices.length)} of {number(graph.vertices.length)} vertices · {number(preview.edges.length)} visible edges</span>
      <button className="text-button" onClick={() => instance.current?.fit(undefined, 32)}>Fit view</button>
    </div>
  </div>;
}

type PlotTrace = Record<string, unknown>;
export function Chart({ traces, title, xTitle, yTitle, dark, height = 290, log = false }:
  { traces: PlotTrace[]; title: string; xTitle?: string; yTitle?: string; dark: boolean; height?: number; log?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    let mounted = true;
    let clean: (() => void) | undefined;
    void import("plotly.js-dist-min").then(({ default: Plotly }) => {
      const element = ref.current;
      if (!mounted || !element) return;
      const theme = visualPalette(dark);
      void Plotly.react(element, traces, {
        height, margin: { l: 63, r: 25, t: 17, b: xTitle ? 55 : 38 },
        paper_bgcolor: "transparent", plot_bgcolor: "transparent",
        colorway: theme.shades, font: { family: "Inter, Segoe UI, sans-serif", color: theme.text, size: 11 },
        xaxis: { title: { text: xTitle }, gridcolor: theme.grid, automargin: true },
        yaxis: { title: { text: yTitle }, gridcolor: theme.grid, type: log ? "log" : "linear", automargin: true },
        legend: { orientation: "h", y: -.23 }, hovermode: "closest",
      }, { responsive: true, displaylogo: false }).catch(() => { if (mounted) setError(true); });
      clean = () => Plotly.purge(element);
    }).catch(() => { if (mounted) setError(true); });
    return () => { mounted = false; clean?.(); };
  }, [traces, height, dark, xTitle, yTitle, log]);
  return <div aria-label={title}>
    <div ref={ref} style={{ minHeight: height }} />
    {error && <Badge tone="red">The chart could not load</Badge>}
  </div>;
}



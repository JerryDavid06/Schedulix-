import { Slot } from "@radix-ui/react-slot";
import { AlertCircle, Check, LoaderCircle } from "lucide-react";
import type { ButtonHTMLAttributes, ReactNode } from "react";

export function Button({ asChild, variant = "primary", className = "", ...props }:
  ButtonHTMLAttributes<HTMLButtonElement> & { asChild?: boolean; variant?: "primary" | "outline" | "quiet"; children?: ReactNode }) {
  const Component = asChild ? Slot : "button";
  return <Component className={"button button-" + variant + " " + className} {...props} />;
}

export function Panel({ title, caption, aside, children, className = "" }:
  { title: string; caption?: string; aside?: ReactNode; children: ReactNode; className?: string }) {
  return <section className={"panel " + className}>
    <div className="panel-header"><div><h2>{title}</h2>{caption && <p>{caption}</p>}</div>{aside}</div>
    {children}
  </section>;
}

export function Badge({ children, tone = "neutral" }: { children: ReactNode; tone?: "neutral" | "blue" | "green" | "red" }) {
  return <span className={"badge " + tone}>{children}</span>;
}

export function Notice({ children, tone = "info" }: { children: ReactNode; tone?: "info" | "success" | "error" | "busy" }) {
  const Icon = tone === "success" ? Check : tone === "busy" ? LoaderCircle : AlertCircle;
  return <div className={"notice " + tone} role={tone === "error" ? "alert" : "status"}>
    <Icon size={17} className={tone === "busy" ? "spin" : ""} /><div>{children}</div>
  </div>;
}

export function Tabs<T extends string>({ values, value, onChange, label, labels }: {
  values: readonly T[]; value: T; onChange: (value: T) => void; label: string; labels?: Partial<Record<T, string>>;
}) {
  return <div className="tabs" role="group" aria-label={label}>
    {values.map((item) => <button key={item} aria-pressed={item === value}
      className={item === value ? "selected" : ""} onClick={() => onChange(item)}>{labels?.[item] ?? item}</button>)}
  </div>;
}

export const number = (value?: number | null) => value == null ? "—" : new Intl.NumberFormat().format(value);
export const time = (minutes: number) => [Math.floor(minutes / 60), minutes % 60].map((n) => String(n).padStart(2, "0")).join(":");
export const millis = (ms: number) => ms.toFixed(ms < 1 ? 3 : 2) + " ms";
export const runDate = (value: string) => new Date(value.replace(" ", "T") + "Z").toLocaleString([], {
  month: "short", day: "numeric", hour: "2-digit", minute: "2-digit",
});

import { useEffect, useRef } from "react";
import { ArrowRight, X } from "lucide-react";
import { Button } from "./ui";
import type { Mode } from "../types";

export type Density = "comfortable" | "compact";
export function Preferences({ open, onClose, dark, setDark, density, setDensity, lessMotion, setLessMotion,
  defaultMode, setDefaultMode, openConstraints }: {
  open: boolean; onClose: () => void; dark: boolean; setDark: (dark: boolean) => void;
  density: Density; setDensity: (density: Density) => void; lessMotion: boolean; setLessMotion: (value: boolean) => void;
  defaultMode: Mode; setDefaultMode: (mode: Mode) => void; openConstraints: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const node = dialog.current;
    if (open && node && !node.open) node.showModal();
    if (!open && node?.open) node.close();
  }, [open]);

  return <dialog ref={dialog} onClose={onClose} className="preferences" aria-labelledby="preferences-title">
    <div className="preferences-head">
      <div><h2 id="preferences-title">Workspace preferences</h2><p>Customise how SCHEDULIX opens and displays data.</p></div>
      <button type="button" className="icon-button" aria-label="Close preferences" onClick={onClose}><X size={19} /></button>
    </div>
    <div className="preferences-fields">
      <label>Appearance<select value={dark ? "dark" : "light"} onChange={event => setDark(event.target.value === "dark")}>
        <option value="light">Light</option><option value="dark">Dark</option>
      </select></label>
      <label>Table spacing<select value={density} onChange={event => setDensity(event.target.value === "compact" ? "compact" : "comfortable")}>
        <option value="comfortable">Comfortable</option><option value="compact">Compact</option>
      </select></label>
      <label>Default scheduling mode<select value={defaultMode} onChange={event => setDefaultMode(event.target.value === "class" ? "class" : "exam")}>
        <option value="exam">Examination</option><option value="class">Weekly classes</option>
      </select><small>Applies the next time you open the app.</small></label>
      <label className="preferences-check"><input type="checkbox" checked={lessMotion}
        onChange={event => setLessMotion(event.target.checked)} /> Reduce interface motion</label>
    </div>
    <div className="preferences-actions">
      <Button variant="outline" onClick={openConstraints}>Scheduling constraints <ArrowRight size={16} /></Button>
      <Button onClick={onClose}>Done</Button>
    </div>
  </dialog>;
}

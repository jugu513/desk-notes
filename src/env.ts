import { getCurrentWindow } from "@tauri-apps/api/window";

export const isTauri = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

export type ViewName = "note" | "manager" | "settings" | "countdown" | "quick";

export interface RouteInfo {
  view: ViewName;
  id: string;
  label: string;
}

export function getRoute(): RouteInfo {
  if (isTauri) {
    const label = getCurrentWindow().label;
    if (label.startsWith("note-")) return { view: "note", id: label.slice(5), label };
    if (label.startsWith("countdown-")) return { view: "countdown", id: label.slice(10), label };
    if (label === "quick") return { view: "quick", id: "", label };
    if (label === "settings") return { view: "settings", id: "", label };
    return { view: "manager", id: "", label };
  }
  const p = new URLSearchParams(location.search);
  const view = (p.get("view") as ViewName) || "manager";
  const id = p.get("id") || "";
  const label = view === "note" ? `note-${id}` : view === "countdown" ? `countdown-${id}` : view;
  return { view, id, label };
}

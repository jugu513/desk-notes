import { currentMonitor as tauriCurrentMonitor, getCurrentWindow } from "@tauri-apps/api/window";
import { LogicalSize, PhysicalPosition, PhysicalSize } from "@tauri-apps/api/dpi";
import { invoke } from "@tauri-apps/api/core";
import { isTauri } from "./env";
import type { WindowState } from "./types";

export type ResizeDir = "East" | "North" | "NorthEast" | "NorthWest" | "South" | "SouthEast" | "SouthWest" | "West";

export async function windowReady(label: string): Promise<void> {
  if (isTauri) await invoke("window_ready", { label });
}

export async function startResize(dir: ResizeDir): Promise<void> {
  if (!isTauri) return;
  try {
    await getCurrentWindow().startResizeDragging(dir);
  } catch (e) {
    console.warn("resize failed", e);
  }
}

export async function onCloseRequested(handler: () => void | Promise<void>): Promise<void> {
  if (!isTauri) return;
  await getCurrentWindow().onCloseRequested(async (event) => {
    event.preventDefault();
    await handler();
  });
}

export async function onMoved(cb: () => void): Promise<void> {
  if (!isTauri) return;
  await getCurrentWindow().onMoved(() => cb());
}

export async function onResized(cb: () => void): Promise<void> {
  if (!isTauri) return;
  await getCurrentWindow().onResized(() => cb());
}

export interface WinRect {
  x: number;
  y: number;
  w: number;
  h: number;
  monitor: string;
  scale: number;
}

export async function currentRect(): Promise<WinRect | null> {
  if (!isTauri) return null;
  try {
    const win = getCurrentWindow();
    const pos = await win.outerPosition();
    const size = await win.innerSize();
    const mon = await tauriCurrentMonitor();
    return {
      x: pos.x,
      y: pos.y,
      w: size.width,
      h: size.height,
      monitor: mon?.name || "",
      scale: mon?.scaleFactor || 1,
    };
  } catch {
    return null;
  }
}

export async function currentMonitorInfo(): Promise<{ name: string; x: number; y: number; w: number; h: number; scale: number } | null> {
  if (!isTauri) return null;
  try {
    const mon = await tauriCurrentMonitor();
    if (!mon) return null;
    return { name: mon.name || "", x: mon.position.x, y: mon.position.y, w: mon.size.width, h: mon.size.height, scale: mon.scaleFactor };
  } catch {
    return null;
  }
}

export async function setPhysicalSize(w: number, h: number): Promise<void> {
  if (!isTauri) return;
  try {
    await getCurrentWindow().setSize(new PhysicalSize(Math.round(w), Math.round(h)));
  } catch (e) {
    console.warn("set size failed", e);
  }
}

export async function setPhysicalPos(x: number, y: number): Promise<void> {
  if (!isTauri) return;
  try {
    await getCurrentWindow().setPosition(new PhysicalPosition(Math.round(x), Math.round(y)));
  } catch (e) {
    console.warn("set pos failed", e);
  }
}

export async function setLogicalSize(w: number, h: number): Promise<void> {
  if (!isTauri) return;
  try {
    await getCurrentWindow().setSize(new LogicalSize(Math.round(w), Math.round(h)));
  } catch (e) {
    console.warn("set size failed", e);
  }
}

export function toWindowState(r: WinRect, extra?: Partial<WindowState>): WindowState {
  return {
    x: Math.round(r.x),
    y: Math.round(r.y),
    w: Math.round(r.w),
    h: Math.round(r.h),
    monitor: r.monitor,
    scale: r.scale,
    ...extra,
  };
}

export async function focusWindow(): Promise<void> {
  if (!isTauri) return;
  try {
    await getCurrentWindow().setFocus();
  } catch {
    /* ignore */
  }
}

import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { isTauri } from "./env";
import { mockInvoke, mockListen } from "./mock";
import type * as T from "./types";

export async function call<Res>(cmd: string, args?: Record<string, unknown>): Promise<Res> {
  if (isTauri) return invoke<Res>(cmd, args as Record<string, unknown>);
  return mockInvoke(cmd, args || {}) as Promise<Res>;
}

export function onEvent(name: string, cb: (payload: any) => void): Promise<UnlistenFn | (() => void)> {
  if (isTauri) return listen(name, (e) => cb(e.payload));
  return Promise.resolve(mockListen(name, cb));
}

function mockOpen(url: string, name: string, features: string): void {
  if (localStorage.getItem("notestick-mock-no-popup") === "1") return;
  window.open(url, name, features);
}

export const api = {
  bootstrap: () => call<T.Bootstrap>("bootstrap"),
  listNotes: () => call<T.NoteListItem[]>("list_notes"),
  searchNotes: (query: string, tag?: string) => call<T.NoteListItem[]>("search_notes", { query, tag: tag || null }),
  getNote: (id: string) => call<T.NoteDto>("get_note", { id }),
  async createNote(opts: { content?: string; color?: string; template?: string } = {}): Promise<T.NoteDto> {
    const dto = await call<T.NoteDto>("create_note", {
      content: opts.content ?? null,
      color: opts.color ?? null,
      template: opts.template ?? null,
    });
    if (!isTauri) {
      mockOpen(`/?view=note&id=${encodeURIComponent(dto.id)}`, `note-${dto.id}`, "width=320,height=380");
    }
    return dto;
  },
  saveNote: (id: string, content: string) => call<T.NoteDto>("save_note", { id, content }),
  updateNoteMeta: (id: string, patch: T.NoteMetaPatch) => call<T.NoteDto>("update_note_meta", { id, patch }),
  setNoteWindowState: (id: string, winState: T.WindowState) => call<void>("set_note_window_state", { id, winState }),
  hideNote: (id: string) => call<void>("hide_note", { id }),
  async openNote(id: string): Promise<void> {
    if (!isTauri) {
      mockOpen(`/?view=note&id=${encodeURIComponent(id)}`, `note-${id}`, "width=320,height=380");
      return;
    }
    await call<void>("open_note", { id });
  },
  showAllNotes: () => call<void>("show_all_notes"),
  hideAllNotes: () => call<void>("hide_all_notes"),
  toggleAllNotes: () => call<boolean>("toggle_all_notes"),
  deleteNote: (id: string, permanent = false) => call<void>("delete_note", { id, permanent }),
  renameNote: (id: string, newName: string) => call<T.NoteDto>("rename_note", { id, newName }),
  takeManagerTab: () => call<string | null>("take_manager_tab"),
  getSettings: () => call<T.Settings>("get_settings"),
  saveSettings: (settings: T.Settings) => call<T.Settings>("save_settings", { settings }),
  getHotkeyErrors: () => call<string[]>("get_hotkey_errors"),
  setDataDir: (dir: string) => call<T.Settings>("set_data_dir", { dir }),
  setLock: (enabled: boolean, password?: string) => call<T.Settings>("set_lock", { enabled, password: password ?? null }),
  unlock: (password: string) => call<boolean>("unlock", { password }),
  lockNow: () => call<void>("lock_now"),
  listCountdowns: () => call<T.CountdownDto[]>("list_countdowns"),
  saveCountdown: (input: T.CountdownInput) => call<T.CountdownDto>("save_countdown", { input }),
  deleteCountdown: (id: string) => call<void>("delete_countdown", { id }),
  quickClose: () => call<void>("quick_close"),
  quickSave: (content: string) => call<T.NoteDto>("quick_save", { content }),
  listNoteHistory: (id: string) => call<T.HistoryItem[]>("list_note_history", { id }),
  restoreNoteHistory: (id: string, at: string) => call<T.NoteDto>("restore_note_history", { id, at }),
  aiOrganizeNote: (id: string, mode: "summary" | "todos") => call<string>("ai_organize_note", { id, mode }),
  aiPlanNote: (id: string, instruction: string) => call<T.AiPlan>("ai_plan_note", { id, instruction }),
  aiApplyNote: (id: string, instruction: string, plan: T.AiPlan) =>
    call<T.AiApplyResult>("ai_apply_note", { id, instruction, plan }),
  aiQuickNote: (id: string) => call<T.AiApplyResult>("ai_quick_note", { id }),
  aiHistoryList: () => call<T.AiHistoryEntry[]>("ai_history_list"),
  aiHistoryUndo: (id: string) => call<T.AiApplyResult>("ai_history_undo", { id }),
  setCountdownDesktop: (id: string, onDesktop: boolean) => call<void>("set_countdown_desktop", { id, onDesktop }),
  setCountdownWindowState: (id: string, winState: T.WindowState) => call<void>("set_countdown_window_state", { id, winState }),
  saveImage: (noteId: string, data: string, ext: string) => call<string>("save_image", { noteId, data, ext }),
  readImage: (path: string) => call<string>("read_image", { path }),
  dataUsage: () => call<T.DataUsage>("data_usage"),
  backupNow: () => call<string>("backup_now"),
  clearBackups: () => call<void>("clear_backups"),
  clearWebviewCache: () => call<number>("clear_webview_cache"),
  openFolder: (kind: string) => call<void>("open_folder", { kind }),
  exportNotes: () => call<string>("export_notes"),
  importPath: (path: string) => call<T.ImportResult>("import_path", { path }),
  openUrl: (url: string) => call<void>("open_url", { url }),
  openSettings: () => call<void>("open_settings"),
  quitApp: () => call<void>("quit_app"),
  uninstallApp: (deleteData: boolean) => call<void>("uninstall_app", { deleteData }),
  async pickImportPath(): Promise<string | null> {
    if (!isTauri) return null;
    const picked = await openDialog({ multiple: false, title: "导入便签（.md 或 .zip 备份）" });
    return typeof picked === "string" ? picked : null;
  },
  async pickImportFolder(): Promise<string | null> {
    if (!isTauri) return null;
    const picked = await openDialog({ multiple: false, directory: true, title: "选择放有 .md 的文件夹" });
    return typeof picked === "string" ? picked : null;
  },
};

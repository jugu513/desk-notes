export type NoteColor = "yellow" | "pink" | "blue" | "green" | "purple" | "orange" | "gray";

export interface WindowState {
  x: number;
  y: number;
  w: number;
  h: number;
  expanded_w?: number | null;
  monitor: string;
  scale: number;
}

export interface NoteMetaPatch {
  color?: string;
  pinned?: boolean;
  opacity?: number;
  font_size?: number;
  tags?: string[];
  remind_at?: string;
  visible?: boolean;
  collapsed?: boolean;
}

export interface NoteListItem {
  id: string;
  title: string;
  preview: string;
  created_at: string;
  updated_at: string;
  color: string;
  pinned: boolean;
  tags: string[];
  remind_at: string | null;
  reminded: boolean;
  visible: boolean;
  word_count: number;
}

export interface NoteDto extends NoteListItem {
  content: string;
  opacity: number;
  font_size: number;
  collapsed: boolean;
  window: WindowState | null;
}

export interface LockConfig {
  enabled: boolean;
  salt: string;
  hash: string;
}

export interface AiSettings {
  enabled: boolean;
  mode: string;
  base_url: string;
  model: string;
  api_key: string;
}

export interface AiPlan {
  mode: string;
  plan: string;
  review: string;
  authorized: boolean;
  rounds: number;
  choice?: string;
}

export interface AiApplyResult {
  messages: string[];
  history_id?: string;
}

export interface AiHistoryEntry {
  id: string;
  at: string;
  instruction: string;
  mode: string;
  plan: string;
  review: string;
  authorized: boolean;
  rounds: number;
  choice: string;
  messages: string[];
  undoable: boolean;
  undone: boolean;
  undo_note: string;
  undo_data: string;
}

export interface Settings {
  version: number;
  theme: "light" | "dark" | "system";
  default_color: string;
  default_opacity: number;
  default_pinned: boolean;
  default_size: [number, number];
  default_font_size: number;
  autostart: boolean;
  dock_edge: boolean;
  hotkey_new: string;
  hotkey_toggle_all: string;
  hotkey_manager: string;
  data_dir: string;
  backup_keep: number;
  last_backup: string | null;
  lock: LockConfig;
  ai: AiSettings;
  hotkey_quick: string;
}

export interface HistoryItem {
  at: string;
  size: number;
  preview: string;
}

export interface CountdownDto {
  id: string;
  title: string;
  date: string;
  mode: "countdown" | "elapsed";
  color: string;
  on_desktop: boolean;
  window: WindowState | null;
  created_at: string;
  days: number;
  repeat?: string;
}

export interface CountdownInput {
  id?: string | null;
  title: string;
  date: string;
  mode: string;
  color: string;
  on_desktop: boolean;
  repeat?: string;
}

export interface PathsInfo {
  root_dir: string;
  data_dir: string;
  notes_dir: string;
  backups_dir: string;
  program_dir: string;
  webview_dir: string;
}

export interface DataUsage {
  paths: PathsInfo;
  data_bytes: number;
  notes_bytes: number;
  images_bytes: number;
  backups_bytes: number;
  backup_count: number;
  webview_bytes: number;
  program_bytes: number;
  note_count: number;
}

export interface Bootstrap {
  settings: Settings;
  notes: NoteListItem[];
  countdowns: CountdownDto[];
  paths: PathsInfo;
  version: string;
  locked: boolean;
}

export interface ImportResult {
  imported: number;
  skipped: number;
}

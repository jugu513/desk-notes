import type * as T from "./types";

const KEY = "notestick-mock-v1";
const BROKEN_KEY = "notestick-mock-broken-v1";
const PW_KEY = "notestick-mock-pw";
const NOTE_COLORS = ["yellow", "pink", "blue", "green", "purple", "orange", "gray"];
const AI_BASE_ERROR = "为了安全，AI 智能增强接口地址请使用 https://（本机调试可用 http://localhost 或 http://127.0.0.1）";
const AI_BUILTIN_BASE = "https://spark-api-open.xf-yun.com/v1";
const AI_KEY_ERROR = "自定义接口地址时必须填写自己的 API 密钥；不填请把接口地址留空以使用内置免费模型";
const AI_MODEL_ERROR = "自定义接口地址时请填写模型名；不填请把接口地址留空以使用内置免费模型";

function byteLen(s: string): number {
  return new TextEncoder().encode(s).length;
}

function sanitizeStem(name: string): string {
  let s = Array.from(name.trim())
    .filter((c) => !/[<>:"/\\|?*]/.test(c) && !/[\u0000-\u001f\u007f-\u009f]/.test(c))
    .join("")
    .trim()
    .replace(/^\.+|\.+$/g, "")
    .trim();
  if (Array.from(s).length > 60) s = Array.from(s).slice(0, 60).join("");
  return s || "未命名";
}

interface MockState {
  notes: Record<string, T.NoteDto>;
  settings: T.Settings;
  countdowns: T.CountdownDto[];
  images: Record<string, string>;
  locked: boolean;
  history?: Record<string, (T.HistoryItem & { content?: string })[]>;
  aiHistory?: T.AiHistoryEntry[];
  quickClosed?: boolean;
}

const listeners = new Map<string, Set<(p: any) => void>>();

function emit(name: string, payload: any = null): void {
  listeners.get(name)?.forEach((cb) => {
    try {
      cb(payload);
    } catch (e) {
      console.error(e);
    }
  });
}

export function mockListen(name: string, cb: (p: any) => void): () => void {
  if (!listeners.has(name)) listeners.set(name, new Set());
  listeners.get(name)!.add(cb);
  return () => listeners.get(name)?.delete(cb);
}

function nowIso(): string {
  const d = new Date();
  const off = -d.getTimezoneOffset();
  const sign = off >= 0 ? "+" : "-";
  const pad = (n: number) => String(Math.floor(Math.abs(n))).padStart(2, "0");
  const local = new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 19);
  return `${local}${sign}${pad(off / 60)}:${pad(off % 60)}`;
}

function defaultSettings(): T.Settings {
  return {
    version: 1,
    theme: "system",
    default_color: "yellow",
    default_opacity: 0.94,
    default_pinned: true,
    default_size: [280, 300],
    default_font_size: 15,
    autostart: true,
    dock_edge: true,
    hotkey_new: "Ctrl+Alt+N",
    hotkey_quick: "Ctrl+Alt+Q",
    hotkey_toggle_all: "Ctrl+Alt+H",
    hotkey_manager: "Ctrl+Alt+M",
    data_dir: "",
    backup_keep: 10,
    last_backup: null,
    lock: { enabled: false, salt: "", hash: "" },
    ai: { enabled: true, mode: "standard", base_url: "", model: "", api_key: "" },
  };
}

function noteTitle(content: string): string {
  const line = content.split(/\r?\n/).map((l) => l.trim()).find((l) => l.length > 0) || "";
  let t = line.replace(/^#+\s*/, "").trim();
  t = t.replace(/^(-\s*\[[ xX]\]|[-*>])\s*/, "").trim();
  if (!t) return "空便签";
  return t.length > 40 ? t.slice(0, 40) + "…" : t;
}

function notePreview(content: string): string {
  const lines = content.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const flat = lines.slice(1).join(" ").replace(/[*_`#>]/g, "").replace(/!\[|\]\(/g, " ").replace(/\s+/g, " ").trim();
  return flat.length > 100 ? flat.slice(0, 100) + "…" : flat;
}

function wc(content: string): number {
  return Array.from(content).filter((c) => !/\s/.test(c)).length;
}

function listItem(n: T.NoteDto): T.NoteListItem {
  const { content: _c, opacity: _o, font_size: _f, collapsed: _co, window: _w, ...rest } = n;
  return rest;
}

function seedState(): MockState {
  const now = nowIso();
  const content = "# 欢迎使用便签贴\n\n- 直接输入文字，自动保存\n- `Ctrl+E` 切换 Markdown 预览\n- 右上角 ⋯ 换颜色、调透明度、设提醒\n- 拖到屏幕左右边缘会自动收起\n\n- [ ] 试试点开管理窗口搜一搜\n- [ ] 建一个倒计时看看";
  const id = "20261231-193000";
  const note: T.NoteDto = {
    id,
    content,
    title: noteTitle(content),
    preview: notePreview(content),
    created_at: now,
    updated_at: now,
    color: "yellow",
    pinned: true,
    opacity: 0.94,
    font_size: 15,
    tags: ["示例"],
    remind_at: null,
    reminded: false,
    visible: true,
    collapsed: false,
    window: null,
    word_count: wc(content),
  };
  const cd: T.CountdownDto = {
    id: "cd-20261231-193000",
    title: "新年",
    date: "2027-01-01",
    mode: "countdown",
    color: "pink",
    on_desktop: false,
    window: null,
    created_at: now,
    days: 1,
    repeat: "none",
  };
  return { notes: { [id]: note }, settings: defaultSettings(), countdowns: [cd], images: {}, locked: false, history: {}, aiHistory: [] };
}

function isPlainObject(v: unknown): v is Record<string, any> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function validAiBase(base: string): boolean {
  if (base.startsWith("https://")) return true;
  for (const prefix of ["http://localhost", "http://127.0.0.1"]) {
    if (base.startsWith(prefix)) {
      const rest = base.slice(prefix.length);
      if (rest === "" || rest.startsWith(":") || rest.startsWith("/")) return true;
    }
  }
  return false;
}

function normalizeAi(raw: unknown): T.AiSettings {
  const d = defaultSettings().ai;
  const a = isPlainObject(raw) ? raw : {};
  return {
    enabled: typeof a.enabled === "boolean" ? a.enabled : d.enabled,
    mode: aiValidMode(a.mode),
    base_url: typeof a.base_url === "string" ? a.base_url : d.base_url,
    model: typeof a.model === "string" ? a.model : d.model,
    api_key: typeof a.api_key === "string" ? a.api_key : d.api_key,
  };
}

function normalizeSettings(raw: unknown): T.Settings {
  const d = defaultSettings();
  const s = isPlainObject(raw) ? raw : {};
  const lockRaw = isPlainObject(s.lock) ? s.lock : {};
  const sizeRaw = Array.isArray(s.default_size) ? s.default_size : d.default_size;
  return {
    version: typeof s.version === "number" ? s.version : d.version,
    theme: s.theme === "light" || s.theme === "dark" || s.theme === "system" ? s.theme : d.theme,
    default_color: typeof s.default_color === "string" && NOTE_COLORS.includes(s.default_color) ? s.default_color : d.default_color,
    default_opacity: typeof s.default_opacity === "number" && Number.isFinite(s.default_opacity) ? Math.min(1, Math.max(0.3, s.default_opacity)) : d.default_opacity,
    default_pinned: typeof s.default_pinned === "boolean" ? s.default_pinned : d.default_pinned,
    default_size: [Number(sizeRaw[0]) || d.default_size[0], Number(sizeRaw[1]) || d.default_size[1]],
    default_font_size: typeof s.default_font_size === "number" && Number.isFinite(s.default_font_size) ? Math.min(40, Math.max(10, s.default_font_size)) : d.default_font_size,
    autostart: typeof s.autostart === "boolean" ? s.autostart : d.autostart,
    dock_edge: typeof s.dock_edge === "boolean" ? s.dock_edge : d.dock_edge,
    hotkey_new: typeof s.hotkey_new === "string" && s.hotkey_new.trim() ? s.hotkey_new : d.hotkey_new,
    hotkey_toggle_all: typeof s.hotkey_toggle_all === "string" && s.hotkey_toggle_all.trim() ? s.hotkey_toggle_all : d.hotkey_toggle_all,
    hotkey_manager: typeof s.hotkey_manager === "string" && s.hotkey_manager.trim() ? s.hotkey_manager : d.hotkey_manager,
    hotkey_quick: typeof s.hotkey_quick === "string" && s.hotkey_quick.trim() ? s.hotkey_quick : d.hotkey_quick,
    data_dir: typeof s.data_dir === "string" ? s.data_dir : d.data_dir,
    backup_keep: typeof s.backup_keep === "number" && Number.isFinite(s.backup_keep) ? Math.min(100, Math.max(1, s.backup_keep)) : d.backup_keep,
    last_backup: typeof s.last_backup === "string" ? s.last_backup : null,
    lock: {
      enabled: Boolean(lockRaw.enabled),
      salt: typeof lockRaw.salt === "string" ? lockRaw.salt : "",
      hash: typeof lockRaw.hash === "string" ? lockRaw.hash : "",
    },
    ai: normalizeAi(s.ai),
  };
}

function normalizeNote(key: string, raw: unknown): T.NoteDto | null {
  if (!isPlainObject(raw)) return null;
  const now = nowIso();
  const content = typeof raw.content === "string" ? raw.content : "";
  return {
    id: typeof raw.id === "string" && raw.id ? raw.id : key,
    content,
    title: typeof raw.title === "string" && raw.title ? raw.title : noteTitle(content),
    preview: typeof raw.preview === "string" ? raw.preview : notePreview(content),
    created_at: typeof raw.created_at === "string" && raw.created_at ? raw.created_at : now,
    updated_at: typeof raw.updated_at === "string" && raw.updated_at ? raw.updated_at : now,
    color: typeof raw.color === "string" && NOTE_COLORS.includes(raw.color) ? raw.color : "yellow",
    pinned: typeof raw.pinned === "boolean" ? raw.pinned : true,
    opacity: typeof raw.opacity === "number" && Number.isFinite(raw.opacity) ? Math.min(1, Math.max(0.3, raw.opacity)) : 0.94,
    font_size: typeof raw.font_size === "number" && Number.isFinite(raw.font_size) ? Math.min(40, Math.max(10, raw.font_size)) : 15,
    tags: Array.isArray(raw.tags) ? raw.tags.filter((t: unknown): t is string => typeof t === "string") : [],
    remind_at: typeof raw.remind_at === "string" && raw.remind_at ? raw.remind_at : null,
    reminded: Boolean(raw.reminded),
    visible: typeof raw.visible === "boolean" ? raw.visible : true,
    collapsed: Boolean(raw.collapsed),
    window: isPlainObject(raw.window) ? (raw.window as T.WindowState) : null,
    word_count: typeof raw.word_count === "number" && Number.isFinite(raw.word_count) ? raw.word_count : wc(content),
  };
}

function normalizeCountdown(raw: unknown, index: number): T.CountdownDto | null {
  if (!isPlainObject(raw)) return null;
  const date = typeof raw.date === "string" ? raw.date : "";
  const computedDays = daysOf(date);
  const days = typeof raw.days === "number" && Number.isFinite(raw.days) ? raw.days : Number.isFinite(computedDays) ? computedDays : 0;
  return {
    id: typeof raw.id === "string" && raw.id ? raw.id : `cd-mock-${index}`,
    title: typeof raw.title === "string" && raw.title ? raw.title : "未命名",
    date,
    mode: raw.mode === "elapsed" ? "elapsed" : "countdown",
    color: typeof raw.color === "string" && NOTE_COLORS.includes(raw.color) ? raw.color : "pink",
    on_desktop: Boolean(raw.on_desktop),
    window: isPlainObject(raw.window) ? (raw.window as T.WindowState) : null,
    created_at: typeof raw.created_at === "string" && raw.created_at ? raw.created_at : nowIso(),
    days,
    repeat: raw.repeat === "yearly" ? "yearly" : "none",
  };
}

function normalizeHistory(raw: unknown): Record<string, (T.HistoryItem & { content?: string })[]> {
  const out: Record<string, (T.HistoryItem & { content?: string })[]> = {};
  if (!isPlainObject(raw)) return out;
  for (const [id, list] of Object.entries(raw)) {
    if (!Array.isArray(list)) continue;
    out[id] = list.filter(isPlainObject).map((h) => ({
      at: typeof h.at === "string" ? h.at : "",
      size: typeof h.size === "number" && Number.isFinite(h.size) ? h.size : 0,
      preview: typeof h.preview === "string" ? h.preview : "",
      content: typeof h.content === "string" ? h.content : undefined,
    }));
  }
  return out;
}

function normalizeAiHistory(raw: unknown): T.AiHistoryEntry[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter(isPlainObject).map((e) => ({
    id: typeof e.id === "string" && e.id ? e.id : `h-${Date.now()}`,
    at: typeof e.at === "string" ? e.at : "",
    instruction: typeof e.instruction === "string" ? e.instruction : "",
    mode: aiValidMode(e.mode),
    plan: typeof e.plan === "string" ? e.plan : "",
    review: typeof e.review === "string" ? e.review : "",
    authorized: Boolean(e.authorized),
    rounds: typeof e.rounds === "number" && Number.isFinite(e.rounds) ? e.rounds : 1,
    choice: typeof e.choice === "string" ? e.choice : "",
    messages: Array.isArray(e.messages) ? e.messages.filter((m: unknown): m is string => typeof m === "string") : [],
    undoable: Boolean(e.undoable),
    undone: Boolean(e.undone),
    undo_note: typeof e.undo_note === "string" ? e.undo_note : "",
    undo_data: typeof e.undo_data === "string" ? e.undo_data : "",
  }));
}

function load(): MockState {
  const raw = localStorage.getItem(KEY);
  if (raw === null) {
    const s = seedState();
    save(s);
    return s;
  }
  let parsed: unknown;
  let parseFailed = false;
  try {
    parsed = JSON.parse(raw);
  } catch {
    parseFailed = true;
  }
  if (parseFailed || !isPlainObject(parsed)) {
    localStorage.setItem(BROKEN_KEY, raw);
    const s = seedState();
    save(s);
    return s;
  }
  const notes: Record<string, T.NoteDto> = {};
  if (isPlainObject(parsed.notes)) {
    for (const [key, value] of Object.entries(parsed.notes)) {
      const n = normalizeNote(key, value);
      if (n) notes[n.id] = n;
    }
  }
  const countdowns = Array.isArray(parsed.countdowns)
    ? parsed.countdowns.map((c, i) => normalizeCountdown(c, i)).filter((c): c is T.CountdownDto => Boolean(c))
    : [];
  const images: Record<string, string> = {};
  if (isPlainObject(parsed.images)) {
    for (const [key, value] of Object.entries(parsed.images)) {
      if (typeof value === "string") images[key] = value;
    }
  }
  const s: MockState = {
    notes,
    settings: normalizeSettings(parsed.settings),
    countdowns,
    images,
    locked: Boolean(parsed.locked),
    history: normalizeHistory(parsed.history),
    aiHistory: normalizeAiHistory(parsed.aiHistory),
  };
  if (typeof parsed.quickClosed === "boolean") s.quickClosed = parsed.quickClosed;
  save(s);
  return s;
}

function save(s: MockState): void {
  localStorage.setItem(KEY, JSON.stringify(s));
}

function daysOf(date: string): number {
  const target = new Date(date + "T00:00:00");
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.round((target.getTime() - today.getTime()) / 86400000);
}

const templates: Record<string, string> = {
  meeting: "## 会议纪要\n\n- 时间：\n- 参会人：\n\n### 议题\n\n1. \n\n### 结论\n\n- \n\n### 待办\n\n- [ ] \n",
  todo: "## 待办\n\n- [ ] \n- [ ] \n- [ ] \n",
  shopping: "## 购物清单\n\n- [ ] \n- [ ] \n- [ ] \n",
  week: "## 本周计划\n\n### 重要的事\n\n- [ ] \n\n### 其他\n\n- [ ] \n",
};

const AI_MODES = ["fast", "standard", "precise"];
const DSL_OPS = ["append", "prepend", "replace", "tag", "color", "pin", "remind", "create", "delete"];
const DSL_COLORS: Record<string, string> = {
  yellow: "黄色",
  pink: "粉色",
  blue: "蓝色",
  green: "绿色",
  purple: "紫色",
  orange: "橙色",
  gray: "灰色",
};

function aiValidMode(m: unknown): string {
  return typeof m === "string" && AI_MODES.includes(m) ? m : "standard";
}

function dslEscape(s: string): string {
  return s.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\r?\n/g, "\\n").replace(/\t/g, "\\t");
}

function dslTokenize(line: string): string[] {
  const out: string[] = [];
  let i = 0;
  while (i < line.length) {
    const c = line[i];
    if (/\s/.test(c)) {
      i++;
      continue;
    }
    if (c === '"') {
      i++;
      let s = "";
      let closed = false;
      while (i < line.length) {
        const ch = line[i];
        if (ch === "\\") {
          const n = line[i + 1];
          if (n === undefined) throw new Error("双引号里的反斜杠后面缺少内容");
          if (n === '"') s += '"';
          else if (n === "\\") s += "\\";
          else if (n === "n") s += "\n";
          else if (n === "t") s += "\t";
          else s += "\\" + n;
          i += 2;
          continue;
        }
        if (ch === '"') {
          closed = true;
          i++;
          break;
        }
        s += ch;
        i++;
      }
      if (!closed) throw new Error("双引号没有闭合");
      out.push(s);
      continue;
    }
    let s = "";
    while (i < line.length && !/\s/.test(line[i])) {
      s += line[i];
      i++;
    }
    out.push(s);
  }
  return out;
}

interface MockDslOp {
  line: number;
  name: string;
  args: string[];
}

function parseMockPlan(plan: string): MockDslOp[] {
  const ops: MockDslOp[] = [];
  const lines = plan.split(/\r?\n/);
  for (let idx = 0; idx < lines.length; idx++) {
    const ln = idx + 1;
    const line = lines[idx].trim();
    if (!line || line.startsWith("#")) continue;
    let tokens: string[];
    try {
      tokens = dslTokenize(line);
    } catch (e) {
      throw new Error(`第 ${ln} 行：${(e as Error).message}`);
    }
    if (!tokens.length) continue;
    const name = tokens[0];
    if (!/^[a-z][a-z0-9_]*$/.test(name)) throw new Error(`第 ${ln} 行：操作名只能用小写英文，例如 append、replace`);
    if (!DSL_OPS.includes(name)) throw new Error(`第 ${ln} 行：不认识的操作「${name}」`);
    const args = tokens.slice(1);
    if (name === "append" || name === "prepend") {
      if (args.length !== 1) throw new Error(`第 ${ln} 行：${name} 需要 1 个文本参数`);
    } else if (name === "replace") {
      if (args.length !== 3 || args[1] !== "->") throw new Error(`第 ${ln} 行：replace 的写法是 replace "旧" -> "新"`);
      if (!args[0]) throw new Error(`第 ${ln} 行：replace 的旧文本不能为空`);
    } else if (name === "color") {
      if (args.length !== 1 || !DSL_COLORS[args[0]]) throw new Error(`第 ${ln} 行：color 只能是 ${Object.keys(DSL_COLORS).join(" / ")}`);
    } else if (name === "pin") {
      if (args.length !== 1 || (args[0] !== "true" && args[0] !== "false")) throw new Error(`第 ${ln} 行：pin 只能是 true 或 false`);
    } else if (name === "remind") {
      if (args.length !== 1 || (args[0] !== "off" && !/^[1-9]\d*$/.test(args[0]))) throw new Error(`第 ${ln} 行：remind 只能是大于 0 的分钟数或 off`);
    } else if (name === "create") {
      if (args.length !== 1 || !args[0].trim()) throw new Error(`第 ${ln} 行：create 需要 1 个非空的内容参数`);
    } else if (name === "delete") {
      if (args.length !== 0) throw new Error(`第 ${ln} 行：delete 不需要参数`);
    }
    ops.push({ line: ln, name, args });
  }
  return ops;
}

function mockAiPlan(note: T.NoteDto, instruction: string, modeRaw: unknown): T.AiPlan {
  const mode = aiValidMode(modeRaw);
  const lines = note.content.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const nonHeading = lines.filter((l) => !l.startsWith("#"));
  const esc = dslEscape;
  let dsl = "";
  if (/总结|要点/.test(instruction)) {
    const picked = nonHeading
      .map((l) => l.replace(/^[-*>]\s*(\[[ xX]\])?\s*/, "").trim())
      .filter(Boolean)
      .slice(0, 3);
    const items = (picked.length ? picked : [instruction]).map((t, i) => `${i + 1}. ${t}`);
    dsl = `append "${esc(items.join("\n"))}"`;
  } else if (/待办/.test(instruction)) {
    const tasks = lines
      .filter((l) => /^[-*]\s*\[[ xX]\]\s*/.test(l))
      .map((l) => l.replace(/^[-*]\s*\[[ xX]\]\s*/, "").trim())
      .filter(Boolean);
    const picked = (tasks.length ? tasks : nonHeading.map((l) => l.replace(/^[-*>]\s*/, "").trim()).filter(Boolean)).slice(0, 3);
    const items = (picked.length ? picked : [instruction]).map((t) => `- [ ] ${t}`);
    dsl = `append "${esc(items.join("\n"))}"`;
  } else if (/标签/.test(instruction)) {
    const m = /标签[：:\s]*(.*)$/.exec(instruction);
    const raw = (m ? m[1] : "").trim();
    const tags = raw.split(/[,，、\s]+/).map((t) => t.trim()).filter(Boolean);
    const use = tags.length ? tags : ["重点"];
    dsl = `tag ${use.map((t) => `"${esc(t)}"`).join(" ")}`;
  } else if (/提醒/.test(instruction)) {
    dsl = "remind 30";
  } else if (/重命名|标题/.test(instruction)) {
    const first = lines[0] || "";
    const m = /(?:改为|改成|命名为|重命名为|标题为)\s*[「“"']?([^」”"']+)[」”"']?/.exec(instruction);
    const newTitle = (m ? m[1] : instruction.replace(/^(重命名|标题|改标题)/, "")).trim();
    if (first && newTitle) dsl = `replace "${esc(first)}" -> "${esc(`# ${newTitle}`)}"`;
    else dsl = `tag "${esc(newTitle || "标题")}"`;
  } else if (/新建|创建/.test(instruction)) {
    const text = instruction.replace(/^(请)?(新建|创建|新开|写)(一张|一个)?(便签)?[：:\s]*/, "").trim() || instruction;
    dsl = `create "${esc(text)}"`;
  } else if (/删除|删掉/.test(instruction)) {
    dsl = "delete";
  } else {
    dsl = `append "${esc(instruction)}"`;
  }
  if (mode === "fast") {
    return { mode, plan: dsl, review: "快速模式：直接生成，未做检查", authorized: true, rounds: 1, choice: "" };
  }
  if (mode === "precise") {
    return { mode, plan: dsl, review: "检查通过：经过多轮检查，计划满足需求且操作合法完整", authorized: true, rounds: 3, choice: "" };
  }
  return { mode, plan: dsl, review: "检查通过：计划满足需求，操作名与参数合法完整", authorized: true, rounds: 2, choice: "" };
}

interface MockMetaSnapshot {
  color: string;
  pinned: boolean;
  opacity: number;
  font_size: number;
  tags: string[];
  remind_at: string | null;
  reminded: boolean;
  visible: boolean;
  collapsed: boolean;
}

function snapshotMeta(n: T.NoteDto): MockMetaSnapshot {
  return {
    color: n.color,
    pinned: n.pinned,
    opacity: n.opacity,
    font_size: n.font_size,
    tags: [...n.tags],
    remind_at: n.remind_at,
    reminded: n.reminded,
    visible: n.visible,
    collapsed: n.collapsed,
  };
}

function localStamp(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

function nextHistoryId(s: MockState): string {
  const base = `h-${Date.now()}`;
  const list = s.aiHistory || [];
  if (!list.some((e) => e.id === base)) return base;
  for (let i = 2; i < 1000; i++) {
    const cand = `${base}-${i}`;
    if (!list.some((e) => e.id === cand)) return cand;
  }
  return base;
}

function pushAiHistory(s: MockState, entry: T.AiHistoryEntry): void {
  s.aiHistory = [entry, ...(s.aiHistory || [])].slice(0, 100);
}

function newNoteId(s: MockState): string {
  const raw = new Date().toISOString().replace(/[-:TZ.]/g, "").slice(0, 14);
  const base = `${raw.slice(0, 8)}-${raw.slice(8, 14)}`;
  let id = base;
  let i = 2;
  while (s.notes[id]) id = `${base}-${i++}`;
  return id;
}

export async function mockInvoke(cmd: string, args: Record<string, any>): Promise<any> {
  const s = load();
  const requireUnlocked = () => {
    if (s.locked) throw new Error("已锁定");
  };
  switch (cmd) {
    case "bootstrap": {
      return {
        settings: s.settings,
        notes: s.locked ? [] : Object.values(s.notes).map(listItem),
        countdowns: s.locked ? [] : s.countdowns,
        paths: mockPaths(),
        version: "0.1.0",
        locked: s.locked,
      } satisfies T.Bootstrap;
    }
    case "list_notes":
      return s.locked ? [] : Object.values(s.notes).map(listItem);
    case "search_notes": {
      if (s.locked) return [];
      const q = String(args.query || "").trim().toLowerCase();
      const tag = args.tag ? String(args.tag) : "";
      return Object.values(s.notes)
        .filter((n) => (!tag || n.tags.includes(tag)) && (!q || n.title.toLowerCase().includes(q) || n.content.toLowerCase().includes(q) || n.tags.some((t) => t.toLowerCase().includes(q))))
        .map(listItem);
    }
    case "get_note": {
      requireUnlocked();
      const n = s.notes[args.id];
      if (!n) throw new Error("便签不存在");
      return n;
    }
    case "create_note": {
      requireUnlocked();
      let id = new Date().toISOString().replace(/[-:TZ.]/g, "").slice(0, 14);
      const base = `${id.slice(0, 8)}-${id.slice(8, 14)}`;
      id = base;
      let i = 2;
      while (s.notes[id]) id = `${base}-${i++}`;
      let content = args.content;
      if (content == null) {
        if (args.template && templates[args.template]) content = templates[args.template];
        else content = "";
      }
      const now = nowIso();
      const n: T.NoteDto = {
        id,
        content,
        title: noteTitle(content),
        preview: notePreview(content),
        created_at: now,
        updated_at: now,
        color: args.color || s.settings.default_color,
        pinned: s.settings.default_pinned,
        opacity: s.settings.default_opacity,
        font_size: s.settings.default_font_size,
        tags: [],
        remind_at: null,
        reminded: false,
        visible: true,
        collapsed: false,
        window: null,
        word_count: wc(content),
      };
      s.notes[id] = n;
      save(s);
      emit("notes-changed");
      return n;
    }
    case "save_note": {
      requireUnlocked();
      const n = s.notes[args.id];
      if (!n) throw new Error("便签不存在");
      const next = String(args.content ?? "");
      if (n.content && n.content !== next) {
        const list = s.history![n.id] || [];
        const at = `${new Date().toISOString().replace(/[-:TZ.]/g, "").slice(0, 17)}`;
        list.unshift({ at, size: new Blob([n.content]).size, preview: notePreview(n.content).slice(0, 40) || "（空白）", content: n.content });
        s.history![n.id] = list.slice(0, 10);
      }
      n.content = next;
      n.title = noteTitle(n.content);
      n.preview = notePreview(n.content);
      n.word_count = wc(n.content);
      n.updated_at = nowIso();
      save(s);
      emit("note-saved", { id: n.id });
      return n;
    }
    case "quick_close":
      s.quickClosed = true;
      save(s);
      return null;
    case "quick_save": {
      requireUnlocked();
      const text = String(args.content ?? "").trim();
      if (!text) throw new Error("写点什么再保存");
      const now = nowIso();
      let id = new Date().toISOString().replace(/[-:TZ.]/g, "").slice(0, 14);
      const base = `${id.slice(0, 8)}-${id.slice(8, 14)}`;
      id = base;
      let qi = 2;
      while (s.notes[id]) id = `${base}-${qi++}`;
      const n: T.NoteDto = {
        id,
        content: text,
        title: noteTitle(text),
        preview: notePreview(text),
        created_at: now,
        updated_at: now,
        color: s.settings.default_color,
        pinned: s.settings.default_pinned,
        opacity: s.settings.default_opacity,
        font_size: s.settings.default_font_size,
        tags: [],
        remind_at: null,
        reminded: false,
        visible: true,
        collapsed: false,
        window: null,
        word_count: wc(text),
      };
      s.notes[id] = n;
      s.quickClosed = true;
      save(s);
      emit("notes-changed");
      return n;
    }
    case "list_note_history": {
      requireUnlocked();
      return (s.history![args.id] || []).map(({ at, size, preview }) => ({ at, size, preview }));
    }
    case "get_mock_state":
      return s;
    case "restore_note_history": {
      requireUnlocked();
      const n = s.notes[args.id];
      if (!n) throw new Error("便签不存在");
      const hit = (s.history![args.id] || []).find((h) => h.at === args.at);
      if (!hit) throw new Error("历史版本不存在");
      const list = s.history![args.id] || [];
      list.unshift({ at: new Date().toISOString().replace(/[-:TZ.]/g, "").slice(0, 17), size: new Blob([n.content]).size, preview: notePreview(n.content).slice(0, 40) || "（空白）", content: n.content });
      s.history![args.id] = list.slice(0, 10);
      n.content = hit.content ?? hit.preview;
      n.title = noteTitle(n.content);
      n.preview = notePreview(n.content);
      n.word_count = wc(n.content);
      n.updated_at = nowIso();
      save(s);
      emit("note-saved", { id: n.id });
      return n;
    }
    case "ai_organize_note": {
      requireUnlocked();
      if (!s.settings.ai.enabled) throw new Error("AI 智能增强未开启，请先到设置里开启");
      const n = s.notes[args.id];
      if (!n) throw new Error("便签不存在");
      if (!n.content.trim()) throw new Error("这张便签还是空的");
      if (args.mode === "todos") {
        const lines = n.content.split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith("#")).slice(0, 3);
        return lines.length ? lines.map((l) => `- [ ] ${l.replace(/^[-*]\s*(\[[ xX]\])?\s*/, "")}`).join("\n") : "没有找到待办事项";
      }
      const lines = n.content.split(/\r?\n/).map((l) => l.trim().replace(/^#+\s*/, "")).filter(Boolean).slice(0, 3);
      return lines.map((l, i) => `${i + 1}. ${l}`).join("\n");
    }
    case "ai_plan_note": {
      requireUnlocked();
      if (!s.settings.ai.enabled) throw new Error("AI 智能增强未开启，请先到设置里开启");
      const instruction = String(args.instruction ?? "").trim();
      if (!instruction) throw new Error("请先输入要做什么");
      if (Array.from(instruction).length > 500) throw new Error("指令太长了，最多 500 字");
      const n = s.notes[args.id];
      if (!n) throw new Error("便签不存在");
      return mockAiPlan(n, instruction, s.settings.ai.mode);
    }
    case "ai_apply_note": {
      requireUnlocked();
      const planObj = (typeof args.plan === "string" ? { plan: args.plan } : args.plan || {}) as Partial<T.AiPlan>;
      const planText = String(planObj.plan ?? "");
      const ops = parseMockPlan(planText);
      if (!ops.length) throw new Error("计划里没有可执行的操作");
      const n = s.notes[args.id];
      if (!n) throw new Error("便签不存在");
      const messages: string[] = [];
      const original = n.content;
      const beforeMeta = snapshotMeta(n);
      const createdIds: string[] = [];
      let content = original;
      let metaChanged = false;
      let deleteAfter = false;
      for (const op of ops) {
        const arg = op.args[0];
        if (op.name === "append") {
          const base = content.trimEnd();
          content = base ? `${base}\n\n${arg}\n` : `${arg}\n`;
          messages.push("已追加内容到便签末尾");
        } else if (op.name === "prepend") {
          const base = content.trimStart();
          content = base ? `${arg}\n\n${base}` : `${arg}\n`;
          messages.push("已插入内容到便签开头");
        } else if (op.name === "replace") {
          const old = op.args[0];
          const next = op.args[2];
          const count = content.split(old).length - 1;
          if (count > 0) {
            content = content.split(old).join(next);
            messages.push(`已替换 ${count} 处「${old.slice(0, 12)}」`);
          } else {
            messages.push(`没有找到要替换的内容「${old.slice(0, 12)}」`);
          }
        } else if (op.name === "tag") {
          n.tags = Array.from(new Set(op.args.map((t) => t.trim()).filter(Boolean))).sort();
          metaChanged = true;
          messages.push(op.args.length ? `已设置标签：${n.tags.join("、")}` : "已清空标签");
        } else if (op.name === "color") {
          n.color = arg;
          metaChanged = true;
          messages.push(`颜色已改为${DSL_COLORS[arg]}`);
        } else if (op.name === "pin") {
          n.pinned = arg === "true";
          metaChanged = true;
          messages.push(n.pinned ? "已置顶" : "已取消置顶");
        } else if (op.name === "remind") {
          if (arg === "off") {
            n.remind_at = null;
            n.reminded = false;
            messages.push("已清除提醒");
          } else {
            n.remind_at = new Date(Date.now() + Number(arg) * 60000).toISOString();
            n.reminded = false;
            messages.push(`已设置 ${arg} 分钟后提醒`);
          }
          metaChanged = true;
        } else if (op.name === "create") {
          const id = newNoteId(s);
          const now = nowIso();
          const created: T.NoteDto = {
            id,
            content: arg,
            title: noteTitle(arg),
            preview: notePreview(arg),
            created_at: now,
            updated_at: now,
            color: s.settings.default_color,
            pinned: s.settings.default_pinned,
            opacity: s.settings.default_opacity,
            font_size: s.settings.default_font_size,
            tags: [],
            remind_at: null,
            reminded: false,
            visible: true,
            collapsed: false,
            window: null,
            word_count: wc(arg),
          };
          s.notes[id] = created;
          createdIds.push(id);
          messages.push(`已新建便签「${created.title}」`);
        } else if (op.name === "delete") {
          deleteAfter = true;
        }
      }
      if (content !== original) {
        const list = s.history![n.id] || [];
        if (n.content && n.content !== content) {
          const at = `${new Date().toISOString().replace(/[-:TZ.]/g, "").slice(0, 17)}`;
          list.unshift({ at, size: new Blob([n.content]).size, preview: notePreview(n.content).slice(0, 40) || "（空白）", content: n.content });
          s.history![n.id] = list.slice(0, 10);
        }
        n.content = content;
        n.title = noteTitle(content);
        n.preview = notePreview(content);
        n.word_count = wc(content);
        n.updated_at = nowIso();
      }
      const deletedMeta = deleteAfter ? snapshotMeta(n) : null;
      if (deleteAfter) {
        delete s.notes[n.id];
        messages.push("已删除当前便签到回收站");
      }
      const undoData = {
        note_id: n.id,
        before_content: original,
        before_meta: beforeMeta,
        created: createdIds,
        content_changed: content !== original,
        meta_changed: metaChanged,
        deleted: deleteAfter,
        deleted_content: deleteAfter ? content : null,
        deleted_meta: deletedMeta,
      };
      const historyId = nextHistoryId(s);
      pushAiHistory(s, {
        id: historyId,
        at: localStamp(),
        instruction: Array.from(String(args.instruction ?? "").trim()).slice(0, 500).join(""),
        mode: planObj.mode || s.settings.ai.mode,
        plan: planText,
        review: planObj.review || "",
        authorized: Boolean(planObj.authorized),
        rounds: Number(planObj.rounds || 1),
        choice: planObj.choice || "",
        messages: [...messages],
        undoable: true,
        undone: false,
        undo_note: "",
        undo_data: JSON.stringify(undoData),
      });
      save(s);
      if (content !== original && !deleteAfter) emit("note-saved", { id: n.id });
      if (metaChanged && !deleteAfter) emit("note-meta-changed", { id: n.id });
      emit("notes-changed");
      return { messages, history_id: historyId } satisfies T.AiApplyResult;
    }
    case "ai_quick_note": {
      requireUnlocked();
      if (!s.settings.ai.enabled) throw new Error("AI 智能增强未开启，请先到设置里开启");
      const n = s.notes[args.id];
      if (!n) throw new Error("便签不存在");
      if (!n.content.trim()) throw new Error("这张便签还是空的");
      const text = n.content;
      const hasSummary = /总结|要点|纪要/.test(text);
      const hasTodo = /待办|\[[ xX]\]/.test(text);
      let choice = "todos";
      if (hasSummary && hasTodo) choice = "both";
      else if (hasSummary) choice = "summary";
      else if (hasTodo) choice = "todos";
      const lines = text.split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith("#"));
      const clean = (l: string) => l.replace(/^[-*]\s*(\[[ xX]\])?\s*/, "").replace(/^\d+[.、]\s*/, "").trim();
      const picked = lines.map(clean).filter(Boolean);
      const source = picked.length ? picked : [text];
      const summaryItems = source.slice(0, 5).map((t, i) => `${i + 1}. ${t}`);
      const todoItems = source.slice(0, 4).map((t) => `- [ ] ${t}`);
      let generated = "";
      let label = "提取待办";
      let count = 0;
      let unit = "待办";
      if (choice === "summary") {
        generated = summaryItems.join("\n");
        label = "总结要点";
        count = summaryItems.length;
        unit = "要点";
      } else if (choice === "both") {
        generated = `${summaryItems.join("\n")}\n\n待办\n${todoItems.join("\n")}`;
        label = "要点+待办";
        count = summaryItems.length + todoItems.length;
        unit = "内容";
      } else {
        generated = todoItems.join("\n");
        label = "提取待办";
        count = todoItems.length;
        unit = "待办";
      }
      const before = n.content;
      const base = before.trimEnd();
      const next = base ? `${base}\n\n${generated}\n` : `${generated}\n`;
      const list = s.history![n.id] || [];
      const at = `${new Date().toISOString().replace(/[-:TZ.]/g, "").slice(0, 17)}`;
      list.unshift({ at, size: new Blob([before]).size, preview: notePreview(before).slice(0, 40) || "（空白）", content: before });
      s.history![n.id] = list.slice(0, 10);
      n.content = next;
      n.title = noteTitle(next);
      n.preview = notePreview(next);
      n.word_count = wc(next);
      n.updated_at = nowIso();
      const msg = `已按「${label}」追加 ${count} 条${unit}`;
      const historyId = nextHistoryId(s);
      pushAiHistory(s, {
        id: historyId,
        at: localStamp(),
        instruction: "快速整理",
        mode: s.settings.ai.mode,
        plan: `append "${dslEscape(generated)}"`,
        review: "快速整理：先判断类型，再直接生成",
        authorized: true,
        rounds: 2,
        choice,
        messages: [msg],
        undoable: true,
        undone: false,
        undo_note: "",
        undo_data: JSON.stringify({
          note_id: n.id,
          before_content: before,
          before_meta: null,
          created: [],
          content_changed: true,
          meta_changed: false,
          deleted: false,
          deleted_content: null,
          deleted_meta: null,
        }),
      });
      save(s);
      emit("note-saved", { id: n.id });
      emit("notes-changed");
      return { messages: [msg], history_id: historyId } satisfies T.AiApplyResult;
    }
    case "ai_history_list":
      return [...(s.aiHistory || [])];
    case "ai_history_undo": {
      requireUnlocked();
      const entry = (s.aiHistory || []).find((e) => e.id === args.id);
      if (!entry) throw new Error("操作记录不存在");
      if (entry.undone) throw new Error("这条记录已经撤回过了");
      if (!entry.undoable) throw new Error("这条记录不支持撤回");
      let data: any;
      try {
        data = JSON.parse(entry.undo_data || "{}");
      } catch {
        throw new Error("这条记录缺少撤回数据");
      }
      const messages: string[] = [];
      let contentRestored = false;
      let metaRestored = false;
      if (data.deleted) {
        if (data.deleted_content != null) {
          const dm = data.deleted_meta || {};
          const nid = newNoteId(s);
          const now = nowIso();
          const content = String(data.deleted_content);
          s.notes[nid] = {
            id: nid,
            content,
            title: noteTitle(content),
            preview: notePreview(content),
            created_at: now,
            updated_at: now,
            color: dm.color || s.settings.default_color,
            pinned: dm.pinned ?? s.settings.default_pinned,
            opacity: dm.opacity ?? s.settings.default_opacity,
            font_size: dm.font_size ?? s.settings.default_font_size,
            tags: Array.isArray(dm.tags) ? [...dm.tags] : [],
            remind_at: dm.remind_at ?? null,
            reminded: Boolean(dm.reminded),
            visible: true,
            collapsed: Boolean(dm.collapsed),
            window: null,
            word_count: wc(content),
          };
          messages.push(`已恢复被删除的便签（新编号 ${nid}）`);
        }
      } else {
        const n = s.notes[data.note_id];
        if (n) {
          if (data.content_changed && data.before_content != null) {
            const before = String(data.before_content);
            const hl = s.history![n.id] || [];
            hl.unshift({ at: new Date().toISOString().replace(/[-:TZ.]/g, "").slice(0, 17), size: new Blob([n.content]).size, preview: notePreview(n.content).slice(0, 40) || "（空白）", content: n.content });
            s.history![n.id] = hl.slice(0, 10);
            n.content = before;
            n.title = noteTitle(before);
            n.preview = notePreview(before);
            n.word_count = wc(before);
            n.updated_at = nowIso();
            contentRestored = true;
            messages.push("已恢复便签内容");
          }
          if (data.meta_changed && data.before_meta) {
            const bm = data.before_meta;
            n.color = bm.color ?? n.color;
            n.pinned = bm.pinned ?? n.pinned;
            n.opacity = bm.opacity ?? n.opacity;
            n.font_size = bm.font_size ?? n.font_size;
            n.tags = Array.isArray(bm.tags) ? [...bm.tags] : n.tags;
            n.remind_at = bm.remind_at ?? null;
            n.reminded = Boolean(bm.reminded);
            n.visible = bm.visible ?? n.visible;
            n.collapsed = bm.collapsed ?? n.collapsed;
            metaRestored = true;
            messages.push("已恢复便签颜色、标签、置顶和提醒");
          }
        } else {
          messages.push("原便签已不存在，未恢复内容");
        }
      }
      const created: string[] = Array.isArray(data.created) ? data.created : [];
      let removed = 0;
      for (const cid of created) {
        if (s.notes[cid]) {
          delete s.notes[cid];
          removed++;
        }
      }
      if (removed > 0) messages.push(`已删除本次新建的 ${removed} 张便签`);
      entry.undone = true;
      entry.undo_note = messages.join("；");
      save(s);
      if (contentRestored) emit("note-saved", { id: data.note_id });
      if (metaRestored) emit("note-meta-changed", { id: data.note_id });
      emit("notes-changed");
      return { messages, history_id: entry.id } satisfies T.AiApplyResult;
    }
    case "update_note_meta": {
      requireUnlocked();
      const n = s.notes[args.id];
      if (!n) throw new Error("便签不存在");
      const p: T.NoteMetaPatch = args.patch || {};
      if (p.color !== undefined) n.color = p.color;
      if (p.pinned !== undefined) n.pinned = p.pinned;
      if (p.opacity !== undefined) n.opacity = Math.min(1, Math.max(0.3, p.opacity));
      if (p.font_size !== undefined) n.font_size = Math.min(40, Math.max(10, p.font_size));
      if (p.tags !== undefined) n.tags = Array.from(new Set(p.tags.map((t) => t.trim()).filter(Boolean))).sort();
      if (p.remind_at !== undefined) {
        n.remind_at = p.remind_at.trim() || null;
        n.reminded = false;
      }
      if (p.visible !== undefined) n.visible = p.visible;
      if (p.collapsed !== undefined) n.collapsed = p.collapsed;
      save(s);
      emit("note-meta-changed", { id: n.id });
      emit("notes-changed");
      return n;
    }
    case "set_note_window_state":
      return null;
    case "hide_note": {
      const n = s.notes[args.id];
      if (n) {
        n.visible = false;
        save(s);
        emit("notes-changed");
      }
      return null;
    }
    case "open_note": {
      const n = s.notes[args.id];
      if (n) {
        n.visible = true;
        save(s);
        emit("notes-changed");
      }
      return null;
    }
    case "show_all_notes": {
      Object.values(s.notes).forEach((n) => (n.visible = true));
      save(s);
      emit("notes-changed");
      return null;
    }
    case "hide_all_notes": {
      Object.values(s.notes).forEach((n) => (n.visible = false));
      save(s);
      emit("notes-changed");
      return null;
    }
    case "toggle_all_notes": {
      const any = Object.values(s.notes).some((n) => n.visible);
      Object.values(s.notes).forEach((n) => (n.visible = !any));
      save(s);
      emit("notes-changed");
      return !any;
    }
    case "delete_note": {
      requireUnlocked();
      delete s.notes[args.id];
      save(s);
      emit("notes-changed");
      return null;
    }
    case "rename_note": {
      requireUnlocked();
      const old = s.notes[args.id];
      if (!old) throw new Error("便签不存在");
      const base = sanitizeStem(String(args.newName || "未命名"));
      let id = base;
      let i = 2;
      while (id !== old.id && s.notes[id]) id = `${base}-${i++}`;
      if (id !== old.id) {
        delete s.notes[old.id];
        old.id = id;
        s.notes[id] = old;
        save(s);
        emit("notes-changed");
      }
      return old;
    }
    case "window_ready":
    case "set_countdown_window_state":
      return null;
    case "take_manager_tab":
      return new URLSearchParams(location.search).get("tab");
    case "get_settings":
      return s.settings;
    case "save_settings": {
      const old = s.settings;
      const incoming = isPlainObject(args.settings) ? args.settings : {};
      const next: T.Settings = {
        ...old,
        ...incoming,
        lock: old.lock,
        last_backup: old.last_backup,
        data_dir: old.data_dir,
        ai: { ...old.ai, ...(isPlainObject(incoming.ai) ? incoming.ai : {}) },
      };
      next.theme = next.theme === "light" || next.theme === "dark" || next.theme === "system" ? next.theme : "system";
      next.default_color = NOTE_COLORS.includes(next.default_color) ? next.default_color : "yellow";
      next.default_opacity = Math.min(1, Math.max(0.3, Number(next.default_opacity) || old.default_opacity));
      next.default_font_size = Math.min(40, Math.max(10, Number(next.default_font_size) || old.default_font_size));
      const size = Array.isArray(next.default_size) ? next.default_size : old.default_size;
      next.default_size = [
        Math.min(1200, Math.max(180, Number(size[0]) || old.default_size[0])),
        Math.min(1200, Math.max(140, Number(size[1]) || old.default_size[1])),
      ];
      next.backup_keep = Math.min(100, Math.max(1, Number(next.backup_keep) || old.backup_keep));
      for (const key of ["hotkey_new", "hotkey_quick", "hotkey_toggle_all", "hotkey_manager"] as const) {
        next[key] = String(next[key] ?? "").trim();
        if (!next[key]) throw new Error("热键不能为空");
      }
      next.ai = {
        enabled: typeof next.ai.enabled === "boolean" ? next.ai.enabled : old.ai.enabled,
        mode: aiValidMode(next.ai.mode),
        base_url: String(next.ai.base_url ?? "").trim().replace(/\/+$/, ""),
        model: String(next.ai.model ?? "").trim(),
        api_key: String(next.ai.api_key ?? "").trim(),
      };
      if (next.ai.base_url && !validAiBase(next.ai.base_url)) {
        throw new Error(AI_BASE_ERROR);
      }
      if (Array.from(next.ai.model).length > 60) {
        throw new Error("AI 智能增强模型名太长，最多 60 个字符");
      }
      if (Array.from(next.ai.api_key).length > 200) {
        throw new Error("AI 智能增强密钥太长");
      }
      if (next.ai.base_url && next.ai.base_url !== AI_BUILTIN_BASE) {
        if (!next.ai.api_key) throw new Error(AI_KEY_ERROR);
        if (!next.ai.model) throw new Error(AI_MODEL_ERROR);
      }
      s.settings = next;
      save(s);
      emit("settings-changed", s.settings);
      return s.settings;
    }
    case "get_hotkey_errors":
      return [];
    case "set_data_dir":
      throw new Error("浏览器预览不支持修改数据目录");
    case "set_lock": {
      const enabled = Boolean(args.enabled);
      if (enabled) {
        const pw = args.password || localStorage.getItem(PW_KEY);
        if (!pw) throw new Error("密码不能为空");
        localStorage.setItem(PW_KEY, pw);
        s.settings.lock = { enabled: true, salt: "mock", hash: "mock" };
      } else {
        localStorage.removeItem(PW_KEY);
        s.settings.lock = { enabled: false, salt: "", hash: "" };
      }
      s.locked = enabled;
      save(s);
      emit(enabled ? "locked" : "unlocked");
      emit("settings-changed", s.settings);
      return s.settings;
    }
    case "unlock": {
      const ok = !s.settings.lock.enabled || String(args.password || "") === localStorage.getItem(PW_KEY);
      if (ok) {
        s.locked = false;
        save(s);
        emit("unlocked");
      }
      return ok;
    }
    case "lock_now":
      if (s.settings.lock.enabled) {
        s.locked = true;
        save(s);
        emit("locked");
      }
      return null;
    case "is_locked":
      return s.locked;
    case "list_countdowns":
      return s.locked ? [] : s.countdowns.map((c) => ({ ...c, repeat: c.repeat || "none", days: daysOf(c.date) }));
    case "save_countdown": {
      requireUnlocked();
      const inp: T.CountdownInput = args.input;
      if (!inp.title.trim()) throw new Error("标题不能为空");
      if (!/^\d{4}-\d{2}-\d{2}$/.test(inp.date)) throw new Error("日期格式应为 YYYY-MM-DD");
      const repeat = inp.repeat === "yearly" ? "yearly" : "none";
      let item = s.countdowns.find((c) => c.id === inp.id);
      if (item) {
        Object.assign(item, { title: inp.title.trim(), date: inp.date, mode: inp.mode === "elapsed" ? "elapsed" : "countdown", color: inp.color, on_desktop: inp.on_desktop, repeat, days: daysOf(inp.date) });
      } else {
        const id = `cd-${Date.now()}`;
        item = { id, title: inp.title.trim(), date: inp.date, mode: inp.mode === "elapsed" ? "elapsed" : "countdown", color: inp.color, on_desktop: inp.on_desktop, window: null, created_at: nowIso(), repeat, days: daysOf(inp.date) };
        s.countdowns.push(item);
      }
      save(s);
      emit("countdowns-changed");
      return item;
    }
    case "delete_countdown": {
      requireUnlocked();
      s.countdowns = s.countdowns.filter((c) => c.id !== args.id);
      save(s);
      emit("countdowns-changed");
      return null;
    }
    case "set_countdown_desktop": {
      const item = s.countdowns.find((c) => c.id === args.id);
      if (item) {
        item.on_desktop = Boolean(args.onDesktop);
        save(s);
        emit("countdowns-changed");
      }
      return null;
    }
    case "save_image": {
      const ext = args.ext || "png";
      const path = `images/${args.noteId}-${Date.now()}.${ext}`;
      s.images[path] = String(args.data).startsWith("data:") ? args.data : `data:image/${ext};base64,${args.data}`;
      save(s);
      return path;
    }
    case "read_image":
      return s.images[args.path] || "";
    case "data_usage": {
      const raw = JSON.stringify(s);
      const notesBytes = Object.values(s.notes).reduce((a, n) => a + byteLen(n.content), 0);
      const backupsBytes = Math.max(0, (s.settings.last_backup ? 1 : 0) * 1024);
      return {
        paths: mockPaths(),
        data_bytes: byteLen(raw),
        notes_bytes: notesBytes,
        images_bytes: byteLen(JSON.stringify(s.images)),
        backups_bytes: backupsBytes,
        backup_count: s.settings.last_backup ? 1 : 0,
        webview_bytes: 0,
        program_bytes: 0,
        note_count: Object.keys(s.notes).length,
      } satisfies T.DataUsage;
    }
    case "backup_now":
      s.settings.last_backup = nowIso();
      save(s);
      emit("data-changed");
      return "（浏览器预览）备份已完成";
    case "clear_backups":
      s.settings.last_backup = null;
      save(s);
      emit("data-changed");
      return null;
    case "clear_webview_cache":
      return 0;
    case "open_folder":
      return null;
    case "export_notes":
      return "便签贴-导出.zip";
    case "import_path":
      return { imported: 0, skipped: 0 };
    case "open_url":
      window.open(args.url, "_blank", "noopener");
      return null;
    case "open_settings":
      if (localStorage.getItem("notestick-mock-no-popup") !== "1") {
        window.open("/?view=settings", "settings", "width=860,height=720");
      }
      return null;
    case "quit_app":
    case "uninstall_app":
      return null;
    default:
      throw new Error(`mock 未实现命令：${cmd}`);
  }
}

function mockPaths(): T.PathsInfo {
  return {
    root_dir: "%APPDATA%\\便签贴",
    data_dir: "%APPDATA%\\便签贴",
    notes_dir: "%APPDATA%\\便签贴\\notes",
    backups_dir: "%APPDATA%\\便签贴\\backups",
    program_dir: "%LOCALAPPDATA%\\Programs\\便签贴",
    webview_dir: "%LOCALAPPDATA%\\com.notestick.app",
  };
}

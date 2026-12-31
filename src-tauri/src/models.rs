use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

pub const DEFAULT_COLOR: &str = "yellow";
pub const DEFAULT_OPACITY: f64 = 0.94;
pub const DEFAULT_FONT_SIZE: u32 = 15;
pub const DEFAULT_W: u32 = 280;
pub const DEFAULT_H: u32 = 300;
pub const COLORS: [&str; 7] = ["yellow", "pink", "blue", "green", "purple", "orange", "gray"];

fn default_version() -> u32 {
    1
}
fn default_true() -> bool {
    true
}
fn default_color() -> String {
    DEFAULT_COLOR.into()
}
fn default_opacity() -> f64 {
    DEFAULT_OPACITY
}
fn default_font_size() -> u32 {
    DEFAULT_FONT_SIZE
}
fn default_scale() -> f64 {
    1.0
}
fn default_size() -> [u32; 2] {
    [DEFAULT_W, DEFAULT_H]
}
fn default_theme() -> String {
    "system".into()
}
fn default_hotkey_new() -> String {
    "Ctrl+Alt+N".into()
}
fn default_hotkey_toggle() -> String {
    "Ctrl+Alt+H".into()
}
fn default_hotkey_manager() -> String {
    "Ctrl+Alt+M".into()
}
fn default_backup_keep() -> u32 {
    10
}
fn default_mode() -> String {
    "countdown".into()
}
fn default_repeat() -> String {
    "none".into()
}
fn default_hotkey_quick() -> String {
    "Ctrl+Alt+Q".into()
}
fn default_ai_mode() -> String {
    "standard".into()
}

/// AI 智能增强设置：默认用内置免费模型（讯飞星火 lite），接口地址 / 模型 / 密钥留空就用内置。
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct AiSettings {
    #[serde(default = "default_true")]
    pub enabled: bool,
    #[serde(default = "default_ai_mode")]
    pub mode: String,
    #[serde(default)]
    pub base_url: String,
    #[serde(default)]
    pub model: String,
    #[serde(default)]
    pub api_key: String,
}

impl Default for AiSettings {
    fn default() -> Self {
        Self {
            enabled: true,
            mode: default_ai_mode(),
            base_url: String::new(),
            model: String::new(),
            api_key: String::new(),
        }
    }
}

/// AI 智能增强生成的操作计划：先生成 DSL，再复核授权。
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct AiPlan {
    pub mode: String,
    pub plan: String,
    pub review: String,
    pub authorized: bool,
    pub rounds: u32,
    /// 严格选项选择得到的选项代号（计划生成时为空）
    #[serde(default)]
    pub choice: String,
}

/// AI 智能增强确认执行后的结果消息。
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct AiApplyResult {
    pub messages: Vec<String>,
    #[serde(default)]
    pub history_id: String,
}

/// AI 智能增强的操作留痕：每次执行 / 一键智能整理写一条，可撤回。
#[derive(Serialize, Deserialize, Clone, Debug, Default)]
pub struct AiHistoryEntry {
    #[serde(default)]
    pub id: String,
    /// 本地时间 %Y-%m-%d %H:%M:%S
    #[serde(default)]
    pub at: String,
    #[serde(default)]
    pub instruction: String,
    #[serde(default)]
    pub mode: String,
    #[serde(default)]
    pub plan: String,
    #[serde(default)]
    pub review: String,
    #[serde(default)]
    pub authorized: bool,
    #[serde(default)]
    pub rounds: u32,
    #[serde(default)]
    pub choice: String,
    #[serde(default)]
    pub messages: Vec<String>,
    #[serde(default)]
    pub undoable: bool,
    #[serde(default)]
    pub undone: bool,
    #[serde(default)]
    pub undo_note: String,
    /// 内部 JSON 字符串：撤回所需的便签快照
    #[serde(default)]
    pub undo_data: String,
}

#[derive(Serialize, Deserialize, Clone, Debug, Default)]
pub struct AiHistoryFile {
    #[serde(default = "default_version")]
    pub version: u32,
    #[serde(default)]
    pub entries: Vec<AiHistoryEntry>,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct WindowState {
    pub x: i32,
    pub y: i32,
    pub w: u32,
    pub h: u32,
    #[serde(default)]
    pub expanded_w: Option<u32>,
    #[serde(default)]
    pub monitor: String,
    #[serde(default = "default_scale")]
    pub scale: f64,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct NoteMeta {
    #[serde(default = "default_color")]
    pub color: String,
    #[serde(default = "default_true")]
    pub pinned: bool,
    #[serde(default = "default_opacity")]
    pub opacity: f64,
    #[serde(default = "default_font_size")]
    pub font_size: u32,
    #[serde(default)]
    pub tags: Vec<String>,
    #[serde(default)]
    pub remind_at: Option<String>,
    #[serde(default)]
    pub reminded: bool,
    #[serde(default = "default_true")]
    pub visible: bool,
    #[serde(default)]
    pub collapsed: bool,
    #[serde(default)]
    pub window: Option<WindowState>,
    #[serde(default)]
    pub created_at: String,
    #[serde(default)]
    pub updated_at: String,
}

impl Default for NoteMeta {
    fn default() -> Self {
        Self {
            color: default_color(),
            pinned: true,
            opacity: DEFAULT_OPACITY,
            font_size: DEFAULT_FONT_SIZE,
            tags: Vec::new(),
            remind_at: None,
            reminded: false,
            visible: true,
            collapsed: false,
            window: None,
            created_at: String::new(),
            updated_at: String::new(),
        }
    }
}

#[derive(Serialize, Deserialize, Clone, Debug, Default)]
pub struct MetaFile {
    #[serde(default = "default_version")]
    pub version: u32,
    #[serde(default)]
    pub notes: BTreeMap<String, NoteMeta>,
}

#[derive(Serialize, Deserialize, Clone, Debug, Default)]
pub struct LockConfig {
    #[serde(default)]
    pub enabled: bool,
    #[serde(default)]
    pub salt: String,
    #[serde(default)]
    pub hash: String,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct Settings {
    #[serde(default = "default_version")]
    pub version: u32,
    #[serde(default = "default_theme")]
    pub theme: String,
    #[serde(default = "default_color")]
    pub default_color: String,
    #[serde(default = "default_opacity")]
    pub default_opacity: f64,
    #[serde(default = "default_true")]
    pub default_pinned: bool,
    #[serde(default = "default_size")]
    pub default_size: [u32; 2],
    #[serde(default = "default_font_size")]
    pub default_font_size: u32,
    #[serde(default = "default_true")]
    pub autostart: bool,
    #[serde(default = "default_true")]
    pub dock_edge: bool,
    #[serde(default = "default_hotkey_new")]
    pub hotkey_new: String,
    #[serde(default = "default_hotkey_toggle")]
    pub hotkey_toggle_all: String,
    #[serde(default = "default_hotkey_manager")]
    pub hotkey_manager: String,
    #[serde(default)]
    pub data_dir: String,
    #[serde(default = "default_backup_keep")]
    pub backup_keep: u32,
    #[serde(default)]
    pub last_backup: Option<String>,
    #[serde(default)]
    pub lock: LockConfig,
    #[serde(default)]
    pub ai: AiSettings,
    #[serde(default = "default_hotkey_quick")]
    pub hotkey_quick: String,
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            version: 1,
            theme: default_theme(),
            default_color: default_color(),
            default_opacity: DEFAULT_OPACITY,
            default_pinned: true,
            default_size: default_size(),
            default_font_size: DEFAULT_FONT_SIZE,
            autostart: true,
            dock_edge: true,
            hotkey_new: default_hotkey_new(),
            hotkey_toggle_all: default_hotkey_toggle(),
            hotkey_manager: default_hotkey_manager(),
            data_dir: String::new(),
            backup_keep: default_backup_keep(),
            last_backup: None,
            lock: LockConfig::default(),
            ai: AiSettings::default(),
            hotkey_quick: default_hotkey_quick(),
        }
    }
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct Countdown {
    pub id: String,
    pub title: String,
    /// YYYY-MM-DD
    pub date: String,
    #[serde(default = "default_mode")]
    pub mode: String,
    #[serde(default = "default_color")]
    pub color: String,
    #[serde(default)]
    pub on_desktop: bool,
    #[serde(default)]
    pub window: Option<WindowState>,
    #[serde(default)]
    pub created_at: String,
    /// none / yearly（每年同一天重复）
    #[serde(default = "default_repeat")]
    pub repeat: String,
}

#[derive(Serialize, Deserialize, Clone, Debug, Default)]
pub struct CountdownFile {
    #[serde(default = "default_version")]
    pub version: u32,
    #[serde(default)]
    pub items: Vec<Countdown>,
}

#[derive(Serialize, Deserialize, Clone, Debug, Default)]
pub struct NoteMetaPatch {
    #[serde(default)]
    pub color: Option<String>,
    #[serde(default)]
    pub pinned: Option<bool>,
    #[serde(default)]
    pub opacity: Option<f64>,
    #[serde(default)]
    pub font_size: Option<u32>,
    #[serde(default)]
    pub tags: Option<Vec<String>>,
    /// Some("") 表示清除提醒
    #[serde(default)]
    pub remind_at: Option<String>,
    #[serde(default)]
    pub visible: Option<bool>,
    #[serde(default)]
    pub collapsed: Option<bool>,
}

#[derive(Serialize, Clone, Debug)]
pub struct NoteListItem {
    pub id: String,
    pub title: String,
    pub preview: String,
    pub created_at: String,
    pub updated_at: String,
    pub color: String,
    pub pinned: bool,
    pub tags: Vec<String>,
    pub remind_at: Option<String>,
    pub reminded: bool,
    pub visible: bool,
    pub word_count: usize,
}

#[derive(Serialize, Clone, Debug)]
pub struct NoteDto {
    pub id: String,
    pub content: String,
    pub title: String,
    pub preview: String,
    pub created_at: String,
    pub updated_at: String,
    pub color: String,
    pub pinned: bool,
    pub opacity: f64,
    pub font_size: u32,
    pub tags: Vec<String>,
    pub remind_at: Option<String>,
    pub reminded: bool,
    pub visible: bool,
    pub collapsed: bool,
    pub window: Option<WindowState>,
    pub word_count: usize,
}

#[derive(Serialize, Clone, Debug)]
pub struct CountdownDto {
    pub id: String,
    pub title: String,
    pub date: String,
    pub mode: String,
    pub color: String,
    pub on_desktop: bool,
    pub window: Option<WindowState>,
    pub created_at: String,
    pub days: i64,
    pub repeat: String,
}

#[derive(Serialize, Clone, Debug)]
pub struct PathsInfo {
    pub root_dir: String,
    pub data_dir: String,
    pub notes_dir: String,
    pub backups_dir: String,
    pub program_dir: String,
    pub webview_dir: String,
}

#[derive(Serialize, Clone, Debug)]
pub struct DataUsage {
    pub paths: PathsInfo,
    pub data_bytes: u64,
    pub notes_bytes: u64,
    pub images_bytes: u64,
    pub backups_bytes: u64,
    pub backup_count: usize,
    pub webview_bytes: u64,
    pub program_bytes: u64,
    pub note_count: usize,
}

#[derive(Serialize, Clone, Debug)]
pub struct Bootstrap {
    pub settings: Settings,
    pub notes: Vec<NoteListItem>,
    pub countdowns: Vec<CountdownDto>,
    pub paths: PathsInfo,
    pub version: String,
    pub locked: bool,
}

#[derive(Deserialize, Clone, Debug)]
pub struct CountdownInput {
    #[serde(default)]
    pub id: Option<String>,
    pub title: String,
    pub date: String,
    #[serde(default = "default_mode")]
    pub mode: String,
    #[serde(default = "default_color")]
    pub color: String,
    #[serde(default)]
    pub on_desktop: bool,
    #[serde(default)]
    pub repeat: Option<String>,
}

#[derive(Serialize, Clone, Debug)]
pub struct ImportResult {
    pub imported: usize,
    pub skipped: usize,
}

#[derive(Serialize, Clone, Debug)]
pub struct HistoryItem {
    /// 快照编号，格式 20270101-120000-123
    pub at: String,
    pub size: u64,
    pub preview: String,
}

pub fn valid_color(c: &str) -> String {
    if COLORS.contains(&c) {
        c.to_string()
    } else {
        DEFAULT_COLOR.to_string()
    }
}

pub fn note_title_short(s: &str, max: usize) -> String {
    let t: String = s.chars().take(max).collect();
    if s.chars().count() > max {
        format!("{t}…")
    } else {
        t
    }
}

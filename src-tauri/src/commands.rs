use crate::ai;
use crate::dsl;
use crate::install;
use crate::models::*;
use crate::paths;
use crate::state::AppState;
use crate::store::{note_title, template_content, welcome_content, Store};
use crate::tray;
use crate::windows;
use base64::Engine;
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use std::sync::atomic::Ordering;
use tauri::{AppHandle, Emitter, Manager, State};
use tauri_plugin_opener::OpenerExt;

fn locked(state: &State<'_, AppState>) -> bool {
    state.locked.load(Ordering::Relaxed)
}

fn lock_store<'a>(state: &'a State<'_, AppState>) -> Result<std::sync::MutexGuard<'a, Store>, String> {
    state.store.lock().map_err(|_| "数据被占用，请重试".to_string())
}

fn refresh_notes(app: &AppHandle) {
    let _ = tray::rebuild(app);
    let _ = app.emit("notes-changed", ());
}

fn refresh_countdowns(app: &AppHandle) {
    let _ = app.emit("countdowns-changed", ());
}

#[tauri::command]
pub fn bootstrap(state: State<'_, AppState>) -> Result<Bootstrap, String> {
    let mut store = lock_store(&state)?;
    let is_locked = locked(&state);
    let notes = if is_locked { Vec::new() } else { store.list_notes() };
    let countdowns = if is_locked { Vec::new() } else { store.list_countdowns() };
    Ok(Bootstrap {
        settings: store.settings.clone(),
        notes,
        countdowns,
        paths: store.paths_info(),
        version: env!("CARGO_PKG_VERSION").to_string(),
        locked: is_locked,
    })
}

#[tauri::command]
pub fn list_notes(state: State<'_, AppState>) -> Result<Vec<NoteListItem>, String> {
    if locked(&state) {
        return Ok(Vec::new());
    }
    let mut store = lock_store(&state)?;
    Ok(store.list_notes())
}

#[tauri::command]
pub fn search_notes(state: State<'_, AppState>, query: String, tag: Option<String>) -> Result<Vec<NoteListItem>, String> {
    if locked(&state) {
        return Ok(Vec::new());
    }
    let mut store = lock_store(&state)?;
    Ok(store.search_notes(&query, tag.as_deref()))
}

#[tauri::command]
pub fn get_note(state: State<'_, AppState>, id: String) -> Result<NoteDto, String> {
    if locked(&state) {
        return Err("已锁定".into());
    }
    let store = lock_store(&state)?;
    store.get_note(&id)
}

pub fn create_note_internal(
    app: &AppHandle,
    content: Option<String>,
    color: Option<String>,
    template: Option<String>,
) -> Result<NoteDto, String> {
    let state = app.state::<AppState>();
    if locked(&state) {
        return Err("已锁定".into());
    }
    let text = content.unwrap_or_else(|| match template.as_deref() {
        Some("welcome") => welcome_content(),
        Some(t) => template_content(t),
        None => String::new(),
    });
    let (dto, meta) = {
        let mut store = lock_store(&state)?;
        let dto = store.create_note(Some(text), color)?;
        let meta = store.meta.notes.get(&dto.id).cloned().unwrap_or_default();
        (dto, meta)
    };
    *state.focus_on_ready.lock().unwrap() = Some(format!("note-{}", dto.id));
    windows::create_note_window(app, &dto.id, &meta)?;
    refresh_notes(app);
    Ok(dto)
}

#[tauri::command]
pub fn create_note(
    app: AppHandle,
    state: State<'_, AppState>,
    content: Option<String>,
    color: Option<String>,
    template: Option<String>,
) -> Result<NoteDto, String> {
    let _ = &state;
    create_note_internal(&app, content, color, template)
}

#[tauri::command]
pub fn save_note(app: AppHandle, state: State<'_, AppState>, id: String, content: String) -> Result<NoteDto, String> {
    if locked(&state) {
        return Err("已锁定".into());
    }
    let (dto, title_changed) = {
        let mut store = lock_store(&state)?;
        let old_title = store.read_content(&id).map(|c| note_title(&c)).unwrap_or_default();
        let dto = store.save_note(&id, &content)?;
        let changed = dto.title != old_title;
        (dto, changed)
    };
    let _ = app.emit("note-saved", serde_json::json!({ "id": id }));
    if title_changed {
        let _ = tray::rebuild(&app);
    }
    Ok(dto)
}

#[tauri::command]
pub fn update_note_meta(app: AppHandle, state: State<'_, AppState>, id: String, patch: NoteMetaPatch) -> Result<NoteDto, String> {
    if locked(&state) {
        return Err("已锁定".into());
    }
    let pinned = patch.pinned;
    let visible = patch.visible;
    let (dto, meta) = {
        let mut store = lock_store(&state)?;
        let dto = store.update_meta(&id, patch)?;
        let meta = store.meta.notes.get(&id).cloned().unwrap_or_default();
        (dto, meta)
    };
    if let Some(p) = pinned {
        if let Some(win) = app.get_webview_window(&format!("note-{id}")) {
            let _ = win.set_always_on_top(p);
        }
    }
    if let Some(v) = visible {
        if v {
            windows::create_note_window(&app, &id, &meta)?;
        } else {
            windows::hide_window(&app, &format!("note-{id}"));
        }
        refresh_notes(&app);
    }
    let _ = app.emit("note-meta-changed", serde_json::json!({ "id": id }));
    Ok(dto)
}

#[tauri::command]
pub fn set_note_window_state(state: State<'_, AppState>, id: String, win_state: WindowState) -> Result<(), String> {
    let mut store = lock_store(&state)?;
    store.set_window_state(&id, win_state)
}

#[tauri::command]
pub fn hide_note(app: AppHandle, state: State<'_, AppState>, id: String) -> Result<(), String> {
    if locked(&state) {
        return Ok(());
    }
    {
        let mut store = lock_store(&state)?;
        store.update_meta(
            &id,
            NoteMetaPatch {
                visible: Some(false),
                ..Default::default()
            },
        )?;
    }
    windows::hide_window(&app, &format!("note-{id}"));
    refresh_notes(&app);
    Ok(())
}

pub fn open_note_internal(app: &AppHandle, id: &str) -> Result<(), String> {
    let state = app.state::<AppState>();
    let meta = {
        let mut store = lock_store(&state)?;
        store.update_meta(
            id,
            NoteMetaPatch {
                visible: Some(true),
                ..Default::default()
            },
        )?;
        store.meta.notes.get(id).cloned().unwrap_or_default()
    };
    windows::create_note_window(app, id, &meta)?;
    refresh_notes(app);
    Ok(())
}

#[tauri::command]
pub fn open_note(app: AppHandle, state: State<'_, AppState>, id: String) -> Result<(), String> {
    let _ = &state;
    open_note_internal(&app, &id)
}

pub fn show_all_internal(app: &AppHandle) -> Result<(), String> {
    let state = app.state::<AppState>();
    let metas: Vec<(String, NoteMeta)> = {
        let mut store = lock_store(&state)?;
        let ids: Vec<String> = store.list_notes().into_iter().map(|n| n.id).collect();
        for id in &ids {
            if let Some(m) = store.meta.notes.get_mut(id) {
                m.visible = true;
            }
        }
        store.save_meta_file()?;
        ids.into_iter()
            .filter_map(|id| store.meta.notes.get(&id).map(|m| (id, m.clone())))
            .collect()
    };
    for (id, meta) in metas {
        let _ = windows::create_note_window(app, &id, &meta);
    }
    refresh_notes(app);
    Ok(())
}

pub fn hide_all_internal(app: &AppHandle) -> Result<(), String> {
    let state = app.state::<AppState>();
    let ids: Vec<String> = {
        let mut store = lock_store(&state)?;
        let ids: Vec<String> = store.meta.notes.keys().cloned().collect();
        for id in &ids {
            if let Some(m) = store.meta.notes.get_mut(id) {
                m.visible = false;
            }
        }
        store.save_meta_file()?;
        ids
    };
    for id in ids {
        windows::hide_window(app, &format!("note-{id}"));
    }
    refresh_notes(app);
    Ok(())
}

#[tauri::command]
pub fn show_all_notes(app: AppHandle, state: State<'_, AppState>) -> Result<(), String> {
    let _ = &state;
    show_all_internal(&app)
}

#[tauri::command]
pub fn hide_all_notes(app: AppHandle, state: State<'_, AppState>) -> Result<(), String> {
    let _ = &state;
    hide_all_internal(&app)
}

pub fn toggle_all_internal(app: &AppHandle) -> Result<bool, String> {
    let state = app.state::<AppState>();
    let any_visible = {
        let mut store = lock_store(&state)?;
        store.list_notes().iter().any(|n| n.visible)
    };
    if any_visible {
        hide_all_internal(app)?;
        Ok(false)
    } else {
        show_all_internal(app)?;
        Ok(true)
    }
}

#[tauri::command]
pub fn toggle_all_notes(app: AppHandle, state: State<'_, AppState>) -> Result<bool, String> {
    let _ = &state;
    toggle_all_internal(&app)
}

#[tauri::command]
pub fn delete_note(app: AppHandle, state: State<'_, AppState>, id: String, permanent: Option<bool>) -> Result<(), String> {
    if locked(&state) {
        return Err("已锁定".into());
    }
    {
        let mut store = lock_store(&state)?;
        store.delete_note(&id, !permanent.unwrap_or(false))?;
    }
    windows::close_window(&app, &format!("note-{id}"));
    refresh_notes(&app);
    Ok(())
}

#[tauri::command]
pub fn rename_note(app: AppHandle, state: State<'_, AppState>, id: String, new_name: String) -> Result<NoteDto, String> {
    if locked(&state) {
        return Err("已锁定".into());
    }
    let (dto, meta) = {
        let mut store = lock_store(&state)?;
        let dto = store.rename_note(&id, &new_name)?;
        let meta = store.meta.notes.get(&dto.id).cloned().unwrap_or_default();
        (dto, meta)
    };
    if dto.id != id {
        windows::close_window(&app, &format!("note-{id}"));
        windows::create_note_window(&app, &dto.id, &meta)?;
    }
    refresh_notes(&app);
    Ok(dto)
}

#[tauri::command]
pub fn window_ready(app: AppHandle, label: String) {
    if let Some(win) = app.get_webview_window(&label) {
        let _ = win.show();
        let state = app.state::<AppState>();
        let mut focus = state.focus_on_ready.lock().unwrap();
        if focus.as_deref() == Some(label.as_str()) {
            let _ = win.set_focus();
            *focus = None;
        }
    }
}

#[tauri::command]
pub fn take_manager_tab(state: State<'_, AppState>) -> Option<String> {
    state.pending_manager_tab.lock().unwrap().take()
}

#[tauri::command]
pub fn get_settings(state: State<'_, AppState>) -> Result<Settings, String> {
    let store = lock_store(&state)?;
    Ok(store.settings.clone())
}

#[tauri::command]
pub fn save_settings(app: AppHandle, state: State<'_, AppState>, settings: Settings) -> Result<Settings, String> {
    let (saved, old) = {
        let mut store = lock_store(&state)?;
        let old = store.settings.clone();
        let saved = store.update_settings(settings)?;
        (saved, old)
    };
    if old.autostart != saved.autostart {
        let target = install::shortcut_target();
        if let Err(e) = install::refresh_startup_shortcut(saved.autostart, &target) {
            install::log_startup(&format!("更新启动快捷方式失败: {e}"));
        }
    }
    if old.hotkey_new != saved.hotkey_new
        || old.hotkey_toggle_all != saved.hotkey_toggle_all
        || old.hotkey_manager != saved.hotkey_manager
        || old.hotkey_quick != saved.hotkey_quick
    {
        crate::register_hotkeys(&app, &saved);
    }
    let _ = app.emit("settings-changed", &saved);
    Ok(saved)
}

#[tauri::command]
pub fn get_hotkey_errors(state: State<'_, AppState>) -> Vec<String> {
    state.hotkey_errors.lock().unwrap().clone()
}

#[tauri::command]
pub fn set_data_dir(app: AppHandle, state: State<'_, AppState>, dir: String) -> Result<Settings, String> {
    let saved = {
        let mut store = lock_store(&state)?;
        store.set_data_dir(&dir)?
    };
    refresh_notes(&app);
    let _ = app.emit("settings-changed", &saved);
    Ok(saved)
}

#[tauri::command]
pub fn set_lock(app: AppHandle, state: State<'_, AppState>, enabled: bool, password: Option<String>) -> Result<Settings, String> {
    let saved = {
        let mut store = lock_store(&state)?;
        store.set_lock(enabled, password)?;
        store.settings.clone()
    };
    state.locked.store(enabled, Ordering::SeqCst);
    let _ = app.emit(if enabled { "locked" } else { "unlocked" }, ());
    let _ = app.emit("settings-changed", &saved);
    Ok(saved)
}

#[tauri::command]
pub fn unlock(app: AppHandle, state: State<'_, AppState>, password: String) -> Result<bool, String> {
    let ok = {
        let store = lock_store(&state)?;
        store.verify_password(&password)
    };
    if ok {
        state.locked.store(false, Ordering::SeqCst);
        let _ = app.emit("unlocked", ());
    }
    Ok(ok)
}

#[tauri::command]
pub fn lock_now(app: AppHandle, state: State<'_, AppState>) {
    let enabled = {
        let store = state.store.lock().map(|s| s.settings.lock.enabled).unwrap_or(false);
        store
    };
    if enabled {
        state.locked.store(true, Ordering::SeqCst);
        let _ = app.emit("locked", ());
    }
}

#[tauri::command]
pub fn is_locked(state: State<'_, AppState>) -> bool {
    locked(&state)
}

pub fn open_quick_capture_internal(app: &AppHandle) -> Result<(), String> {
    let state = app.state::<AppState>();
    if locked(&state) {
        return Err("已锁定".into());
    }
    windows::open_quick_capture(app)
}

#[tauri::command]
pub fn open_quick_capture(app: AppHandle) -> Result<(), String> {
    open_quick_capture_internal(&app)
}

#[tauri::command]
pub fn quick_close(app: AppHandle) -> Result<(), String> {
    windows::hide_window(&app, windows::QUICK_LABEL);
    Ok(())
}

#[tauri::command]
pub fn quick_save(app: AppHandle, state: State<'_, AppState>, content: String) -> Result<NoteDto, String> {
    let _ = &state;
    let text = content.trim().to_string();
    if text.is_empty() {
        return Err("写点什么再保存".into());
    }
    let dto = create_note_internal(&app, Some(text), None, None)?;
    windows::hide_window(&app, windows::QUICK_LABEL);
    Ok(dto)
}

#[tauri::command]
pub fn list_note_history(state: State<'_, AppState>, id: String) -> Result<Vec<HistoryItem>, String> {
    if locked(&state) {
        return Err("已锁定".into());
    }
    let store = lock_store(&state)?;
    Ok(store.list_history(&id))
}

#[tauri::command]
pub fn restore_note_history(app: AppHandle, state: State<'_, AppState>, id: String, at: String) -> Result<NoteDto, String> {
    if locked(&state) {
        return Err("已锁定".into());
    }
    let dto = {
        let mut store = lock_store(&state)?;
        store.restore_history(&id, &at)?
    };
    let _ = app.emit("note-saved", serde_json::json!({ "id": id }));
    refresh_notes(&app);
    Ok(dto)
}

#[tauri::command]
pub async fn ai_organize_note(app: AppHandle, state: State<'_, AppState>, id: String, mode: Option<String>) -> Result<String, String> {
    if locked(&state) {
        return Err("已锁定".into());
    }
    let (content, ai) = {
        let store = lock_store(&state)?;
        let content = store.read_content(&id)?;
        (content, store.settings.ai.clone())
    };
    let _ = app;
    let text: String = content.chars().take(6000).collect();
    if text.trim().is_empty() {
        return Err("这张便签还是空的".into());
    }
    let todos = mode.as_deref() == Some("todos");
    let base = if todos {
        "你是一个中文助手。从用户的便签里提取可以执行的事项，每行一条，用 - [ ] 开头，尽量保留原文用词。没有事项就回复「没有找到待办事项」。输出纯文本，不要解释。"
    } else {
        "你是一个中文助手。把用户的便签整理成 3 到 6 条要点，每条一行，用 1. 2. 3. 编号。保留关键数字和名称，不编造。输出纯文本，不要 Markdown 星号或井号，不要解释。"
    };
    let system = format!("{base}\n{}", ai::DATA_DECL);
    let user = ai::wrap_data(&text);
    tauri::async_runtime::spawn_blocking(move || crate::ai::chat(&ai, &system, &user))
        .await
        .map_err(|e| format!("AI 智能增强调用失败: {e}"))?
}

fn note_system_prompt(content: &str, meta: &NoteMeta) -> String {
    let decl = ai::DATA_DECL;
    let tags = if meta.tags.is_empty() {
        "无".to_string()
    } else {
        ai::wrap_data(&meta.tags.join("、"))
    };
    let remind = meta.remind_at.clone().unwrap_or_else(|| "无".into());
    let text = if content.trim().is_empty() { "（空白）" } else { content };
    let data = ai::wrap_data(text);
    let title = ai::wrap_data(&note_title(content));
    format!(
        "你是一个中文便签助手。根据用户指令，只输出对当前便签的操作计划（DSL），每行一个操作，不要解释，不要 Markdown 围栏。\n\
{decl}。\n\
可用操作（作用于当前便签）：\n\
append \"文本\"            追加到便签末尾\n\
prepend \"文本\"           插入到便签开头\n\
replace \"旧\" -> \"新\"     全文替换\n\
tag \"标签1\" \"标签2\"      设置标签（覆盖；不写参数表示清空）\n\
color <yellow|pink|blue|green|purple|orange|gray>\n\
pin <true|false>\n\
remind <分钟数|off>        N 分钟后提醒；off 清除\n\
create \"内容\"            新建一张便签\n\
delete                   删除当前便签到回收站\n\
可用颜色：yellow、pink、blue、green、purple、orange、gray。\n\
当前便签标题：{}\n\
当前便签颜色：{}；标签：{}；置顶：{}；提醒：{}\n\
当前便签内容（最多 4000 字）：\n{}\n\
只输出 DSL，每行一个操作，不要输出解释或多余文字。",
        title, meta.color, tags, meta.pinned, remind, data
    )
}

#[tauri::command]
pub async fn ai_plan_note(state: State<'_, AppState>, id: String, instruction: String) -> Result<AiPlan, String> {
    if locked(&state) {
        return Err("已锁定".into());
    }
    let instruction = instruction.trim().to_string();
    if instruction.is_empty() {
        return Err("请先写一句想让 AI 智能增强做的事".into());
    }
    if instruction.chars().count() > 500 {
        return Err("指令太长了，最多 500 字".into());
    }
    let (content, ai_settings, meta) = {
        let store = lock_store(&state)?;
        let content = store.read_content(&id)?;
        let meta = store.meta.notes.get(&id).cloned().unwrap_or_default();
        (content, store.settings.ai.clone(), meta)
    };
    let text: String = content.chars().take(4000).collect();
    let system = note_system_prompt(&text, &meta);
    let user = format!("用户指令：{instruction}");
    tauri::async_runtime::spawn_blocking(move || {
        ai::run_plan_checked(&ai_settings, &system, &user, |p| dsl::parse_plan(p).map(|_| ()))
    })
    .await
    .map_err(|e| format!("AI 智能增强调用失败: {e}"))?
}

/// 撤回一条 AI 操作记录所需的数据（内部 JSON 字符串）。
#[derive(Serialize, Deserialize, Clone, Debug, Default)]
pub struct AiUndoData {
    #[serde(default)]
    pub note_id: String,
    #[serde(default)]
    pub before_content: Option<String>,
    #[serde(default)]
    pub before_meta: Option<NoteMeta>,
    #[serde(default)]
    pub created: Vec<String>,
    #[serde(default)]
    pub content_changed: bool,
    #[serde(default)]
    pub meta_changed: bool,
    #[serde(default)]
    pub deleted: bool,
    #[serde(default)]
    pub deleted_content: Option<String>,
    #[serde(default)]
    pub deleted_meta: Option<NoteMeta>,
}

fn dsl_escape(text: &str) -> String {
    text.replace('\\', "\\\\")
        .replace('"', "\\\"")
        .replace('\n', "\\n")
        .replace('\t', "\\t")
}

fn new_history_id(store: &Store) -> String {
    let base = format!("h-{}", chrono::Local::now().timestamp_millis());
    if !store.ai_history.iter().any(|e| e.id == base) {
        return base;
    }
    for i in 2..1000 {
        let cand = format!("{base}-{i}");
        if !store.ai_history.iter().any(|e| e.id == cand) {
            return cand;
        }
    }
    base
}

fn now_history_at() -> String {
    chrono::Local::now().format("%Y-%m-%d %H:%M:%S").to_string()
}

fn truncate_chars(s: &str, max: usize) -> String {
    s.chars().take(max).collect()
}

fn quick_items(choice: &str, text: &str) -> (usize, &'static str) {
    let lines: Vec<&str> = text.lines().map(|l| l.trim()).filter(|l| !l.is_empty()).collect();
    let todos = lines
        .iter()
        .filter(|l| l.starts_with("- [ ]") || l.starts_with("- [x]") || l.starts_with("- [X]"))
        .count();
    match choice {
        "summary" => {
            let numbered = lines
                .iter()
                .filter(|l| l.chars().next().map(|c| c.is_ascii_digit()).unwrap_or(false))
                .count();
            (if numbered > 0 { numbered } else { lines.len() }, "要点")
        }
        "todos" => (if todos > 0 { todos } else { lines.len() }, "待办"),
        _ => (lines.len(), "内容"),
    }
}

#[tauri::command]
pub fn ai_apply_note(
    app: AppHandle,
    state: State<'_, AppState>,
    id: String,
    instruction: String,
    plan: AiPlan,
) -> Result<AiApplyResult, String> {
    if locked(&state) {
        return Err("已锁定".into());
    }
    if plan.plan.trim().is_empty() {
        return Err("计划里没有可执行的操作".into());
    }
    let ops = dsl::parse_plan(&plan.plan)?;
    if ops.is_empty() {
        return Err("计划里没有可执行的操作".into());
    }
    let (outcome, created_metas, history_id) = {
        let mut store = lock_store(&state)?;
        let outcome = dsl::apply_ops(&mut store, &id, &ops)?;
        let metas: Vec<(String, NoteMeta)> = outcome
            .created
            .iter()
            .filter_map(|nid| store.meta.notes.get(nid).map(|m| (nid.clone(), m.clone())))
            .collect();
        let undo = AiUndoData {
            note_id: id.clone(),
            before_content: Some(outcome.before_content.clone()),
            before_meta: outcome.before_meta.clone(),
            created: outcome.created.clone(),
            content_changed: outcome.content_changed,
            meta_changed: outcome.meta_changed,
            deleted: outcome.deleted,
            deleted_content: outcome.deleted_content.clone(),
            deleted_meta: outcome.deleted_meta.clone(),
        };
        let undo_data = serde_json::to_string(&undo).map_err(|e| format!("序列化失败: {e}"))?;
        let hid = new_history_id(&store);
        let entry = AiHistoryEntry {
            id: hid.clone(),
            at: now_history_at(),
            instruction: truncate_chars(instruction.trim(), 500),
            mode: plan.mode.clone(),
            plan: plan.plan.clone(),
            review: plan.review.clone(),
            authorized: plan.authorized,
            rounds: plan.rounds,
            choice: plan.choice.clone(),
            messages: outcome.messages.clone(),
            undoable: true,
            undone: false,
            undo_note: String::new(),
            undo_data,
        };
        store.add_ai_history(entry)?;
        (outcome, metas, hid)
    };
    for (nid, meta) in &created_metas {
        *state.focus_on_ready.lock().unwrap() = Some(format!("note-{nid}"));
        let _ = windows::create_note_window(&app, nid, meta);
    }
    if outcome.deleted {
        windows::close_window(&app, &format!("note-{id}"));
    }
    if outcome.content_changed && !outcome.deleted {
        let _ = app.emit("note-saved", serde_json::json!({ "id": id }));
    }
    if outcome.meta_changed {
        let _ = app.emit("note-meta-changed", serde_json::json!({ "id": id }));
    }
    refresh_notes(&app);
    Ok(AiApplyResult {
        messages: outcome.messages,
        history_id,
    })
}

const QUICK_SUMMARY_SYSTEM: &str = "你是一个中文助手。把用户的便签整理成 3 到 6 条要点，每条一行，用 1. 2. 3. 编号。保留关键数字和名称，不编造。输出纯文本，不要 Markdown 星号或井号，不要解释。";
const QUICK_TODOS_SYSTEM: &str = "你是一个中文助手。从用户的便签里提取可以执行的事项，每行一条，用 - [ ] 开头，尽量保留原文用词。没有事项就回复「没有找到待办事项」。输出纯文本，不要解释。";
const QUICK_BOTH_SYSTEM: &str = "你是一个中文助手。先整理 3 到 6 条编号要点（用 1. 2. 3. 编号），再另起一行用「待办」作小标题列出可执行事项（每行用 - [ ] 开头）。保留关键数字和名称，不编造。输出纯文本，不要 Markdown 星号或井号，不要解释。";

/// 一键智能整理：先用严格提示词让 AI 从 3 个选项里选 1 个，再按选择用固定提示词生成内容追加到便签。
#[tauri::command]
pub async fn ai_quick_note(app: AppHandle, state: State<'_, AppState>, id: String) -> Result<AiApplyResult, String> {
    if locked(&state) {
        return Err("已锁定".into());
    }
    let (content, ai_settings) = {
        let store = lock_store(&state)?;
        let content = store.read_content(&id)?;
        (content, store.settings.ai.clone())
    };
    if content.trim().is_empty() {
        return Err("这张便签还是空的".into());
    }
    if !ai_settings.enabled {
        return Err("AI 智能增强未开启，请到 设置 → AI 智能增强 打开".into());
    }
    let text: String = content.chars().take(4000).collect();
    let text_for_call = text.clone();
    let ai_for_call = ai_settings.clone();
    let (choice, generated, choose_attempts) = tauri::async_runtime::spawn_blocking(move || -> Result<(String, String, u32), String> {
        let options = [("summary", "总结要点"), ("todos", "提取待办"), ("both", "要点+待办")];
        let question = format!("请判断下面这段便签最适合整理成哪一类结果：\n{}", ai::wrap_data(&text_for_call));
        let (choice, attempts) = ai::run_choose(&ai_for_call, &question, &options)?;
        let system = match choice.as_str() {
            "summary" => QUICK_SUMMARY_SYSTEM,
            "todos" => QUICK_TODOS_SYSTEM,
            _ => QUICK_BOTH_SYSTEM,
        };
        let system = format!("{system}\n{}", ai::DATA_DECL);
        let user = ai::wrap_data(&text_for_call);
        let out = ai::chat(&ai_for_call, &system, &user)?;
        let cleaned = out.trim().to_string();
        if cleaned.is_empty() {
            return Err("AI 智能增强没有返回内容，请稍后再试".into());
        }
        Ok((choice, cleaned, attempts))
    })
    .await
    .map_err(|e| format!("AI 智能增强调用失败: {e}"))??;

    let label = match choice.as_str() {
        "summary" => "总结要点",
        "todos" => "提取待办",
        _ => "要点+待办",
    };
    let (count, unit) = quick_items(&choice, &generated);
    let message = format!("AI 判定：{label}；已追加 {count} 条{unit}");
    let (history_id, messages) = {
        let mut store = lock_store(&state)?;
        let before = store.read_content(&id)?;
        let base = before.trim_end();
        let next = if base.is_empty() {
            format!("{generated}\n")
        } else {
            format!("{base}\n\n{generated}\n")
        };
        store.save_note(&id, &next)?;
        let undo = AiUndoData {
            note_id: id.clone(),
            before_content: Some(before),
            content_changed: true,
            ..Default::default()
        };
        let undo_data = serde_json::to_string(&undo).map_err(|e| format!("序列化失败: {e}"))?;
        let hid = new_history_id(&store);
        let entry = AiHistoryEntry {
            id: hid.clone(),
            at: now_history_at(),
            instruction: "一键智能整理".into(),
            mode: ai::valid_mode(&ai_settings.mode),
            plan: format!("append \"{}\"", dsl_escape(&generated)),
            review: "一键智能整理：严格选项选择后直接生成".into(),
            authorized: true,
            rounds: choose_attempts + 1,
            choice: choice.clone(),
            messages: vec![message.clone()],
            undoable: true,
            undone: false,
            undo_note: String::new(),
            undo_data,
        };
        store.add_ai_history(entry)?;
        (hid, vec![message])
    };
    let _ = app.emit("note-saved", serde_json::json!({ "id": id }));
    refresh_notes(&app);
    Ok(AiApplyResult { messages, history_id })
}

#[tauri::command]
pub fn ai_history_list(state: State<'_, AppState>) -> Result<Vec<AiHistoryEntry>, String> {
    if locked(&state) {
        return Err("已锁定".into());
    }
    let store = lock_store(&state)?;
    Ok(store.list_ai_history())
}

#[tauri::command]
pub fn ai_history_undo(app: AppHandle, state: State<'_, AppState>, id: String) -> Result<AiApplyResult, String> {
    if locked(&state) {
        return Err("已锁定".into());
    }
    let (messages, removed, recreated, target) = {
        let mut store = lock_store(&state)?;
        let entry = store
            .ai_history
            .iter()
            .find(|e| e.id == id)
            .cloned()
            .ok_or_else(|| "操作记录不存在".to_string())?;
        if entry.undone {
            return Err("这条记录已经撤回过了".into());
        }
        if !entry.undoable {
            return Err("这条记录不支持撤回".into());
        }
        let data: AiUndoData = serde_json::from_str(&entry.undo_data).map_err(|_| "这条记录缺少撤回数据".to_string())?;
        let mut messages: Vec<String> = Vec::new();
        let mut recreated: Option<(String, NoteMeta)> = None;
        let mut target: Option<(String, bool, bool)> = None;
        if data.deleted {
            if let Some(content) = data.deleted_content.clone() {
                let dm = data.deleted_meta.clone().unwrap_or_default();
                let dto = store.create_note(Some(content), Some(dm.color.clone()))?;
                store.update_meta(
                    &dto.id,
                    NoteMetaPatch {
                        color: Some(dm.color.clone()),
                        pinned: Some(dm.pinned),
                        opacity: Some(dm.opacity),
                        font_size: Some(dm.font_size),
                        tags: Some(dm.tags.clone()),
                        remind_at: Some(dm.remind_at.clone().unwrap_or_default()),
                        visible: Some(true),
                        collapsed: Some(dm.collapsed),
                    },
                )?;
                let meta = store.meta.notes.get(&dto.id).cloned().unwrap_or_default();
                messages.push(format!("已恢复被删除的便签（新编号 {}）", dto.id));
                recreated = Some((dto.id.clone(), meta));
            }
        } else if store.note_exists(&data.note_id) {
            let mut content_restored = false;
            let mut meta_restored = false;
            if data.content_changed {
                if let Some(before) = data.before_content.clone() {
                    store.save_note(&data.note_id, &before)?;
                    content_restored = true;
                    messages.push("已恢复便签内容".into());
                }
            }
            if data.meta_changed {
                if let Some(bm) = data.before_meta.clone() {
                    store.update_meta(
                        &data.note_id,
                        NoteMetaPatch {
                            color: Some(bm.color.clone()),
                            pinned: Some(bm.pinned),
                            tags: Some(bm.tags.clone()),
                            remind_at: Some(bm.remind_at.clone().unwrap_or_default()),
                            ..Default::default()
                        },
                    )?;
                    meta_restored = true;
                    messages.push("已恢复便签颜色、标签、置顶和提醒".into());
                }
            }
            target = Some((data.note_id.clone(), content_restored, meta_restored));
        } else {
            messages.push("原便签已不存在，未恢复内容".into());
        }
        let mut removed: Vec<String> = Vec::new();
        for cid in &data.created {
            if store.note_exists(cid) && store.delete_note(cid, true).is_ok() {
                removed.push(cid.clone());
            }
        }
        if !removed.is_empty() {
            messages.push(format!("已删除本次新建的 {} 张便签", removed.len()));
        }
        let note = messages.join("；");
        store.mark_ai_history_undone(&id, &note)?;
        (messages, removed, recreated, target)
    };
    for cid in &removed {
        windows::close_window(&app, &format!("note-{cid}"));
    }
    if let Some((nid, meta)) = &recreated {
        *state.focus_on_ready.lock().unwrap() = Some(format!("note-{nid}"));
        let _ = windows::create_note_window(&app, nid, meta);
    }
    if let Some((nid, content_restored, meta_restored)) = &target {
        if *content_restored {
            let _ = app.emit("note-saved", serde_json::json!({ "id": nid }));
        }
        if *meta_restored {
            let _ = app.emit("note-meta-changed", serde_json::json!({ "id": nid }));
        }
    }
    refresh_notes(&app);
    Ok(AiApplyResult {
        messages,
        history_id: id,
    })
}

#[tauri::command]
pub fn list_countdowns(state: State<'_, AppState>) -> Result<Vec<CountdownDto>, String> {
    if locked(&state) {
        return Ok(Vec::new());
    }
    let store = lock_store(&state)?;
    Ok(store.list_countdowns())
}

#[tauri::command]
pub fn save_countdown(app: AppHandle, state: State<'_, AppState>, input: CountdownInput) -> Result<CountdownDto, String> {
    if locked(&state) {
        return Err("已锁定".into());
    }
    let (dto, item) = {
        let mut store = lock_store(&state)?;
        let dto = store.save_countdown(input)?;
        let item = store
            .countdowns
            .items
            .iter()
            .find(|x| x.id == dto.id)
            .cloned()
            .ok_or_else(|| "倒计时不存在".to_string())?;
        (dto, item)
    };
    if item.on_desktop {
        *state.focus_on_ready.lock().unwrap() = Some(format!("countdown-{}", item.id));
        let _ = windows::create_countdown_window(&app, &item);
    } else {
        windows::close_window(&app, &format!("countdown-{}", item.id));
    }
    refresh_countdowns(&app);
    Ok(dto)
}

#[tauri::command]
pub fn delete_countdown(app: AppHandle, state: State<'_, AppState>, id: String) -> Result<(), String> {
    if locked(&state) {
        return Err("已锁定".into());
    }
    {
        let mut store = lock_store(&state)?;
        store.delete_countdown(&id)?;
    }
    windows::close_window(&app, &format!("countdown-{id}"));
    refresh_countdowns(&app);
    Ok(())
}

#[tauri::command]
pub fn set_countdown_desktop(app: AppHandle, state: State<'_, AppState>, id: String, on_desktop: bool) -> Result<(), String> {
    if locked(&state) {
        return Err("已锁定".into());
    }
    let item = {
        let mut store = lock_store(&state)?;
        store.set_countdown_desktop(&id, on_desktop)?
    };
    if on_desktop {
        let _ = windows::create_countdown_window(&app, &item);
    } else {
        windows::close_window(&app, &format!("countdown-{id}"));
    }
    refresh_countdowns(&app);
    Ok(())
}

#[tauri::command]
pub fn set_countdown_window_state(state: State<'_, AppState>, id: String, win_state: WindowState) -> Result<(), String> {
    let mut store = lock_store(&state)?;
    store.set_countdown_window_state(&id, win_state)
}

#[tauri::command]
pub fn save_image(state: State<'_, AppState>, note_id: String, data: String, ext: String) -> Result<String, String> {
    if locked(&state) {
        return Err("已锁定".into());
    }
    let raw = data.split(',').last().unwrap_or(&data);
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(raw.as_bytes())
        .map_err(|_| "图片数据无效".to_string())?;
    let store = lock_store(&state)?;
    store.save_image(&note_id, &bytes, &ext)
}

#[tauri::command]
pub fn read_image(state: State<'_, AppState>, path: String) -> Result<String, String> {
    if locked(&state) {
        return Err("已锁定".into());
    }
    let store = lock_store(&state)?;
    store.read_image_data_url(&path)
}

#[tauri::command]
pub fn data_usage(state: State<'_, AppState>) -> Result<DataUsage, String> {
    let store = lock_store(&state)?;
    Ok(store.data_usage())
}

#[tauri::command]
pub fn backup_now(app: AppHandle, state: State<'_, AppState>) -> Result<String, String> {
    let path = {
        let mut store = lock_store(&state)?;
        store.create_backup()?
    };
    let _ = app.emit("data-changed", ());
    Ok(path.to_string_lossy().to_string())
}

#[tauri::command]
pub fn clear_backups(app: AppHandle, state: State<'_, AppState>) -> Result<(), String> {
    {
        let mut store = lock_store(&state)?;
        store.clear_backups()?;
    }
    let _ = app.emit("data-changed", ());
    Ok(())
}

#[tauri::command]
pub fn clear_webview_cache(state: State<'_, AppState>) -> Result<u64, String> {
    let _ = state;
    let root = paths::webview_dir();
    let mut freed = 0u64;
    fn walk(dir: &Path, depth: usize, freed: &mut u64) {
        if depth > 5 {
            return;
        }
        let Ok(rd) = std::fs::read_dir(dir) else {
            return;
        };
        for entry in rd.flatten() {
            let p = entry.path();
            let name = entry.file_name().to_string_lossy().to_string();
            if p.is_dir() {
                if matches!(name.as_str(), "Cache" | "Code Cache" | "GPUCache" | "CacheStorage" | "ShaderCache") {
                    *freed += crate::store::dir_size(&p);
                    let _ = std::fs::remove_dir_all(&p);
                } else {
                    walk(&p, depth + 1, freed);
                }
            }
        }
    }
    walk(&root, 0, &mut freed);
    Ok(freed)
}

#[tauri::command]
pub fn open_folder(app: AppHandle, state: State<'_, AppState>, kind: String) -> Result<(), String> {
    let store = lock_store(&state)?;
    let path = match kind.as_str() {
        "data" => store.data_dir.clone(),
        "notes" => store.notes_dir(),
        "images" => store.images_dir(),
        "backups" => store.backups_dir(),
        "logs" => store.logs_dir(),
        "webview" => paths::webview_dir(),
        "program" => paths::program_dir(),
        "documents" => paths::documents_dir(),
        _ => store.data_dir.clone(),
    };
    drop(store);
    std::fs::create_dir_all(&path).ok();
    app.opener()
        .open_path(path.to_string_lossy().to_string(), None::<&str>)
        .map_err(|e| format!("打开文件夹失败: {e}"))
}

#[tauri::command]
pub fn export_notes(state: State<'_, AppState>) -> Result<String, String> {
    let store = lock_store(&state)?;
    let ts = chrono::Local::now().format("%Y%m%d-%H%M%S");
    let dest = paths::documents_dir().join(format!("便签贴-导出-{ts}.zip"));
    let path = store.export_zip(&dest)?;
    Ok(path.to_string_lossy().to_string())
}

#[tauri::command]
pub fn import_path(app: AppHandle, state: State<'_, AppState>, path: String) -> Result<ImportResult, String> {
    if locked(&state) {
        return Err("已锁定".into());
    }
    let result = {
        let mut store = lock_store(&state)?;
        store.import_path(Path::new(&path))?
    };
    refresh_notes(&app);
    refresh_countdowns(&app);
    Ok(result)
}

#[tauri::command]
pub fn open_url(app: AppHandle, url: String) -> Result<(), String> {
    let u = url.trim();
    if !(u.starts_with("https://") || u.starts_with("http://")) {
        return Err("只支持打开 http/https 链接".into());
    }
    app.opener()
        .open_url(u.to_string(), None::<&str>)
        .map_err(|e| format!("打开链接失败: {e}"))
}

pub fn quit_internal(app: &AppHandle) {
    let state = app.state::<AppState>();
    state.quitting.store(true, Ordering::SeqCst);
    let _ = app.emit("flush-save", ());
    std::thread::sleep(std::time::Duration::from_millis(400));
    app.exit(0);
}

#[tauri::command]
pub fn quit_app(app: AppHandle) {
    quit_internal(&app);
}

#[tauri::command]
pub fn open_settings(app: AppHandle) -> Result<(), String> {
    windows::create_settings_window(&app)
}

#[tauri::command]
pub fn uninstall_app(app: AppHandle, state: State<'_, AppState>, delete_data: bool) -> Result<(), String> {
    let data_dir = {
        let store = lock_store(&state)?;
        store.data_dir.clone()
    };
    install::uninstall(delete_data, &data_dir)?;
    state.quitting.store(true, Ordering::SeqCst);
    app.exit(0);
    Ok(())
}

#[allow(dead_code)]
pub fn default_export_path() -> PathBuf {
    let ts = chrono::Local::now().format("%Y%m%d-%H%M%S");
    paths::documents_dir().join(format!("便签贴-导出-{ts}.zip"))
}

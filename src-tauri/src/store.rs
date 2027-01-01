use crate::models::*;
use crate::paths;
use base64::Engine;
use chrono::{DateTime, Local, NaiveDate, SecondsFormat};
use rand::distributions::Alphanumeric;
use rand::Rng;
use serde::de::DeserializeOwned;
use serde::Serialize;
use sha2::{Digest, Sha256};
use std::collections::BTreeMap;
use std::fs;
use std::io::{Read, Write};
use std::path::{Path, PathBuf};

pub fn now_str() -> String {
    Local::now().to_rfc3339_opts(SecondsFormat::Secs, false)
}

pub fn write_atomic(path: &Path, bytes: &[u8]) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("创建目录失败: {e}"))?;
    }
    let mut tmp = path.as_os_str().to_os_string();
    tmp.push(".tmp");
    let tmp = PathBuf::from(tmp);
    {
        let mut f = fs::File::create(&tmp).map_err(|e| format!("写入失败: {e}"))?;
        f.write_all(bytes).map_err(|e| format!("写入失败: {e}"))?;
        f.sync_all().ok();
    }
    fs::rename(&tmp, path).map_err(|e| {
        let _ = fs::remove_file(&tmp);
        format!("保存失败: {e}")
    })
}

fn write_json<T: Serialize>(path: &Path, value: &T) -> Result<(), String> {
    let data = serde_json::to_vec_pretty(value).map_err(|e| format!("序列化失败: {e}"))?;
    write_atomic(path, &data)
}

fn read_json<T: DeserializeOwned>(path: &Path) -> Option<T> {
    let data = fs::read(path).ok()?;
    match serde_json::from_slice(&data) {
        Ok(v) => Some(v),
        Err(_) => {
            let mut bak = path.as_os_str().to_os_string();
            bak.push(".corrupt");
            let _ = fs::rename(path, PathBuf::from(bak));
            None
        }
    }
}

pub fn dir_size(path: &Path) -> u64 {
    let Ok(meta) = fs::metadata(path) else {
        return 0;
    };
    if meta.is_file() {
        return meta.len();
    }
    let mut total = 0u64;
    if let Ok(rd) = fs::read_dir(path) {
        for entry in rd.flatten() {
            total += dir_size(&entry.path());
        }
    }
    total
}

fn copy_dir_all(src: &Path, dst: &Path) -> Result<(), String> {
    fs::create_dir_all(dst).map_err(|e| format!("创建目录失败: {e}"))?;
    let rd = fs::read_dir(src).map_err(|e| format!("读取目录失败: {e}"))?;
    for entry in rd.flatten() {
        let from = entry.path();
        let to = dst.join(entry.file_name());
        if from.is_dir() {
            copy_dir_all(&from, &to)?;
        } else {
            fs::copy(&from, &to).map_err(|e| format!("复制失败: {e}"))?;
        }
    }
    Ok(())
}

fn move_path(from: &Path, to: &Path) -> Result<(), String> {
    if !from.exists() {
        return Ok(());
    }
    if let Some(parent) = to.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("创建目录失败: {e}"))?;
    }
    if fs::rename(from, to).is_ok() {
        return Ok(());
    }
    if from.is_dir() {
        copy_dir_all(from, to)?;
        fs::remove_dir_all(from).map_err(|e| format!("移动失败: {e}"))?;
    } else {
        fs::copy(from, to).map_err(|e| format!("移动失败: {e}"))?;
        fs::remove_file(from).map_err(|e| format!("移动失败: {e}"))?;
    }
    Ok(())
}

fn is_dir_empty(path: &Path) -> bool {
    match fs::read_dir(path) {
        Ok(mut rd) => rd.next().is_none(),
        Err(_) => true,
    }
}

/// AI 智能增强接口地址：只允许 https://，本机调试可用 http://localhost 或 http://127.0.0.1（可带端口/路径）。
fn valid_ai_base_url(base: &str) -> bool {
    if base.starts_with("https://") {
        return true;
    }
    for prefix in ["http://localhost", "http://127.0.0.1"] {
        if let Some(rest) = base.strip_prefix(prefix) {
            return rest.is_empty() || rest.starts_with(':') || rest.starts_with('/');
        }
    }
    false
}

pub fn valid_id(id: &str) -> bool {
    !id.is_empty()
        && id.len() <= 120
        && !id.contains('/')
        && !id.contains('\\')
        && !id.contains("..")
        && !id.contains(':')
        && !id.contains('*')
        && !id.contains('?')
        && !id.contains('"')
        && !id.contains('<')
        && !id.contains('>')
        && !id.contains('|')
        && !id.chars().any(|c| c.is_control())
}

pub fn sanitize_stem(name: &str) -> String {
    let mut s: String = name
        .trim()
        .chars()
        .filter(|c| !matches!(c, '<' | '>' | ':' | '"' | '/' | '\\' | '|' | '?' | '*') && !c.is_control())
        .collect();
    s = s.trim().trim_matches('.').trim().to_string();
    if s.chars().count() > 60 {
        s = s.chars().take(60).collect();
    }
    if s.is_empty() {
        "未命名".into()
    } else {
        s
    }
}

pub fn note_title(content: &str) -> String {
    let line = content
        .lines()
        .map(|l| l.trim())
        .find(|l| !l.is_empty())
        .unwrap_or("");
    let mut t = line.trim_start_matches('#').trim().to_string();
    for prefix in ["- [ ] ", "- [x] ", "- [X] ", "* ", "- ", "> "] {
        if let Some(rest) = t.strip_prefix(prefix) {
            t = rest.trim().to_string();
            break;
        }
    }
    if t.chars().count() > 40 {
        let mut out: String = t.chars().take(40).collect();
        out.push('…');
        out = out.trim().to_string();
        return out;
    }
    if t.is_empty() {
        "空便签".into()
    } else {
        t
    }
}

pub fn note_preview(content: &str) -> String {
    let mut lines = content.lines().map(|l| l.trim()).filter(|l| !l.is_empty());
    lines.next();
    let rest: Vec<&str> = lines.collect();
    let joined = rest.join(" ");
    let flat: String = joined.split_whitespace().collect::<Vec<_>>().join(" ");
    let clean = flat
        .replace("**", "")
        .replace("__", "")
        .replace("`", "")
        .replace('#', "")
        .replace("![", "")
        .replace("](", " ");
    let clean = clean.trim();
    if clean.chars().count() > 100 {
        let mut out: String = clean.chars().take(100).collect();
        out.push('…');
        out
    } else {
        clean.to_string()
    }
}

pub fn word_count(content: &str) -> usize {
    content.chars().filter(|c| !c.is_whitespace()).count()
}

pub fn template_content(name: &str) -> String {
    match name {
        "meeting" => "## 会议纪要\n\n- 时间：\n- 参会人：\n\n### 议题\n\n1. \n\n### 结论\n\n- \n\n### 待办\n\n- [ ] \n".into(),
        "todo" => "## 待办\n\n- [ ] \n- [ ] \n- [ ] \n".into(),
        "shopping" => "## 购物清单\n\n- [ ] \n- [ ] \n- [ ] \n".into(),
        "week" => "## 本周计划\n\n### 重要的事\n\n- [ ] \n\n### 其他\n\n- [ ] \n".into(),
        _ => String::new(),
    }
}

pub fn welcome_content() -> String {
    "# 欢迎使用便签贴\n\n- 直接输入文字，自动保存\n- `Ctrl+E` 切换 Markdown 预览\n- 右上角 ⋯ 换颜色、调透明度、设提醒\n- 拖到屏幕左右边缘会自动收起\n- 托盘菜单或 `Ctrl+Alt+N` 新建便签\n\n数据就在本机的 Markdown 文件里。".into()
}

pub fn hash_password(salt: &str, password: &str) -> String {
    let mut hasher = Sha256::new();
    hasher.update(salt.as_bytes());
    hasher.update(b":");
    hasher.update(password.as_bytes());
    format!("{:x}", hasher.finalize())
}

#[derive(Serialize, Clone, Debug)]
pub struct ReminderHit {
    pub id: String,
    pub title: String,
    pub preview: String,
}

pub struct Store {
    pub root_dir: PathBuf,
    pub data_dir: PathBuf,
    pub settings: Settings,
    pub meta: MetaFile,
    pub countdowns: CountdownFile,
    pub ai_history: Vec<AiHistoryEntry>,
}

impl Store {
    pub fn load() -> Store {
        let root = paths::root_dir();
        Self::load_at(root, None)
    }

    pub fn load_at(root_dir: PathBuf, data_dir_override: Option<PathBuf>) -> Store {
        let _ = fs::create_dir_all(&root_dir);
        let settings_path = root_dir.join("settings.json");
        let had_settings = settings_path.exists();
        let settings: Settings = read_json(&settings_path).unwrap_or_default();
        if !had_settings {
            let _ = write_json(&settings_path, &settings);
        }
        let data_dir = data_dir_override.unwrap_or_else(|| {
            let custom = settings.data_dir.trim();
            if custom.is_empty() {
                root_dir.clone()
            } else {
                PathBuf::from(custom)
            }
        });
        let _ = fs::create_dir_all(data_dir.join("notes"));
        let _ = fs::create_dir_all(data_dir.join("images"));
        let _ = fs::create_dir_all(data_dir.join("backups"));
        let meta: MetaFile = read_json(&data_dir.join("meta.json")).unwrap_or_default();
        let countdowns: CountdownFile = read_json(&data_dir.join("countdowns.json")).unwrap_or_default();
        let ai_history: AiHistoryFile = read_json(&data_dir.join("ai-history.json")).unwrap_or_default();
        let mut store = Store {
            root_dir,
            data_dir,
            settings,
            meta,
            countdowns,
            ai_history: ai_history.entries,
        };
        store.ensure_meta_for_files();
        store
    }

    pub fn notes_dir(&self) -> PathBuf {
        self.data_dir.join("notes")
    }

    pub fn images_dir(&self) -> PathBuf {
        self.data_dir.join("images")
    }

    pub fn backups_dir(&self) -> PathBuf {
        self.data_dir.join("backups")
    }

    pub fn logs_dir(&self) -> PathBuf {
        self.root_dir.join("logs")
    }

    pub fn paths_info(&self) -> PathsInfo {
        paths::paths_info(&self.data_dir)
    }

    pub fn save_settings_file(&self) -> Result<(), String> {
        write_json(&self.root_dir.join("settings.json"), &self.settings)
    }

    pub fn save_meta_file(&self) -> Result<(), String> {
        write_json(&self.data_dir.join("meta.json"), &self.meta)
    }

    /// 历史版本目录：notes/.history/<id>/
    pub fn history_dir(&self, id: &str) -> PathBuf {
        self.notes_dir().join(".history").join(id)
    }

    /// 保存前把旧内容留一份快照，每张便签最多留 10 份。
    pub fn push_history(&self, id: &str, content: &str) -> Result<(), String> {
        if !valid_id(id) {
            return Err("便签编号无效".into());
        }
        let dir = self.history_dir(id);
        fs::create_dir_all(&dir).map_err(|e| format!("创建历史目录失败: {e}"))?;
        let at = Local::now().format("%Y%m%d-%H%M%S%3f").to_string();
        write_atomic(&dir.join(format!("{at}.md")), content.as_bytes())?;
        let mut names: Vec<String> = fs::read_dir(&dir)
            .map(|rd| {
                rd.flatten()
                    .filter_map(|e| {
                        let n = e.file_name().to_string_lossy().to_string();
                        if n.ends_with(".md") {
                            Some(n.trim_end_matches(".md").to_string())
                        } else {
                            None
                        }
                    })
                    .collect()
            })
            .unwrap_or_default();
        names.sort();
        names.reverse();
        for old in names.into_iter().skip(10) {
            let _ = fs::remove_file(dir.join(format!("{old}.md")));
        }
        Ok(())
    }

    pub fn list_history(&self, id: &str) -> Vec<HistoryItem> {
        if !valid_id(id) {
            return Vec::new();
        }
        let dir = self.history_dir(id);
        let mut items: Vec<HistoryItem> = fs::read_dir(&dir)
            .map(|rd| {
                rd.flatten()
                    .filter_map(|e| {
                        let name = e.file_name().to_string_lossy().to_string();
                        let at = name.strip_suffix(".md")?.to_string();
                        if !at.chars().all(|c| c.is_ascii_digit() || c == '-') {
                            return None;
                        }
                        let size = e.metadata().map(|m| m.len()).unwrap_or(0);
                        let content = fs::read_to_string(e.path()).unwrap_or_default();
                        let preview: String = content
                            .lines()
                            .map(|l| l.trim())
                            .find(|l| !l.is_empty())
                            .unwrap_or("")
                            .chars()
                            .take(40)
                            .collect();
                        Some(HistoryItem { at, size, preview })
                    })
                    .collect()
            })
            .unwrap_or_default();
        items.sort_by(|a, b| b.at.cmp(&a.at));
        items
    }

    pub fn history_content(&self, id: &str, at: &str) -> Result<String, String> {
        if !valid_id(id) || at.is_empty() || !at.chars().all(|c| c.is_ascii_digit() || c == '-') {
            return Err("历史版本编号无效".into());
        }
        let path = self.history_dir(id).join(format!("{at}.md"));
        if !path.is_file() {
            return Err("历史版本不存在".into());
        }
        fs::read_to_string(&path).map_err(|e| format!("读取历史版本失败: {e}"))
    }

    pub fn restore_history(&mut self, id: &str, at: &str) -> Result<NoteDto, String> {
        let content = self.history_content(id, at)?;
        self.save_note(id, &content)
    }

    pub fn save_countdowns_file(&self) -> Result<(), String> {
        write_json(&self.data_dir.join("countdowns.json"), &self.countdowns)
    }

    pub fn save_ai_history_file(&self) -> Result<(), String> {
        let file = AiHistoryFile {
            version: 1,
            entries: self.ai_history.clone(),
        };
        write_json(&self.data_dir.join("ai-history.json"), &file)
    }

    /// 操作留痕列表：新条目在最前，最多保留 100 条。
    pub fn list_ai_history(&self) -> Vec<AiHistoryEntry> {
        self.ai_history.clone()
    }

    pub fn add_ai_history(&mut self, entry: AiHistoryEntry) -> Result<(), String> {
        self.ai_history.insert(0, entry);
        self.ai_history.truncate(100);
        self.save_ai_history_file()
    }

    pub fn mark_ai_history_undone(&mut self, id: &str, note: &str) -> Result<(), String> {
        let entry = self
            .ai_history
            .iter_mut()
            .find(|e| e.id == id)
            .ok_or_else(|| "操作记录不存在".to_string())?;
        entry.undone = true;
        entry.undo_note = note.to_string();
        self.save_ai_history_file()
    }

    pub fn note_path(&self, id: &str) -> PathBuf {
        self.notes_dir().join(format!("{id}.md"))
    }

    pub fn note_exists(&self, id: &str) -> bool {
        self.note_path(id).is_file()
    }

    fn new_note_id(&self) -> String {
        let base = Local::now().format("%Y%m%d-%H%M%S").to_string();
        if !self.note_exists(&base) {
            return base;
        }
        for i in 2..1000 {
            let cand = format!("{base}-{i}");
            if !self.note_exists(&cand) {
                return cand;
            }
        }
        format!("{base}-{}", rand::thread_rng().gen_range(1000..9999))
    }

    fn ensure_meta_for_files(&mut self) {
        let mut changed = false;
        let dir = self.notes_dir();
        let mut ids: Vec<String> = Vec::new();
        if let Ok(rd) = fs::read_dir(&dir) {
            for entry in rd.flatten() {
                let path = entry.path();
                if path.extension().and_then(|e| e.to_str()) == Some("md") {
                    if let Some(stem) = path.file_stem().and_then(|s| s.to_str()) {
                        if valid_id(stem) {
                            ids.push(stem.to_string());
                        }
                    }
                }
            }
        }
        for id in &ids {
            if !self.meta.notes.contains_key(id) {
                let mtime = fs::metadata(self.note_path(id))
                    .and_then(|m| m.modified())
                    .ok()
                    .map(|t| {
                        let dt: DateTime<Local> = t.into();
                        dt.to_rfc3339_opts(SecondsFormat::Secs, false)
                    })
                    .unwrap_or_else(now_str);
                self.meta.notes.insert(
                    id.clone(),
                    NoteMeta {
                        created_at: mtime.clone(),
                        updated_at: mtime,
                        ..Default::default()
                    },
                );
                changed = true;
            }
        }
        self.meta.notes.retain(|id, _| {
            let keep = ids.contains(id);
            if !keep {
                changed = true;
            }
            keep
        });
        if changed {
            let _ = self.save_meta_file();
        }
    }

    pub fn read_content(&self, id: &str) -> Result<String, String> {
        if !valid_id(id) {
            return Err("便签编号无效".into());
        }
        fs::read_to_string(self.note_path(id)).map_err(|_| "便签不存在".to_string())
    }

    fn list_item(&self, id: &str, content: &str, meta: &NoteMeta) -> NoteListItem {
        NoteListItem {
            id: id.to_string(),
            title: note_title(content),
            preview: note_preview(content),
            created_at: meta.created_at.clone(),
            updated_at: meta.updated_at.clone(),
            color: meta.color.clone(),
            pinned: meta.pinned,
            tags: meta.tags.clone(),
            remind_at: meta.remind_at.clone(),
            reminded: meta.reminded,
            visible: meta.visible,
            word_count: word_count(content),
        }
    }

    fn note_dto(&self, id: &str, content: String, meta: &NoteMeta) -> NoteDto {
        NoteDto {
            id: id.to_string(),
            title: note_title(&content),
            preview: note_preview(&content),
            created_at: meta.created_at.clone(),
            updated_at: meta.updated_at.clone(),
            color: meta.color.clone(),
            pinned: meta.pinned,
            opacity: meta.opacity,
            font_size: meta.font_size,
            tags: meta.tags.clone(),
            remind_at: meta.remind_at.clone(),
            reminded: meta.reminded,
            visible: meta.visible,
            collapsed: meta.collapsed,
            window: meta.window.clone(),
            word_count: word_count(&content),
            content,
        }
    }

    pub fn list_notes(&mut self) -> Vec<NoteListItem> {
        self.ensure_meta_for_files();
        let mut out: Vec<NoteListItem> = Vec::new();
        let ids: Vec<String> = self.meta.notes.keys().cloned().collect();
        for id in ids {
            if let Ok(content) = fs::read_to_string(self.note_path(&id)) {
                if let Some(meta) = self.meta.notes.get(&id) {
                    out.push(self.list_item(&id, &content, meta));
                }
            }
        }
        out.sort_by(|a, b| {
            b.pinned
                .cmp(&a.pinned)
                .then_with(|| b.updated_at.cmp(&a.updated_at))
        });
        out
    }

    pub fn get_note(&self, id: &str) -> Result<NoteDto, String> {
        let content = self.read_content(id)?;
        let meta = self.meta.notes.get(id).cloned().unwrap_or_default();
        Ok(self.note_dto(id, content, &meta))
    }

    pub fn create_note(&mut self, content: Option<String>, color: Option<String>) -> Result<NoteDto, String> {
        let id = self.new_note_id();
        let text = content.unwrap_or_default();
        let now = now_str();
        let meta = NoteMeta {
            color: valid_color(color.as_deref().unwrap_or(&self.settings.default_color)),
            pinned: self.settings.default_pinned,
            opacity: self.settings.default_opacity,
            font_size: self.settings.default_font_size,
            created_at: now.clone(),
            updated_at: now,
            ..Default::default()
        };
        write_atomic(&self.note_path(&id), text.as_bytes())?;
        self.meta.notes.insert(id.clone(), meta.clone());
        self.save_meta_file()?;
        Ok(self.note_dto(&id, text, &meta))
    }

    pub fn save_note(&mut self, id: &str, content: &str) -> Result<NoteDto, String> {
        if !valid_id(id) || !self.note_exists(id) {
            return Err("便签不存在".into());
        }
        if let Ok(old) = fs::read_to_string(self.note_path(id)) {
            if old != content && !old.is_empty() {
                let _ = self.push_history(id, &old);
            }
        }
        write_atomic(&self.note_path(id), content.as_bytes())?;
        let now = now_str();
        let meta = self.meta.notes.entry(id.to_string()).or_default();
        meta.updated_at = now;
        if meta.created_at.is_empty() {
            meta.created_at = meta.updated_at.clone();
        }
        let meta_clone = meta.clone();
        self.save_meta_file()?;
        Ok(self.note_dto(id, content.to_string(), &meta_clone))
    }

    pub fn update_meta(&mut self, id: &str, patch: NoteMetaPatch) -> Result<NoteDto, String> {
        if !self.note_exists(id) {
            return Err("便签不存在".into());
        }
        let content = self.read_content(id)?;
        {
            let meta = self.meta.notes.entry(id.to_string()).or_default();
            if let Some(c) = patch.color {
                meta.color = valid_color(&c);
            }
            if let Some(p) = patch.pinned {
                meta.pinned = p;
            }
            if let Some(o) = patch.opacity {
                meta.opacity = o.clamp(0.3, 1.0);
            }
            if let Some(f) = patch.font_size {
                meta.font_size = f.clamp(10, 40);
            }
            if let Some(t) = patch.tags {
                let mut tags: Vec<String> = t
                    .into_iter()
                    .map(|x| x.trim().to_string())
                    .filter(|x| !x.is_empty())
                    .collect();
                tags.sort();
                tags.dedup();
                meta.tags = tags;
            }
            if let Some(r) = patch.remind_at {
                let r = r.trim().to_string();
                if r.is_empty() {
                    meta.remind_at = None;
                    meta.reminded = false;
                } else {
                    if DateTime::parse_from_rfc3339(&r).is_err() {
                        return Err("提醒时间格式不对".into());
                    }
                    meta.remind_at = Some(r);
                    meta.reminded = false;
                }
            }
            if let Some(v) = patch.visible {
                meta.visible = v;
            }
            if let Some(c) = patch.collapsed {
                meta.collapsed = c;
            }
        }
        let meta = self.meta.notes.get(id).cloned().unwrap_or_default();
        self.save_meta_file()?;
        Ok(self.note_dto(id, content, &meta))
    }

    pub fn set_window_state(&mut self, id: &str, state: WindowState) -> Result<(), String> {
        if !self.note_exists(id) {
            return Err("便签不存在".into());
        }
        let meta = self.meta.notes.entry(id.to_string()).or_default();
        meta.window = Some(state);
        self.save_meta_file()
    }

    pub fn delete_note(&mut self, id: &str, to_trash: bool) -> Result<(), String> {
        if !self.note_exists(id) {
            return Err("便签不存在".into());
        }
        let path = self.note_path(id);
        if to_trash {
            trash::delete(&path).map_err(|e| format!("移到回收站失败: {e}"))?;
        } else {
            fs::remove_file(&path).map_err(|e| format!("删除失败: {e}"))?;
        }
        self.meta.notes.remove(id);
        self.save_meta_file()?;
        Ok(())
    }

    pub fn rename_note(&mut self, id: &str, new_name: &str) -> Result<NoteDto, String> {
        if !self.note_exists(id) {
            return Err("便签不存在".into());
        }
        let base = sanitize_stem(new_name);
        let mut new_id = base.clone();
        if new_id != id {
            let mut i = 2;
            while self.note_exists(&new_id) {
                new_id = format!("{base}-{i}");
                i += 1;
            }
        }
        if new_id != id {
            let from = self.note_path(id);
            let to = self.note_path(&new_id);
            fs::rename(&from, &to).map_err(|e| format!("重命名失败: {e}"))?;
            if let Some(mut meta) = self.meta.notes.remove(id) {
                meta.window = None;
                self.meta.notes.insert(new_id.clone(), meta);
            }
            self.save_meta_file()?;
        }
        self.get_note(&new_id)
    }

    pub fn search_notes(&mut self, query: &str, tag: Option<&str>) -> Vec<NoteListItem> {
        let all = self.list_notes();
        let q = query.trim().to_lowercase();
        let tag = tag.map(|t| t.trim().to_string()).filter(|t| !t.is_empty());
        all.into_iter()
            .filter(|n| {
                if let Some(t) = &tag {
                    if !n.tags.iter().any(|x| x == t) {
                        return false;
                    }
                }
                if q.is_empty() {
                    return true;
                }
                let content = self.read_content(&n.id).unwrap_or_default().to_lowercase();
                n.title.to_lowercase().contains(&q)
                    || n.tags.iter().any(|t| t.to_lowercase().contains(&q))
                    || content.contains(&q)
            })
            .collect()
    }

    pub fn due_reminders(&mut self) -> Vec<ReminderHit> {
        let now = Local::now();
        let mut hits = Vec::new();
        let ids: Vec<String> = self.meta.notes.keys().cloned().collect();
        for id in ids {
            let Some(meta) = self.meta.notes.get(&id) else {
                continue;
            };
            if meta.reminded {
                continue;
            }
            let Some(raw) = meta.remind_at.clone() else {
                continue;
            };
            let Ok(dt) = DateTime::parse_from_rfc3339(&raw) else {
                continue;
            };
            if dt.with_timezone(&Local) <= now {
                let content = fs::read_to_string(self.note_path(&id)).unwrap_or_default();
                hits.push(ReminderHit {
                    id: id.clone(),
                    title: note_title(&content),
                    preview: note_preview(&content),
                });
            }
        }
        if !hits.is_empty() {
            for hit in &hits {
                if let Some(m) = self.meta.notes.get_mut(&hit.id) {
                    m.reminded = true;
                }
            }
            let _ = self.save_meta_file();
        }
        hits
    }

    pub fn update_settings(&mut self, mut s: Settings) -> Result<Settings, String> {
        s.lock = self.settings.lock.clone();
        s.last_backup = self.settings.last_backup.clone();
        s.data_dir = self.settings.data_dir.clone();
        s.theme = match s.theme.as_str() {
            "light" | "dark" | "system" => s.theme,
            _ => "system".into(),
        };
        s.default_color = valid_color(&s.default_color);
        s.default_opacity = s.default_opacity.clamp(0.3, 1.0);
        s.default_font_size = s.default_font_size.clamp(10, 40);
        s.default_size[0] = s.default_size[0].clamp(180, 1200);
        s.default_size[1] = s.default_size[1].clamp(140, 1200);
        s.backup_keep = s.backup_keep.clamp(1, 100);
        for hk in [&mut s.hotkey_new, &mut s.hotkey_toggle_all, &mut s.hotkey_manager, &mut s.hotkey_quick] {
            *hk = hk.trim().to_string();
            if hk.is_empty() {
                return Err("热键不能为空".into());
            }
        }
        s.ai.mode = crate::ai::valid_mode(&s.ai.mode);
        s.ai.base_url = s.ai.base_url.trim().trim_end_matches('/').to_string();
        if !s.ai.base_url.is_empty() && !valid_ai_base_url(&s.ai.base_url) {
            return Err("为了安全，AI 智能增强接口地址请使用 https://（本机调试可用 http://localhost 或 http://127.0.0.1）".into());
        }
        s.ai.model = s.ai.model.trim().to_string();
        if s.ai.model.chars().count() > 60 {
            return Err("AI 智能增强模型名太长，最多 60 个字符".into());
        }
        s.ai.api_key = s.ai.api_key.trim().to_string();
        if s.ai.api_key.chars().count() > 200 {
            return Err("AI 智能增强密钥太长".into());
        }
        self.settings = s;
        self.save_settings_file()?;
        Ok(self.settings.clone())
    }

    pub fn set_data_dir(&mut self, new_dir: &str) -> Result<Settings, String> {
        let trimmed = new_dir.trim();
        let target = if trimmed.is_empty() {
            self.root_dir.clone()
        } else {
            PathBuf::from(trimmed)
        };
        if !target.is_absolute() {
            return Err("请填绝对路径".into());
        }
        if target == self.data_dir {
            return Ok(self.settings.clone());
        }
        fs::create_dir_all(&target).map_err(|e| format!("创建目录失败: {e}"))?;
        if target != self.root_dir && !is_dir_empty(&target) {
            return Err("目标文件夹不是空的，请选一个空文件夹".into());
        }
        for name in ["notes", "images", "backups", "meta.json", "countdowns.json", "ai-history.json"] {
            move_path(&self.data_dir.join(name), &target.join(name))?;
        }
        self.data_dir = target.clone();
        self.settings.data_dir = if target == self.root_dir {
            String::new()
        } else {
            target.to_string_lossy().to_string()
        };
        self.save_settings_file()?;
        Ok(self.settings.clone())
    }

    pub fn set_lock(&mut self, enabled: bool, password: Option<String>) -> Result<(), String> {
        if enabled {
            match password {
                Some(pw) if !pw.trim().is_empty() => {
                    let salt: String = rand::thread_rng()
                        .sample_iter(&Alphanumeric)
                        .take(16)
                        .map(char::from)
                        .collect();
                    let hash = hash_password(&salt, &pw);
                    self.settings.lock = LockConfig {
                        enabled: true,
                        salt,
                        hash,
                    };
                }
                Some(_) => return Err("密码不能为空".into()),
                None => {
                    if !self.settings.lock.enabled {
                        return Err("密码不能为空".into());
                    }
                }
            }
        } else {
            self.settings.lock = LockConfig::default();
        }
        self.save_settings_file()
    }

    pub fn verify_password(&self, password: &str) -> bool {
        if !self.settings.lock.enabled {
            return true;
        }
        hash_password(&self.settings.lock.salt, password) == self.settings.lock.hash
    }

    fn zip_add_file<W: Write + std::io::Seek>(
        zw: &mut zip::ZipWriter<W>,
        name: &str,
        path: &Path,
    ) -> Result<(), String> {
        if !path.is_file() {
            return Ok(());
        }
        let data = fs::read(path).map_err(|e| format!("读取失败: {e}"))?;
        let opts = zip::write::SimpleFileOptions::default()
            .compression_method(zip::CompressionMethod::Deflated);
        zw.start_file(name, opts).map_err(|e| format!("打包失败: {e}"))?;
        zw.write_all(&data).map_err(|e| format!("打包失败: {e}"))?;
        Ok(())
    }

    fn zip_add_dir<W: Write + std::io::Seek>(
        zw: &mut zip::ZipWriter<W>,
        prefix: &str,
        dir: &Path,
    ) -> Result<(), String> {
        let Ok(rd) = fs::read_dir(dir) else {
            return Ok(());
        };
        for entry in rd.flatten() {
            let path = entry.path();
            if path.is_file() {
                let name = format!("{prefix}/{}", entry.file_name().to_string_lossy());
                Self::zip_add_file(zw, &name, &path)?;
            }
        }
        Ok(())
    }

    pub fn create_backup(&mut self) -> Result<PathBuf, String> {
        fs::create_dir_all(self.backups_dir()).map_err(|e| format!("创建备份目录失败: {e}"))?;
        let ts = Local::now().format("%Y%m%d-%H%M%S%3f").to_string();
        let mut path = self.backups_dir().join(format!("便签贴-backup-{ts}.zip"));
        let mut n = 2;
        while path.exists() {
            path = self.backups_dir().join(format!("便签贴-backup-{ts}-{n}.zip"));
            n += 1;
        }
        let tmp = self.backups_dir().join(format!(".backup-{ts}.tmp"));
        {
            let file = fs::File::create(&tmp).map_err(|e| format!("创建备份失败: {e}"))?;
            let mut zw = zip::ZipWriter::new(file);
            Self::zip_add_dir(&mut zw, "notes", &self.notes_dir())?;
            Self::zip_add_dir(&mut zw, "images", &self.images_dir())?;
            Self::zip_add_file(&mut zw, "meta.json", &self.data_dir.join("meta.json"))?;
            Self::zip_add_file(&mut zw, "countdowns.json", &self.data_dir.join("countdowns.json"))?;
            Self::zip_add_file(&mut zw, "ai-history.json", &self.data_dir.join("ai-history.json"))?;
            // 备份里的设置不带 AI 密钥
            let mut masked = self.settings.clone();
            masked.ai.api_key.clear();
            let settings_bytes = serde_json::to_vec(&masked).map_err(|e| format!("序列化失败: {e}"))?;
            let opts = zip::write::SimpleFileOptions::default();
            zw.start_file("settings.json", opts).map_err(|e| format!("打包失败: {e}"))?;
            zw.write_all(&settings_bytes).map_err(|e| format!("打包失败: {e}"))?;
            zw.finish().map_err(|e| format!("打包失败: {e}"))?;
        }
        fs::rename(&tmp, &path).map_err(|e| format!("保存备份失败: {e}"))?;
        self.settings.last_backup = Some(now_str());
        self.save_settings_file()?;
        self.rotate_backups();
        Ok(path)
    }

    fn backup_files(&self) -> Vec<PathBuf> {
        let mut files: Vec<PathBuf> = fs::read_dir(self.backups_dir())
            .map(|rd| {
                rd.flatten()
                    .map(|e| e.path())
                    .filter(|p| {
                        p.file_name()
                            .and_then(|n| n.to_str())
                            .map(|n| n.starts_with("便签贴-backup-") && n.ends_with(".zip"))
                            .unwrap_or(false)
                    })
                    .collect()
            })
            .unwrap_or_default();
        files.sort();
        files.reverse();
        files
    }

    fn rotate_backups(&self) {
        let keep = self.settings.backup_keep.max(1) as usize;
        let files = self.backup_files();
        for old in files.into_iter().skip(keep) {
            let _ = fs::remove_file(old);
        }
    }

    pub fn backup_due(&self) -> bool {
        let Some(raw) = self.settings.last_backup.as_deref() else {
            return true;
        };
        let Ok(dt) = DateTime::parse_from_rfc3339(raw) else {
            return true;
        };
        (Local::now() - dt.with_timezone(&Local)).num_hours() >= 24
    }

    pub fn clear_backups(&mut self) -> Result<(), String> {
        for f in self.backup_files() {
            let _ = fs::remove_file(f);
        }
        self.settings.last_backup = None;
        self.save_settings_file()
    }

    pub fn export_zip(&self, dest: &Path) -> Result<PathBuf, String> {
        if let Some(parent) = dest.parent() {
            fs::create_dir_all(parent).map_err(|e| format!("创建目录失败: {e}"))?;
        }
        let tmp = dest.with_extension("zip.tmp");
        {
            let file = fs::File::create(&tmp).map_err(|e| format!("创建导出文件失败: {e}"))?;
            let mut zw = zip::ZipWriter::new(file);
            Self::zip_add_dir(&mut zw, "notes", &self.notes_dir())?;
            Self::zip_add_dir(&mut zw, "images", &self.images_dir())?;
            Self::zip_add_file(&mut zw, "meta.json", &self.data_dir.join("meta.json"))?;
            Self::zip_add_file(&mut zw, "countdowns.json", &self.data_dir.join("countdowns.json"))?;
            Self::zip_add_file(&mut zw, "ai-history.json", &self.data_dir.join("ai-history.json"))?;
            let manifest = serde_json::json!({
                "app": "便签贴",
                "version": 1,
                "exported_at": now_str()
            });
            let opts = zip::write::SimpleFileOptions::default();
            zw.start_file("manifest.json", opts).map_err(|e| format!("打包失败: {e}"))?;
            zw.write_all(manifest.to_string().as_bytes())
                .map_err(|e| format!("打包失败: {e}"))?;
            zw.finish().map_err(|e| format!("打包失败: {e}"))?;
        }
        fs::rename(&tmp, dest).map_err(|e| format!("保存导出文件失败: {e}"))?;
        Ok(dest.to_path_buf())
    }

    fn import_md_content(&mut self, desired_id: Option<&str>, content: &str, meta: Option<&NoteMeta>) -> bool {
        let mut id = desired_id
            .filter(|x| valid_id(x))
            .map(|x| x.to_string())
            .unwrap_or_else(|| self.new_note_id());
        if self.note_exists(&id) {
            id = self.new_note_id();
        }
        if write_atomic(&self.note_path(&id), content.as_bytes()).is_err() {
            return false;
        }
        let now = now_str();
        let mut m = meta.cloned().unwrap_or_default();
        m.window = None;
        m.visible = true;
        m.reminded = false;
        if m.created_at.is_empty() {
            m.created_at = now.clone();
        }
        m.updated_at = now;
        m.color = valid_color(&m.color);
        m.opacity = m.opacity.clamp(0.3, 1.0);
        m.font_size = m.font_size.clamp(10, 40);
        self.meta.notes.insert(id, m);
        true
    }

    fn collect_md_files(dir: &Path, out: &mut Vec<PathBuf>, depth: usize) {
        if depth > 6 {
            return;
        }
        let Ok(rd) = fs::read_dir(dir) else {
            return;
        };
        for entry in rd.flatten() {
            let p = entry.path();
            let name = entry.file_name().to_string_lossy().to_string();
            if name.starts_with('.') || name == "__MACOSX" {
                continue;
            }
            if p.is_dir() {
                Self::collect_md_files(&p, out, depth + 1);
            } else if p.extension().and_then(|e| e.to_str()).map(|e| e.eq_ignore_ascii_case("md")).unwrap_or(false) {
                out.push(p);
            }
        }
    }

    pub fn import_path(&mut self, path: &Path) -> Result<ImportResult, String> {
        if !path.exists() {
            return Err("文件或文件夹不存在".into());
        }
        let mut imported = 0usize;
        let mut skipped = 0usize;
        if path.is_dir() {
            let mut files = Vec::new();
            Self::collect_md_files(path, &mut files, 0);
            if files.is_empty() {
                return Err("文件夹里没有 .md 文件".into());
            }
            for f in files {
                let stem = f.file_stem().and_then(|s| s.to_str()).unwrap_or("");
                match fs::read_to_string(&f) {
                    Ok(content) => {
                        let desired = sanitize_stem(stem);
                        if self.import_md_content(Some(&desired), &content, None) {
                            imported += 1;
                        } else {
                            skipped += 1;
                        }
                    }
                    Err(_) => skipped += 1,
                }
            }
        } else if path.extension().and_then(|e| e.to_str()).map(|e| e.eq_ignore_ascii_case("md")).unwrap_or(false) {
            let content = fs::read_to_string(path).map_err(|e| format!("读取失败: {e}"))?;
            let stem = path.file_stem().and_then(|s| s.to_str()).unwrap_or("");
            if self.import_md_content(Some(&sanitize_stem(stem)), &content, None) {
                imported += 1;
            } else {
                skipped += 1;
            }
        } else if path.extension().and_then(|e| e.to_str()).map(|e| e.eq_ignore_ascii_case("zip")).unwrap_or(false) {
            let file = fs::File::open(path).map_err(|e| format!("打开失败: {e}"))?;
            let mut archive = zip::ZipArchive::new(file).map_err(|e| format!("不是有效的 zip: {e}"))?;
            let mut imported_meta: BTreeMap<String, NoteMeta> = BTreeMap::new();
            let mut imported_countdowns: Vec<Countdown> = Vec::new();
            if let Ok(mut f) = archive.by_name("meta.json") {
                let mut s = String::new();
                if f.read_to_string(&mut s).is_ok() {
                    if let Ok(mf) = serde_json::from_str::<MetaFile>(&s) {
                        imported_meta = mf.notes;
                    }
                }
            }
            if let Ok(mut f) = archive.by_name("countdowns.json") {
                let mut s = String::new();
                if f.read_to_string(&mut s).is_ok() {
                    if let Ok(cf) = serde_json::from_str::<CountdownFile>(&s) {
                        imported_countdowns = cf.items;
                    }
                }
            }
            let mut entries: Vec<(String, Vec<u8>)> = Vec::new();
            for i in 0..archive.len() {
                let Ok(mut f) = archive.by_index(i) else {
                    continue;
                };
                if f.is_dir() || f.size() > 50 * 1024 * 1024 {
                    continue;
                }
                let Some(enclosed) = f.enclosed_name() else {
                    continue;
                };
                let name = enclosed.to_string_lossy().replace('\\', "/");
                if name.starts_with('.') || name.contains("__MACOSX") {
                    continue;
                }
                if name.ends_with(".md") && name.starts_with("notes/") {
                    let mut data = Vec::new();
                    if f.read_to_end(&mut data).is_ok() {
                        entries.push((name, data));
                    }
                } else if name.starts_with("images/") && !name.ends_with('/') {
                    let mut data = Vec::new();
                    if f.read_to_end(&mut data).is_ok() {
                        entries.push((name, data));
                    }
                }
            }
            for (name, data) in entries {
                if name.starts_with("images/") {
                    let fname = name.trim_start_matches("images/");
                    if !valid_id(fname) {
                        continue;
                    }
                    let dest = self.images_dir().join(fname);
                    if !dest.exists() {
                        let _ = fs::create_dir_all(self.images_dir());
                        let _ = fs::write(dest, data);
                    }
                    continue;
                }
                let stem = name.trim_start_matches("notes/").trim_end_matches(".md");
                let content = String::from_utf8_lossy(&data).to_string();
                let meta = imported_meta.get(stem);
                if self.import_md_content(Some(stem), &content, meta) {
                    imported += 1;
                } else {
                    skipped += 1;
                }
            }
            for mut cd in imported_countdowns {
                if self.countdowns.items.iter().any(|x| x.id == cd.id) {
                    cd.id = self.new_countdown_id();
                }
                cd.on_desktop = false;
                cd.window = None;
                self.countdowns.items.push(cd);
            }
            if !self.countdowns.items.is_empty() {
                let _ = self.save_countdowns_file();
            }
        } else {
            return Err("只支持 .md 文件、文件夹或 .zip 备份".into());
        }
        self.save_meta_file()?;
        Ok(ImportResult { imported, skipped })
    }

    pub fn data_usage(&self) -> DataUsage {
        let backups = self.backup_files();
        DataUsage {
            paths: self.paths_info(),
            data_bytes: dir_size(&self.data_dir),
            notes_bytes: dir_size(&self.notes_dir()),
            images_bytes: dir_size(&self.images_dir()),
            backups_bytes: dir_size(&self.backups_dir()),
            backup_count: backups.len(),
            webview_bytes: dir_size(&paths::webview_dir()),
            program_bytes: dir_size(&paths::program_dir()),
            note_count: self.meta.notes.len(),
        }
    }

    fn new_countdown_id(&self) -> String {
        let base = format!("cd-{}", Local::now().format("%Y%m%d-%H%M%S"));
        if !self.countdowns.items.iter().any(|x| x.id == base) {
            return base;
        }
        for i in 2..1000 {
            let cand = format!("{base}-{i}");
            if !self.countdowns.items.iter().any(|x| x.id == cand) {
                return cand;
            }
        }
        base
    }

    pub fn countdown_days(&self, date: &str) -> i64 {
        let Ok(target) = NaiveDate::parse_from_str(date.trim(), "%Y-%m-%d") else {
            return 0;
        };
        let today = Local::now().date_naive();
        (target - today).num_days()
    }

    /// 周年重复：倒数模式算到下一次纪念日，正数模式算最近一次纪念日过了多少天。
    pub fn countdown_days_with(&self, date: &str, repeat: &str, mode: &str) -> i64 {
        let Ok(base) = NaiveDate::parse_from_str(date.trim(), "%Y-%m-%d") else {
            return 0;
        };
        if repeat != "yearly" {
            return self.countdown_days(date);
        }
        let today = Local::now().date_naive();
        let with_year = |year: i32| -> Option<NaiveDate> {
            let month = base.format("%m").to_string().parse::<u32>().ok()?;
            let day = base.format("%d").to_string().parse::<u32>().ok()?;
            let first = NaiveDate::from_ymd_opt(year, month, 1)?;
            let next_month = if month == 12 {
                NaiveDate::from_ymd_opt(year + 1, 1, 1)?
            } else {
                NaiveDate::from_ymd_opt(year, month + 1, 1)?
            };
            let last_day = (next_month - first).num_days() as u32;
            NaiveDate::from_ymd_opt(year, month, day.min(last_day))
        };
        let mut y = today.format("%Y").to_string().parse::<i32>().unwrap_or(2026);
        if mode == "elapsed" {
            let mut cand = with_year(y).unwrap_or(today);
            if cand > today {
                if let Some(prev) = with_year(y - 1) {
                    cand = prev;
                }
            }
            (cand - today).num_days()
        } else {
            let mut cand = with_year(y).unwrap_or(today);
            if cand < today {
                y += 1;
                cand = with_year(y).unwrap_or(cand);
            }
            (cand - today).num_days()
        }
    }

    fn countdown_dto(&self, c: &Countdown) -> CountdownDto {
        CountdownDto {
            id: c.id.clone(),
            title: c.title.clone(),
            date: c.date.clone(),
            mode: c.mode.clone(),
            color: c.color.clone(),
            on_desktop: c.on_desktop,
            window: c.window.clone(),
            created_at: c.created_at.clone(),
            days: self.countdown_days_with(&c.date, &c.repeat, &c.mode),
            repeat: if c.repeat == "yearly" { "yearly".into() } else { "none".into() },
        }
    }

    pub fn list_countdowns(&self) -> Vec<CountdownDto> {
        let mut items: Vec<CountdownDto> = self.countdowns.items.iter().map(|c| self.countdown_dto(c)).collect();
        items.sort_by(|a, b| a.days.cmp(&b.days));
        items
    }

    pub fn save_countdown(&mut self, input: CountdownInput) -> Result<CountdownDto, String> {
        let title = input.title.trim().to_string();
        if title.is_empty() {
            return Err("标题不能为空".into());
        }
        let date = input.date.trim().to_string();
        if NaiveDate::parse_from_str(&date, "%Y-%m-%d").is_err() {
            return Err("日期格式应为 YYYY-MM-DD".into());
        }
        let mode = if input.mode == "elapsed" { "elapsed" } else { "countdown" }.to_string();
        let color = valid_color(&input.color);
        let repeat = match input.repeat.as_deref() {
            Some("yearly") => "yearly".to_string(),
            _ => "none".to_string(),
        };
        let cd = if let Some(id) = input.id {
            let item = self
                .countdowns
                .items
                .iter_mut()
                .find(|x| x.id == id)
                .ok_or_else(|| "倒计时不存在".to_string())?;
            item.title = title;
            item.date = date;
            item.mode = mode;
            item.color = color;
            item.on_desktop = input.on_desktop;
            item.repeat = repeat;
            item.clone()
        } else {
            let item = Countdown {
                id: self.new_countdown_id(),
                title,
                date,
                mode,
                color,
                on_desktop: input.on_desktop,
                window: None,
                created_at: now_str(),
                repeat,
            };
            self.countdowns.items.push(item.clone());
            item
        };
        self.save_countdowns_file()?;
        Ok(self.countdown_dto(&cd))
    }

    pub fn delete_countdown(&mut self, id: &str) -> Result<(), String> {
        let before = self.countdowns.items.len();
        self.countdowns.items.retain(|x| x.id != id);
        if self.countdowns.items.len() == before {
            return Err("倒计时不存在".into());
        }
        self.save_countdowns_file()
    }

    pub fn set_countdown_desktop(&mut self, id: &str, on_desktop: bool) -> Result<Countdown, String> {
        let item = self
            .countdowns
            .items
            .iter_mut()
            .find(|x| x.id == id)
            .ok_or_else(|| "倒计时不存在".to_string())?;
        item.on_desktop = on_desktop;
        let cloned = item.clone();
        self.save_countdowns_file()?;
        Ok(cloned)
    }

    pub fn set_countdown_window_state(&mut self, id: &str, state: WindowState) -> Result<(), String> {
        let item = self
            .countdowns
            .items
            .iter_mut()
            .find(|x| x.id == id)
            .ok_or_else(|| "倒计时不存在".to_string())?;
        item.window = Some(state);
        self.save_countdowns_file()
    }

    pub fn save_image(&self, note_id: &str, data: &[u8], ext: &str) -> Result<String, String> {
        let ext = match ext.to_lowercase().as_str() {
            "png" => "png",
            "jpg" | "jpeg" => "jpg",
            "gif" => "gif",
            "webp" => "webp",
            _ => return Err("不支持的图片格式".into()),
        };
        if data.is_empty() || data.len() > 20 * 1024 * 1024 {
            return Err("图片太大或为空".into());
        }
        let dir = self.images_dir();
        fs::create_dir_all(&dir).map_err(|e| format!("创建图片目录失败: {e}"))?;
        let ts = Local::now().format("%Y%m%d-%H%M%S%.3f").to_string().replace('.', "");
        let name = format!("{}-{}.{}", sanitize_stem(note_id), ts, ext);
        write_atomic(&dir.join(&name), data)?;
        Ok(format!("images/{name}"))
    }

    pub fn read_image_data_url(&self, rel_path: &str) -> Result<String, String> {
        let clean = rel_path.trim().trim_start_matches('/');
        if clean.contains("..") || !clean.starts_with("images/") {
            return Err("图片路径无效".into());
        }
        let path = self.data_dir.join(clean);
        let bytes = fs::read(&path).map_err(|_| "图片不存在".to_string())?;
        let ext = path.extension().and_then(|e| e.to_str()).unwrap_or("png").to_lowercase();
        let mime = match ext.as_str() {
            "jpg" | "jpeg" => "image/jpeg",
            "gif" => "image/gif",
            "webp" => "image/webp",
            _ => "image/png",
        };
        let b64 = base64::engine::general_purpose::STANDARD.encode(bytes);
        Ok(format!("data:{mime};base64,{b64}"))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    fn new_store() -> (tempfile::TempDir, Store) {
        let dir = tempdir().unwrap();
        let root = dir.path().to_path_buf();
        let store = Store::load_at(root, Some(dir.path().to_path_buf()));
        (dir, store)
    }

    #[test]
    fn create_save_list_search() {
        let (_dir, mut store) = new_store();
        let dto = store.create_note(Some("# 会议要点\n\n- 讨论预算\n- 截止周五".into()), Some("blue".into())).unwrap();
        assert_eq!(dto.title, "会议要点");
        assert_eq!(dto.color, "blue");
        assert!(store.note_exists(&dto.id));
        assert_eq!(store.list_notes().len(), 1);

        let saved = store.save_note(&dto.id, "# 会议要点\n\n更新内容：预算通过").unwrap();
        assert_eq!(saved.title, "会议要点");
        assert_eq!(store.read_content(&dto.id).unwrap(), "# 会议要点\n\n更新内容：预算通过");

        let patch = NoteMetaPatch { tags: Some(vec!["工作".into(), " 工作 ".into(), "会议".into()]), ..Default::default() };
        let updated = store.update_meta(&dto.id, patch).unwrap();
        assert_eq!(updated.tags, vec!["会议".to_string(), "工作".to_string()]);

        assert_eq!(store.search_notes("预算", None).len(), 1);
        assert_eq!(store.search_notes("不存在", None).len(), 0);
        assert_eq!(store.search_notes("", Some("工作")).len(), 1);
        assert_eq!(store.search_notes("", Some("生活")).len(), 0);
    }

    #[test]
    fn reminder_due_marks_once() {
        let (_dir, mut store) = new_store();
        let dto = store.create_note(Some("交电费".into()), None).unwrap();
        let past = (Local::now() - chrono::Duration::minutes(5)).to_rfc3339();
        store.update_meta(&dto.id, NoteMetaPatch { remind_at: Some(past), ..Default::default() }).unwrap();
        let hits = store.due_reminders();
        assert_eq!(hits.len(), 1);
        assert_eq!(hits[0].title, "交电费");
        assert!(store.due_reminders().is_empty());
        let cleared = store.update_meta(&dto.id, NoteMetaPatch { remind_at: Some(String::new()), ..Default::default() }).unwrap();
        assert!(cleared.remind_at.is_none());
        assert!(!cleared.reminded);
        assert!(store.update_meta(&dto.id, NoteMetaPatch { remind_at: Some("bad-time".into()), ..Default::default() }).is_err());
    }

    #[test]
    fn rename_and_delete() {
        let (_dir, mut store) = new_store();
        let dto = store.create_note(Some("旧名字".into()), None).unwrap();
        let renamed = store.rename_note(&dto.id, "20261231-新名字").unwrap();
        assert_eq!(renamed.id, "20261231-新名字");
        assert!(!store.note_exists(&dto.id));
        assert!(store.note_exists("20261231-新名字"));
        store.delete_note("20261231-新名字", false).unwrap();
        assert!(!store.note_exists("20261231-新名字"));
        assert!(store.list_notes().is_empty());
    }

    #[test]
    fn backup_rotation_and_export_import() {
        let (dir, mut store) = new_store();
        let dto = store.create_note(Some("备份测试".into()), Some("pink".into())).unwrap();
        store.update_settings(Settings { backup_keep: 2, ..Default::default() }).unwrap();
        let p1 = store.create_backup().unwrap();
        std::thread::sleep(std::time::Duration::from_millis(5));
        let p2 = store.create_backup().unwrap();
        std::thread::sleep(std::time::Duration::from_millis(5));
        let p3 = store.create_backup().unwrap();
        assert!(!p1.exists());
        assert!(p2.exists() && p3.exists());
        assert_eq!(store.backup_files().len(), 2);
        assert!(store.backup_files().contains(&p3));
        assert!(store.backup_files().contains(&p2));

        let export = dir.path().join("export.zip");
        store.export_zip(&export).unwrap();
        let dir2 = tempdir().unwrap();
        let mut store2 = Store::load_at(dir2.path().to_path_buf(), Some(dir2.path().to_path_buf()));
        let res = store2.import_path(&export).unwrap();
        assert_eq!(res.imported, 1);
        let imported = store2.get_note(&dto.id).unwrap();
        assert_eq!(imported.content, "备份测试");
        assert_eq!(imported.color, "pink");

        store2.clear_backups().unwrap();
        assert_eq!(store2.backup_files().len(), 0);
    }

    #[test]
    fn update_settings_validates_ai_base_and_fields() {
        let (_dir, mut store) = new_store();
        let with_ai = |ai: AiSettings| Settings { ai, ..Default::default() };
        let with_base = |base: &str| {
            with_ai(AiSettings {
                base_url: base.into(),
                model: "m".into(),
                api_key: "k".into(),
                ..Default::default()
            })
        };
        for bad in ["http://example.com/v1", "ftp://example.com/v1", "http://localhost.evil.com/v1", "http://127.0.0.1.evil.com/v1"] {
            let err = store.update_settings(with_base(bad)).unwrap_err();
            assert!(err.contains("为了安全"), "{bad}: {err}");
            assert!(err.contains("https://"), "{bad}: {err}");
            assert!(err.contains("http://localhost"), "{bad}: {err}");
            assert!(err.contains("http://127.0.0.1"), "{bad}: {err}");
        }
        for good in ["https://example.com/v1/", "http://localhost", "http://localhost:8000/v1", "http://127.0.0.1:8000"] {
            let saved = store.update_settings(with_base(good)).unwrap();
            assert_eq!(saved.ai.base_url, good.trim_end_matches('/'), "{good}");
        }
        // 留空允许，使用内置模型
        let saved = store.update_settings(with_base("")).unwrap();
        assert_eq!(saved.ai.base_url, "");
        // 模型名、密钥长度与模式归一
        let err = store
            .update_settings(with_ai(AiSettings { model: "a".repeat(61), ..Default::default() }))
            .unwrap_err();
        assert!(err.contains("最多 60 个字符"), "{err}");
        let err = store
            .update_settings(with_ai(AiSettings { api_key: "k".repeat(201), ..Default::default() }))
            .unwrap_err();
        assert!(err.contains("密钥太长"), "{err}");
        let saved = store
            .update_settings(with_ai(AiSettings { mode: "weird".into(), ..Default::default() }))
            .unwrap();
        assert_eq!(saved.ai.mode, "standard");
        let saved = store
            .update_settings(with_ai(AiSettings { mode: "precise".into(), ..Default::default() }))
            .unwrap();
        assert_eq!(saved.ai.mode, "precise");
    }

    #[test]
    fn lock_verify() {
        let (_dir, mut store) = new_store();
        assert!(store.verify_password("anything"));
        assert!(store.set_lock(true, Some("".into())).is_err());
        store.set_lock(true, Some("2580".into())).unwrap();
        assert!(store.settings.lock.enabled);
        assert!(store.verify_password("2580"));
        assert!(!store.verify_password("0000"));
        store.set_lock(false, None).unwrap();
        assert!(!store.settings.lock.enabled);
        assert!(store.verify_password("0000"));
    }

    #[test]
    fn countdown_days_and_crud() {
        let (_dir, mut store) = new_store();
        let target = (Local::now().date_naive() + chrono::Duration::days(10)).format("%Y-%m-%d").to_string();
        let dto = store
            .save_countdown(CountdownInput {
                id: None,
                title: "考试".into(),
                date: target.clone(),
                mode: "countdown".into(),
                color: "green".into(),
                on_desktop: true,
                repeat: None,
            })
            .unwrap();
        assert_eq!(dto.days, 10);
        assert_eq!(store.list_countdowns().len(), 1);
        assert!(store
            .save_countdown(CountdownInput {
                id: None,
                title: "".into(),
                date: target,
                mode: "countdown".into(),
                color: "green".into(),
                on_desktop: false,
                repeat: None,
            })
            .is_err());
        store.set_countdown_desktop(&dto.id, false).unwrap();
        store.delete_countdown(&dto.id).unwrap();
        assert!(store.list_countdowns().is_empty());
    }

    #[test]
    fn countdown_yearly_repeat() {
        let (_dir, store) = new_store();
        let today = Local::now().date_naive();
        // 去年今天的日期，周年倒数应为 0 或正数（下一次纪念日）
        let past = format!("{}-{:02}-{:02}", today.format("%Y").to_string().parse::<i32>().unwrap() - 1, today.format("%m"), today.format("%d"));
        let next = store.countdown_days_with(&past, "yearly", "countdown");
        assert!(next >= 0 && next <= 366);
        let elapsed = store.countdown_days_with(&past, "yearly", "elapsed");
        assert!(elapsed <= 0 && elapsed >= -366);
        // 非重复时按原始日期算，去年今天应为负
        assert!(store.countdown_days_with(&past, "none", "countdown") < -300);
    }

    #[test]
    fn history_snapshot_and_restore() {
        let (_dir, mut store) = new_store();
        let dto = store.create_note(Some("第一版".into()), None).unwrap();
        store.save_note(&dto.id, "第二版").unwrap();
        store.save_note(&dto.id, "第三版").unwrap();
        let hist = store.list_history(&dto.id);
        assert_eq!(hist.len(), 2);
        assert!(hist.iter().any(|h| h.preview.contains("第一版")));
        let oldest = hist.last().unwrap().at.clone();
        let restored = store.restore_history(&dto.id, &oldest).unwrap();
        assert_eq!(restored.content, "第一版");
        assert!(store.history_content(&dto.id, "../x").is_err());
        // 每张最多保留 10 份
        for i in 0..15 {
            store.save_note(&dto.id, &format!("第{i}次")).unwrap();
        }
        assert!(store.list_history(&dto.id).len() <= 10);
    }

    #[test]
    fn ai_history_persist_truncate_and_mark_undone() {
        let (dir, mut store) = new_store();
        assert!(store.list_ai_history().is_empty());
        for i in 0..105 {
            store
                .add_ai_history(AiHistoryEntry {
                    id: format!("h-{i}"),
                    instruction: format!("指令{i}"),
                    undoable: true,
                    ..Default::default()
                })
                .unwrap();
        }
        let list = store.list_ai_history();
        assert_eq!(list.len(), 100);
        assert_eq!(list[0].id, "h-104");
        assert_eq!(list[99].id, "h-5");
        store.mark_ai_history_undone("h-104", "已撤回").unwrap();
        assert!(store.mark_ai_history_undone("h-不存在", "x").is_err());
        let again = store.list_ai_history();
        assert!(again[0].undone);
        assert_eq!(again[0].undo_note, "已撤回");

        // 重新加载能读回来
        let reloaded = Store::load_at(dir.path().to_path_buf(), Some(dir.path().to_path_buf()));
        let list = reloaded.list_ai_history();
        assert_eq!(list.len(), 100);
        assert!(list[0].undone);
        assert_eq!(list[0].undo_note, "已撤回");

        // 备份与导出 zip 都带 ai-history.json
        let backup = store.create_backup().unwrap();
        let file = std::fs::File::open(&backup).unwrap();
        let mut archive = zip::ZipArchive::new(file).unwrap();
        assert!(archive.by_name("ai-history.json").is_ok());
        let export = dir.path().join("export-ai.zip");
        store.export_zip(&export).unwrap();
        let file = std::fs::File::open(&export).unwrap();
        let mut archive = zip::ZipArchive::new(file).unwrap();
        assert!(archive.by_name("ai-history.json").is_ok());
    }

    #[test]
    fn title_preview_and_text_helpers() {
        assert_eq!(note_title("\n# 标题\n正文"), "标题");
        assert_eq!(note_title("- [ ] 买菜"), "买菜");
        assert_eq!(note_title(""), "空便签");
        assert_eq!(note_preview("# 标题\n**粗体** 内容"), "粗体 内容");
        assert_eq!(word_count("你好 世界\nabc"), 7);
        assert_eq!(sanitize_stem("a/b:c*?"), "abc");
        assert!(!valid_id("../x"));
        assert!(valid_id("20261231-193000"));
    }
}

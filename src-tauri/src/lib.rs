mod ai;
mod commands;
mod dsl;
mod install;
mod models;
mod paths;
mod reminders;
mod state;
mod store;
mod tray;
mod windows;

use models::Settings;
use state::AppState;
use store::Store;
use tauri::{AppHandle, Manager};

pub fn register_hotkeys(app: &AppHandle, settings: &Settings) {
    use tauri_plugin_global_shortcut::{GlobalShortcutExt, Shortcut};
    let state = app.state::<AppState>();
    let gs = app.global_shortcut();
    let _ = gs.unregister_all();
    let mut errors = Vec::new();
    let items = [
        ("新建便签", &settings.hotkey_new),
        ("快速记录", &settings.hotkey_quick),
        ("显示/隐藏全部", &settings.hotkey_toggle_all),
        ("打开管理", &settings.hotkey_manager),
    ];
    for (name, raw) in items {
        match raw.parse::<Shortcut>() {
            Ok(sc) => {
                if let Err(e) = gs.register(sc) {
                    errors.push(format!("{name} {raw} 注册失败：{e}"));
                }
            }
            Err(e) => errors.push(format!("{name} {raw} 格式不对：{e}")),
        }
    }
    *state.hotkey_errors.lock().unwrap() = errors;
}

fn handle_shortcut(app: &AppHandle, shortcut: &tauri_plugin_global_shortcut::Shortcut) {
    let settings = {
        let state = app.state::<AppState>();
        state
            .store
            .lock()
            .map(|s| s.settings.clone())
            .unwrap_or_default()
    };
    let matches = |raw: &str| {
        raw.parse::<tauri_plugin_global_shortcut::Shortcut>()
            .map(|x| &x == shortcut)
            .unwrap_or(false)
    };
    if matches(&settings.hotkey_new) {
        let _ = commands::create_note_internal(app, None, None, None);
    } else if matches(&settings.hotkey_quick) {
        let _ = commands::open_quick_capture_internal(app);
    } else if matches(&settings.hotkey_toggle_all) {
        let _ = commands::toggle_all_internal(app);
    } else if matches(&settings.hotkey_manager) {
        let _ = windows::create_manager_window(app, None);
    }
}

pub fn run() {
    #[cfg(windows)]
    {
        if install::maybe_relocate() {
            return;
        }
    }

    let first_run = !paths::root_dir().join("settings.json").exists();
    let store = Store::load();
    let autostart = store.settings.autostart;
    let state = AppState::new(store);

    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            let _ = commands::show_all_internal(app);
            let _ = windows::create_manager_window(app, None);
        }))
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(|app, shortcut, event| {
                    if event.state() == tauri_plugin_global_shortcut::ShortcutState::Pressed {
                        handle_shortcut(app, shortcut);
                    }
                })
                .build(),
        )
        .manage(state)
        .invoke_handler(tauri::generate_handler![
            commands::bootstrap,
            commands::list_notes,
            commands::search_notes,
            commands::get_note,
            commands::create_note,
            commands::save_note,
            commands::update_note_meta,
            commands::set_note_window_state,
            commands::hide_note,
            commands::open_note,
            commands::show_all_notes,
            commands::hide_all_notes,
            commands::toggle_all_notes,
            commands::delete_note,
            commands::rename_note,
            commands::window_ready,
            commands::take_manager_tab,
            commands::get_settings,
            commands::save_settings,
            commands::get_hotkey_errors,
            commands::set_data_dir,
            commands::set_lock,
            commands::unlock,
            commands::lock_now,
            commands::is_locked,
            commands::list_countdowns,
            commands::save_countdown,
            commands::delete_countdown,
            commands::set_countdown_desktop,
            commands::set_countdown_window_state,
            commands::save_image,
            commands::read_image,
            commands::data_usage,
            commands::backup_now,
            commands::clear_backups,
            commands::clear_webview_cache,
            commands::open_folder,
            commands::export_notes,
            commands::import_path,
            commands::open_url,
            commands::open_settings,
            commands::quit_app,
            commands::uninstall_app,
            commands::open_quick_capture,
            commands::quick_close,
            commands::quick_save,
            commands::list_note_history,
            commands::restore_note_history,
            commands::ai_organize_note,
            commands::ai_plan_note,
            commands::ai_apply_note,
            commands::ai_quick_note,
            commands::ai_history_list,
            commands::ai_history_undo,
        ])
        .setup(move |app| {
            let handle = app.handle().clone();

            if let Err(e) = install::ensure_shortcuts(autostart) {
                install::log_startup(&format!("创建快捷方式失败: {e}"));
            }
            if let Err(e) = tray::setup_tray(&handle) {
                install::log_startup(&format!("创建托盘失败: {e}"));
            }
            let settings = {
                let state = handle.state::<AppState>();
                state
                    .store
                    .lock()
                    .map(|s| s.settings.clone())
                    .unwrap_or_default()
            };
            register_hotkeys(&handle, &settings);

            let (notes_to_show, countdowns_to_show, welcome_created) = {
                let state = handle.state::<AppState>();
                let mut store = state.store.lock().unwrap();
                let mut welcome_created = false;
                if first_run {
                    if store.create_note(Some(store::welcome_content()), None).is_ok() {
                        welcome_created = true;
                    }
                }
                let notes = store.list_notes();
                let notes_to_show: Vec<(String, models::NoteMeta)> = notes
                    .iter()
                    .filter(|n| n.visible)
                    .filter_map(|n| store.meta.notes.get(&n.id).map(|m| (n.id.clone(), m.clone())))
                    .collect();
                let cds: Vec<models::Countdown> = store
                    .countdowns
                    .items
                    .iter()
                    .filter(|c| c.on_desktop)
                    .cloned()
                    .collect();
                (notes_to_show, cds, welcome_created)
            };
            if welcome_created {
                let _ = tray::rebuild(&handle);
            }
            for (id, meta) in notes_to_show {
                if let Err(e) = windows::create_note_window(&handle, &id, &meta) {
                    install::log_startup(&format!("恢复便签窗口失败 {id}: {e}"));
                }
            }
            for cd in countdowns_to_show {
                let _ = windows::create_countdown_window(&handle, &cd);
            }

            reminders::spawn(handle.clone());

            // 监听 notes 目录：外部编辑器改了 .md 时通知窗口同步
            let watch_handle = handle.clone();
            std::thread::spawn(move || {
                use std::collections::HashMap;
                let mut snapshot: HashMap<String, (u64, Option<std::time::SystemTime>)> = HashMap::new();
                loop {
                    std::thread::sleep(std::time::Duration::from_secs(2));
                    let state = watch_handle.state::<AppState>();
                    if state.locked.load(std::sync::atomic::Ordering::Relaxed) {
                        continue;
                    }
                    let dir = match state.store.lock() {
                        Ok(s) => s.notes_dir(),
                        Err(_) => continue,
                    };
                    let mut current: HashMap<String, (u64, Option<std::time::SystemTime>)> = HashMap::new();
                    if let Ok(rd) = std::fs::read_dir(&dir) {
                        for entry in rd.flatten() {
                            let p = entry.path();
                            if p.extension().and_then(|x| x.to_str()) != Some("md") {
                                continue;
                            }
                            let Some(stem) = p.file_stem().and_then(|s| s.to_str()) else {
                                continue;
                            };
                            if !store::valid_id(stem) {
                                continue;
                            }
                            let meta = entry.metadata().ok();
                            let len = meta.as_ref().map(|m| m.len()).unwrap_or(0);
                            let mt = meta.and_then(|m| m.modified().ok());
                            current.insert(stem.to_string(), (len, mt));
                        }
                    }
                    let mut changed: Vec<String> = Vec::new();
                    for (id, v) in &current {
                        if snapshot.get(id) != Some(v) {
                            changed.push(id.clone());
                        }
                    }
                    snapshot = current;
                    if !changed.is_empty() {
                        use tauri::Emitter;
                        let _ = watch_handle.emit("notes-external-changed", changed);
                    }
                }
            });

            let backup_handle = handle.clone();
            std::thread::spawn(move || {
                let mut first = true;
                loop {
                    std::thread::sleep(std::time::Duration::from_secs(if first { 6 } else { 6 * 3600 }));
                    first = false;
                    let state = backup_handle.state::<AppState>();
                    let due = state.store.lock().map(|s| s.backup_due()).unwrap_or(false);
                    if due {
                        let ok = state
                            .store
                            .lock()
                            .map(|mut s| s.create_backup().is_ok())
                            .unwrap_or(false);
                        if ok {
                            use tauri::Emitter;
                            let _ = backup_handle.emit("data-changed", ());
                        }
                    }
                }
            });

            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

use crate::models::note_title_short;
use crate::AppState;
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem, Submenu};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Manager};

const ICON: &[u8] = include_bytes!("../icons/icon.png");

pub fn setup_tray(app: &AppHandle) -> tauri::Result<()> {
    let menu = build_menu(app)?;
    TrayIconBuilder::with_id("main")
        .icon(tauri::image::Image::from_bytes(ICON)?)
        .tooltip("便签贴")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| {
            handle_menu(app, event.id().as_ref());
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::DoubleClick {
                button: MouseButton::Left,
                ..
            }
            | TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                let app = tray.app_handle();
                let _ = crate::commands::show_all_internal(app);
            }
        })
        .build(app)?;
    Ok(())
}

pub fn rebuild(app: &AppHandle) -> Result<(), String> {
    let menu = build_menu(app).map_err(|e| e.to_string())?;
    if let Some(tray) = app.tray_by_id("main") {
        tray.set_menu(Some(menu)).map_err(|e| e.to_string())?;
    }
    Ok(())
}

fn build_menu(app: &AppHandle) -> tauri::Result<Menu<tauri::Wry>> {
    let new_item = MenuItem::with_id(app, "new", "新建便签  Ctrl+Alt+N", true, None::<&str>)?;
    let quick_item = MenuItem::with_id(app, "quick", "快速记录", true, None::<&str>)?;
    let manager = MenuItem::with_id(app, "manager", "管理便签", true, None::<&str>)?;
    let schedule = MenuItem::with_id(app, "schedule", "日程", true, None::<&str>)?;
    let calendar = MenuItem::with_id(app, "calendar", "日历", true, None::<&str>)?;
    let countdown = MenuItem::with_id(app, "countdown", "倒计时", true, None::<&str>)?;
    let show_all = MenuItem::with_id(app, "show_all", "显示全部", true, None::<&str>)?;
    let hide_all = MenuItem::with_id(app, "hide_all", "隐藏全部", true, None::<&str>)?;
    let settings = MenuItem::with_id(app, "settings", "设置", true, None::<&str>)?;
    let about = MenuItem::with_id(app, "about", "关于", true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", "退出", true, None::<&str>)?;

    let mut note_items: Vec<MenuItem<tauri::Wry>> = Vec::new();
    if let Some(state) = app.try_state::<AppState>() {
        if let Ok(mut store) = state.store.lock() {
            let notes = store.list_notes();
            for n in notes.into_iter().take(30) {
                let label = if n.visible {
                    n.title.clone()
                } else {
                    format!("{}（隐藏）", n.title)
                };
                let text = note_title_short(&label, 22);
                let id = format!("note:{}", n.id);
                if let Ok(item) = MenuItem::with_id(app, id, text, true, None::<&str>) {
                    note_items.push(item);
                }
            }
        }
    }

    let note_refs: Vec<&dyn tauri::menu::IsMenuItem<tauri::Wry>> =
        note_items.iter().map(|i| i as &dyn tauri::menu::IsMenuItem<tauri::Wry>).collect();
    let note_list = Submenu::with_items(app, "便签列表", true, &note_refs)?;

    let sep1 = PredefinedMenuItem::separator(app)?;
    let sep2 = PredefinedMenuItem::separator(app)?;
    let sep3 = PredefinedMenuItem::separator(app)?;

    Menu::with_items(
        app,
        &[
            &new_item,
            &quick_item,
            &sep1,
            &note_list,
            &show_all,
            &hide_all,
            &sep2,
            &manager,
            &schedule,
            &calendar,
            &countdown,
            &settings,
            &about,
            &sep3,
            &quit,
        ],
    )
}

fn handle_menu(app: &AppHandle, id: &str) {
    match id {
        "new" => {
            let _ = crate::commands::create_note_internal(app, None, None, None);
        }
        "quick" => {
            let _ = crate::commands::open_quick_capture_internal(app);
        }
        "show_all" => {
            let _ = crate::commands::show_all_internal(app);
        }
        "hide_all" => {
            let _ = crate::commands::hide_all_internal(app);
        }
        "manager" => {
            let _ = crate::windows::create_manager_window(app, None);
        }
        "schedule" => {
            let _ = crate::windows::create_manager_window(app, Some("schedule"));
        }
        "calendar" => {
            let _ = crate::windows::create_manager_window(app, Some("calendar"));
        }
        "countdown" => {
            let _ = crate::windows::create_manager_window(app, Some("countdown"));
        }
        "settings" => {
            let _ = crate::windows::create_settings_window(app);
        }
        "about" => {
            let _ = crate::windows::create_settings_window(app);
            use tauri::Emitter;
            let _ = app.emit("switch-settings-tab", "about");
        }
        "quit" => {
            crate::commands::quit_internal(app);
        }
        other => {
            if let Some(note_id) = other.strip_prefix("note:") {
                let _ = crate::commands::open_note_internal(app, note_id);
            }
        }
    }
}

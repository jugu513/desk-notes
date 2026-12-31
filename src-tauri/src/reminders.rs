use crate::AppState;
use std::sync::atomic::Ordering;
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager};
use tauri_plugin_notification::NotificationExt;

pub fn spawn(app: AppHandle) {
    std::thread::spawn(move || {
        std::thread::sleep(Duration::from_secs(4));
        loop {
            check_once(&app);
            std::thread::sleep(Duration::from_secs(15));
        }
    });
}

fn check_once(app: &AppHandle) {
    let Some(state) = app.try_state::<AppState>() else {
        return;
    };
    let hits = {
        let Ok(mut store) = state.store.lock() else {
            return;
        };
        store.due_reminders()
    };
    if hits.is_empty() {
        return;
    }
    let locked = state.locked.load(Ordering::Relaxed);
    for hit in hits {
        let (title, body) = if locked {
            ("便签贴".to_string(), "有一张便签到时间了，解锁后查看".to_string())
        } else {
            let body = if hit.preview.is_empty() {
                "提醒时间到了".to_string()
            } else {
                hit.preview
            };
            (format!("便签贴 · {}", hit.title), body)
        };
        let _ = app.notification().builder().title(title).body(body).show();
    }
    let _ = app.emit("reminders-fired", ());
    let _ = app.emit("notes-changed", ());
}

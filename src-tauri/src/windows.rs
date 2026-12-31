use crate::models::{Countdown, NoteMeta, WindowState, DEFAULT_H, DEFAULT_W};
use crate::AppState;
use tauri::{AppHandle, Manager, PhysicalPosition, PhysicalSize, WebviewUrl, WebviewWindowBuilder};

fn monitor_info_at(app: &AppHandle, x: i32, y: i32) -> (String, f64) {
    let monitors = app.available_monitors().unwrap_or_default();
    for m in &monitors {
        let pos = m.position();
        let size = m.size();
        let inside = x >= pos.x
            && y >= pos.y
            && x < pos.x + size.width as i32
            && y < pos.y + size.height as i32;
        if inside {
            return (m.name().cloned().unwrap_or_default(), m.scale_factor());
        }
    }
    match app.primary_monitor().ok().flatten() {
        Some(m) => (m.name().cloned().unwrap_or_default(), m.scale_factor()),
        None => (String::new(), 1.0),
    }
}

/// 校验并夹取窗口位置。显示器不在了就回到主屏工作区。
pub fn clamp_rect(app: &AppHandle, state: Option<&WindowState>, default_w: u32, default_h: u32) -> (i32, i32, u32, u32) {
    let monitors = app.available_monitors().unwrap_or_default();
    let primary = app.primary_monitor().ok().flatten();

    let work_of = |m: &tauri::window::Monitor| -> (i32, i32, u32, u32) {
        let wa = m.work_area();
        (wa.position.x, wa.position.y, wa.size.width, wa.size.height)
    };

    let primary_wa = primary
        .as_ref()
        .map(work_of)
        .or_else(|| monitors.first().map(work_of))
        .unwrap_or((0, 0, 1920, 1040));

    let Some(st) = state else {
        let (px, py, pw, ph) = primary_wa;
        let w = default_w.clamp(180, pw.max(180));
        let h = default_h.clamp(140, ph.max(140));
        let x = px + pw.saturating_sub(w + 40) as i32;
        let y = py + 40;
        return (x, y, w, h);
    };

    let mut w = st.w.clamp(180, 4000);
    let mut h = st.h.clamp(140, 4000);

    let chosen = monitors
        .iter()
        .find(|m| m.name().map(|n| n == &st.monitor).unwrap_or(false))
        .or_else(|| {
            let cx = st.x + st.w as i32 / 2;
            let cy = st.y + st.h as i32 / 2;
            monitors.iter().find(|m| {
                let p = m.position();
                let s = m.size();
                cx >= p.x && cy >= p.y && cx < p.x + s.width as i32 && cy < p.y + s.height as i32
            })
        })
        .or(primary.as_ref())
        .or_else(|| monitors.first());

    let Some(mon) = chosen else {
        let (px, py, pw, ph) = primary_wa;
        w = w.min(pw.max(180));
        h = h.min(ph.max(140));
        let x = st.x.clamp(px, px + pw.saturating_sub(w) as i32);
        let y = st.y.clamp(py, py + ph.saturating_sub(h) as i32);
        return (x, y, w, h);
    };

    // 显示器缩放变化时按比例换算尺寸
    if st.scale > 0.0 {
        let cur = mon.scale_factor();
        if (cur - st.scale).abs() > 0.01 {
            let ratio = cur / st.scale;
            w = ((w as f64) * ratio).round() as u32;
            h = ((h as f64) * ratio).round() as u32;
        }
    }

    let (mx, my, mw, mh) = work_of(mon);
    w = w.clamp(180, mw.max(180));
    h = h.clamp(140, mh.max(140));
    let x = st.x.clamp(mx, mx + mw.saturating_sub(w) as i32);
    let y = st.y.clamp(my, my + mh.saturating_sub(h) as i32);
    (x, y, w, h)
}

pub fn create_note_window(app: &AppHandle, id: &str, meta: &NoteMeta) -> Result<(), String> {
    let label = format!("note-{id}");
    if let Some(win) = app.get_webview_window(&label) {
        let _ = win.show();
        let _ = win.set_focus();
        return Ok(());
    }
    let (mut x, mut y, w, h) = clamp_rect(app, meta.window.as_ref(), DEFAULT_W, DEFAULT_H);
    if meta.window.is_none() {
        let n = app
            .webview_windows()
            .keys()
            .filter(|k| k.starts_with("note-") || k.starts_with("countdown-"))
            .count() as i32;
        let off = (n % 6) * 26;
        x -= off;
        y += off;
    }
    let (monitor_name, scale) = monitor_info_at(app, x, y);
    let builder = WebviewWindowBuilder::new(app, &label, WebviewUrl::App("index.html".into()))
        .title("便签贴")
        .inner_size(w as f64 / scale, h as f64 / scale)
        .position(x as f64 / scale, y as f64 / scale)
        .min_inner_size(180.0, 140.0)
        .decorations(false)
        .transparent(true)
        .shadow(false)
        .skip_taskbar(true)
        .always_on_top(meta.pinned)
        .resizable(true)
        .visible(false);
    #[cfg(windows)]
    let builder = builder.no_redirection_bitmap(true);
    let win = builder.build().map_err(|e| format!("创建便签窗口失败: {e}"))?;
    let _ = win.set_position(PhysicalPosition::new(x, y));
    let _ = win.set_size(PhysicalSize::new(w, h));
    if meta.window.is_none() {
        let ws = WindowState {
            x,
            y,
            w,
            h,
            expanded_w: None,
            monitor: monitor_name,
            scale,
        };
        if let Some(state) = app.try_state::<AppState>() {
            if let Ok(mut store) = state.store.lock() {
                let _ = store.set_window_state(id, ws);
            }
        }
    }
    Ok(())
}

pub fn create_countdown_window(app: &AppHandle, cd: &Countdown) -> Result<(), String> {
    let label = format!("countdown-{}", cd.id);
    if let Some(win) = app.get_webview_window(&label) {
        let _ = win.show();
        let _ = win.set_focus();
        return Ok(());
    }
    let (x, y, w, h) = clamp_rect(app, cd.window.as_ref(), 220, 120);
    let (_, scale) = monitor_info_at(app, x, y);
    let builder = WebviewWindowBuilder::new(app, &label, WebviewUrl::App("index.html".into()))
        .title("便签贴 · 倒计时")
        .inner_size(w as f64 / scale, h as f64 / scale)
        .position(x as f64 / scale, y as f64 / scale)
        .min_inner_size(160.0, 90.0)
        .decorations(false)
        .transparent(true)
        .shadow(false)
        .skip_taskbar(true)
        .always_on_top(true)
        .resizable(true)
        .visible(false);
    #[cfg(windows)]
    let builder = builder.no_redirection_bitmap(true);
    let win = builder.build().map_err(|e| format!("创建倒计时窗口失败: {e}"))?;
    let _ = win.set_position(PhysicalPosition::new(x, y));
    let _ = win.set_size(PhysicalSize::new(w, h));
    Ok(())
}

pub fn create_manager_window(app: &AppHandle, tab: Option<&str>) -> Result<(), String> {
    if let Some(tab) = tab {
        if let Some(state) = app.try_state::<AppState>() {
            *state.pending_manager_tab.lock().unwrap() = Some(tab.to_string());
        }
    }
    if let Some(win) = app.get_webview_window("manager") {
        let _ = win.unminimize();
        let _ = win.show();
        let _ = win.set_focus();
        if let Some(tab) = tab {
            use tauri::Emitter;
            let _ = win.emit("switch-tab", tab);
        }
        return Ok(());
    }
    let win = WebviewWindowBuilder::new(app, "manager", WebviewUrl::App("index.html".into()))
        .title("便签贴 · 管理")
        .inner_size(980.0, 660.0)
        .min_inner_size(820.0, 560.0)
        .resizable(true)
        .center()
        .build()
        .map_err(|e| format!("创建管理窗口失败: {e}"))?;
    let _ = win.set_focus();
    Ok(())
}

pub fn create_settings_window(app: &AppHandle) -> Result<(), String> {
    if let Some(win) = app.get_webview_window("settings") {
        let _ = win.unminimize();
        let _ = win.show();
        let _ = win.set_focus();
        return Ok(());
    }
    let win = WebviewWindowBuilder::new(app, "settings", WebviewUrl::App("index.html".into()))
        .title("便签贴 · 设置")
        .inner_size(780.0, 620.0)
        .min_inner_size(700.0, 540.0)
        .resizable(true)
        .center()
        .build()
        .map_err(|e| format!("创建设置窗口失败: {e}"))?;
    let _ = win.set_focus();
    Ok(())
}

pub const QUICK_LABEL: &str = "quick";

/// 快速记录小窗：无边框、置顶，居中到鼠标所在屏幕。
pub fn open_quick_capture(app: &AppHandle) -> Result<(), String> {
    use tauri::Emitter;
    if let Some(win) = app.get_webview_window(QUICK_LABEL) {
        let _ = win.show();
        let _ = win.set_focus();
        let _ = win.emit("quick-shown", ());
        return Ok(());
    }
    let monitors = app.available_monitors().unwrap_or_default();
    let cursor = app.cursor_position().ok();
    let mut chosen: Option<tauri::window::Monitor> = None;
    if let Some(c) = cursor {
        for m in &monitors {
            let p = m.position();
            let s = m.size();
            if c.x >= p.x as f64
                && c.y >= p.y as f64
                && c.x < (p.x + s.width as i32) as f64
                && c.y < (p.y + s.height as i32) as f64
            {
                chosen = Some(m.clone());
                break;
            }
        }
    }
    let mon = chosen
        .or_else(|| app.primary_monitor().ok().flatten())
        .or_else(|| monitors.first().cloned());
    let (mx, my, mw, mh, scale) = match mon {
        Some(m) => {
            let wa = m.work_area();
            (
                wa.position.x,
                wa.position.y,
                wa.size.width as i32,
                wa.size.height as i32,
                m.scale_factor(),
            )
        }
        None => (0, 0, 1920, 1040, 1.0),
    };
    let scale = if scale > 0.0 { scale } else { 1.0 };
    let (lw, lh) = (480.0_f64, 180.0_f64);
    let pw = (lw * scale).round() as i32;
    let ph = (lh * scale).round() as i32;
    let px = mx + ((mw - pw) / 2).max(0);
    let py = my + ((mh - ph) / 2).max(0);
    let builder = WebviewWindowBuilder::new(app, QUICK_LABEL, WebviewUrl::App("index.html".into()))
        .title("快速记录")
        .inner_size(lw, lh)
        .decorations(false)
        .transparent(true)
        .shadow(false)
        .skip_taskbar(true)
        .always_on_top(true)
        .resizable(false)
        .visible(false);
    #[cfg(windows)]
    let builder = builder.no_redirection_bitmap(true);
    let win = builder.build().map_err(|e| format!("创建快速记录窗口失败: {e}"))?;
    let _ = win.set_position(PhysicalPosition::new(px, py));
    let _ = win.show();
    let _ = win.set_focus();
    let _ = win.emit("quick-shown", ());
    Ok(())
}

pub fn hide_window(app: &AppHandle, label: &str) {
    if let Some(win) = app.get_webview_window(label) {
        let _ = win.hide();
    }
}

pub fn close_window(app: &AppHandle, label: &str) {
    if let Some(win) = app.get_webview_window(label) {
        let _ = win.destroy();
    }
}

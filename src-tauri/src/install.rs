use crate::paths;
use std::fs;
use std::path::{Path, PathBuf};

pub fn log_startup(msg: &str) {
    let dir = paths::root_dir().join("logs");
    let _ = fs::create_dir_all(&dir);
    let line = format!("[{}] {}\n", crate::store::now_str(), msg);
    use std::io::Write;
    if let Ok(mut f) = fs::OpenOptions::new()
        .create(true)
        .append(true)
        .open(dir.join("startup.log"))
    {
        let _ = f.write_all(line.as_bytes());
    }
}

pub fn stable_exe_path() -> PathBuf {
    paths::program_dir().join(paths::EXE_NAME)
}

#[cfg(windows)]
fn same_path(a: &Path, b: &Path) -> bool {
    let ca = fs::canonicalize(a).unwrap_or_else(|_| a.to_path_buf());
    let cb = fs::canonicalize(b).unwrap_or_else(|_| b.to_path_buf());
    if cfg!(windows) {
        ca.to_string_lossy().to_lowercase() == cb.to_string_lossy().to_lowercase()
    } else {
        ca == cb
    }
}

/// 首次从下载目录运行时，把程序复制到稳定目录并启动副本。
/// 返回 true 表示已启动副本，当前进程应退出。
#[cfg(windows)]
pub fn maybe_relocate() -> bool {
    let Ok(cur) = std::env::current_exe() else {
        return false;
    };
    let stable = stable_exe_path();
    if same_path(&cur, &stable) {
        return false;
    }
    if let Err(e) = copy_program(&cur, &stable) {
        log_startup(&format!("复制程序副本失败: {e}"));
        return false;
    }
    match std::process::Command::new(&stable).arg("--relocated").spawn() {
        Ok(_) => true,
        Err(e) => {
            log_startup(&format!("启动程序副本失败: {e}"));
            false
        }
    }
}

#[cfg(not(windows))]
#[allow(dead_code)]
pub fn maybe_relocate() -> bool {
    false
}

#[cfg(windows)]
fn copy_program(cur: &Path, stable: &Path) -> Result<(), String> {
    let dir = stable.parent().ok_or_else(|| "目标路径无效".to_string())?;
    fs::create_dir_all(dir).map_err(|e| format!("创建程序目录失败: {e}"))?;
    if stable.exists() {
        let same = match (fs::read(cur), fs::read(stable)) {
            (Ok(a), Ok(b)) => a == b,
            _ => false,
        };
        if same {
            return Ok(());
        }
        // 运行中的 exe 无法覆盖：先留一份旧版，再尝试替换
        let prev = dir.join("NoteStick.prev.exe");
        let _ = fs::copy(stable, &prev);
    }
    let tmp = dir.join("NoteStick.new.exe");
    fs::copy(cur, &tmp).map_err(|e| format!("复制失败: {e}"))?;
    match fs::rename(&tmp, stable) {
        Ok(()) => {}
        Err(e) => {
            let _ = fs::remove_file(&tmp);
            if !stable.exists() {
                return Err(format!("替换失败: {e}"));
            }
            // 副本正在运行，直接用现有副本
        }
    }
    if let Some(parent) = cur.parent() {
        let dll = parent.join("WebView2Loader.dll");
        if dll.is_file() {
            let _ = fs::copy(&dll, dir.join("WebView2Loader.dll"));
        }
    }
    Ok(())
}

pub fn shortcut_target() -> PathBuf {
    let stable = stable_exe_path();
    if stable.is_file() {
        stable
    } else {
        std::env::current_exe().unwrap_or(stable)
    }
}

#[cfg(windows)]
fn make_lnk(lnk: &Path, target: &Path) -> Result<(), String> {
    if let Some(parent) = lnk.parent() {
        let _ = fs::create_dir_all(parent);
    }
    let mut sl = mslnk::ShellLink::new(target).map_err(|e| format!("创建快捷方式失败: {e}"))?;
    sl.set_working_dir(Some(
        target
            .parent()
            .map(|p| p.to_string_lossy().to_string())
            .unwrap_or_default(),
    ));
    sl.set_icon_location(Some(target.to_string_lossy().to_string()));
    sl.create_lnk(lnk).map_err(|e| format!("写入快捷方式失败: {e}"))
}

#[cfg(windows)]
pub fn ensure_shortcuts(autostart: bool) -> Result<(), String> {
    let target = shortcut_target();
    let mut errors: Vec<String> = Vec::new();
    if let Some(desktop) = paths::desktop_dir() {
        let lnk = desktop.join("便签贴.lnk");
        if !lnk.exists() {
            if let Err(e) = make_lnk(&lnk, &target) {
                errors.push(e);
            }
        }
    }
    if let Some(menu) = paths::start_menu_dir() {
        let lnk = menu.join("便签贴.lnk");
        if !lnk.exists() {
            if let Err(e) = make_lnk(&lnk, &target) {
                errors.push(e);
            }
        }
    }
    if let Err(e) = refresh_startup_shortcut(autostart, &target) {
        errors.push(e);
    }
    if errors.is_empty() {
        Ok(())
    } else {
        Err(errors.join("; "))
    }
}

#[cfg(windows)]
pub fn refresh_startup_shortcut(autostart: bool, target: &Path) -> Result<(), String> {
    let Some(startup) = paths::startup_dir() else {
        return Ok(());
    };
    let lnk = startup.join("便签贴.lnk");
    if autostart {
        make_lnk(&lnk, target)
    } else {
        if lnk.exists() {
            let _ = fs::remove_file(&lnk);
        }
        Ok(())
    }
}

#[cfg(not(windows))]
pub fn ensure_shortcuts(_autostart: bool) -> Result<(), String> {
    Ok(())
}

#[cfg(not(windows))]
pub fn refresh_startup_shortcut(_autostart: bool, _target: &Path) -> Result<(), String> {
    Ok(())
}

pub fn remove_shortcuts() {
    if let Some(desktop) = paths::desktop_dir() {
        let _ = fs::remove_file(desktop.join("便签贴.lnk"));
    }
    if let Some(menu) = paths::start_menu_dir() {
        let _ = fs::remove_file(menu.join("便签贴.lnk"));
    }
    if let Some(startup) = paths::startup_dir() {
        let _ = fs::remove_file(startup.join("便签贴.lnk"));
    }
}

/// 卸载：删快捷方式，删程序副本；delete_data 为 true 时连数据一起删。
/// Windows 上正在运行的 exe 不能直接删，交给延迟命令在进程退出后处理。
pub fn uninstall(delete_data: bool, data_dir: &Path) -> Result<(), String> {
    remove_shortcuts();
    let program_dir = paths::program_dir();
    let root_dir = paths::root_dir();
    let webview_dir = paths::webview_dir();

    let mut dirs: Vec<PathBuf> = vec![program_dir.clone()];
    if delete_data {
        dirs.push(root_dir.clone());
        if data_dir != root_dir {
            dirs.push(data_dir.to_path_buf());
        }
        dirs.push(webview_dir.clone());
    }

    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        let mut cmd = String::from("ping 127.0.0.1 -n 3 >nul");
        for d in &dirs {
            cmd.push_str(&format!(" & rmdir /S /Q \"{}\"", d.to_string_lossy()));
        }
        std::process::Command::new("cmd")
            .args(["/C", &cmd])
            .creation_flags(0x08000000)
            .spawn()
            .map_err(|e| format!("启动清理命令失败: {e}"))?;
        Ok(())
    }

    #[cfg(not(windows))]
    {
        for d in &dirs {
            let _ = fs::remove_dir_all(d);
        }
        Ok(())
    }
}

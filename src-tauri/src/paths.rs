use std::env;
use std::fs;
use std::path::{Path, PathBuf};

#[derive(Debug, Clone)]
pub struct AppPaths {
    pub app_dir: PathBuf,
    pub data_dir: PathBuf,
    pub exports_dir: PathBuf,
    pub runtime_config_path: PathBuf,
    pub tessdata_dir: PathBuf,
    pub is_portable: bool,
}

fn is_writable_dir(dir: &Path) -> bool {
    if fs::create_dir_all(dir).is_err() {
        return false;
    }
    let probe = dir.join(format!(".scorebridge-write-test-{}", std::process::id()));
    match fs::write(&probe, b"ok") {
        Ok(()) => {
            let _ = fs::remove_file(&probe);
            true
        }
        Err(_) => false,
    }
}

fn resolve_tessdata_dir(app_dir: &Path, data_dir: &Path) -> PathBuf {
    let candidates = [
        app_dir.join("tessdata"),
        app_dir.join("resources").join("tessdata"),
        data_dir.join("tessdata"),
    ];
    for candidate in &candidates {
        if candidate.is_dir() {
            return candidate.clone();
        }
    }
    candidates[0].clone()
}

fn default_user_data_dir(local_app_data: Option<&Path>, xdg_data_home: Option<&Path>, home: Option<&Path>) -> PathBuf {
    #[cfg(target_os = "windows")]
    {
        if let Some(base) = local_app_data {
            return base.join("ScoreBridgeOMR").join("data");
        }
        if let Some(h) = home {
            return h.join("AppData").join("Local").join("ScoreBridgeOMR").join("data");
        }
        let _ = xdg_data_home;
    }

    #[cfg(target_os = "macos")]
    {
        if let Some(h) = home {
            return h
                .join("Library")
                .join("Application Support")
                .join("ScoreBridgeOMR")
                .join("data");
        }
        let _ = (local_app_data, xdg_data_home);
    }

    #[cfg(all(not(target_os = "windows"), not(target_os = "macos")))]
    {
        if let Some(xdg) = xdg_data_home {
            return xdg.join("ScoreBridgeOMR").join("data");
        }
        if let Some(h) = home {
            return h.join(".local").join("share").join("ScoreBridgeOMR").join("data");
        }
        let _ = local_app_data;
    }

    env::temp_dir().join("ScoreBridgeOMR").join("data")
}

pub fn resolve_paths_from(
    app_dir: &Path,
    portable_executable_dir: Option<&Path>,
    local_app_data: Option<&Path>,
    xdg_data_home: Option<&Path>,
    home: Option<&Path>,
) -> AppPaths {
    let (data_dir, is_portable) = if let Some(portable_root) = portable_executable_dir {
        let candidate = portable_root.join("ScoreBridgeOMR-data");
        if is_writable_dir(&candidate) {
            (candidate, true)
        } else {
            (default_user_data_dir(local_app_data, xdg_data_home, home), false)
        }
    } else if app_dir.join(".portable").exists() {
        let candidate = app_dir.join("data");
        if is_writable_dir(&candidate) {
            (candidate, true)
        } else {
            (default_user_data_dir(local_app_data, xdg_data_home, home), false)
        }
    } else {
        (default_user_data_dir(local_app_data, xdg_data_home, home), false)
    };

    let exports_dir = data_dir.join("exports");
    let runtime_config_path = data_dir.join("runtime-config.json");
    let tessdata_dir = resolve_tessdata_dir(app_dir, &data_dir);

    AppPaths {
        app_dir: app_dir.to_path_buf(),
        data_dir,
        exports_dir,
        runtime_config_path,
        tessdata_dir,
        is_portable,
    }
}

pub fn resolve_app_paths() -> AppPaths {
    let app_dir = env::current_exe()
        .ok()
        .and_then(|exe| exe.parent().map(Path::to_path_buf))
        .or_else(|| env::current_dir().ok())
        .unwrap_or_else(|| PathBuf::from("."));

    let portable_executable_dir = env::var_os("PORTABLE_EXECUTABLE_DIR")
        .filter(|v| !v.is_empty())
        .map(PathBuf::from);
    let local_app_data = env::var_os("LOCALAPPDATA")
        .filter(|v| !v.is_empty())
        .map(PathBuf::from);
    let xdg_data_home = env::var_os("XDG_DATA_HOME")
        .filter(|v| !v.is_empty())
        .map(PathBuf::from);
    let home = env::var_os("HOME")
        .or_else(|| env::var_os("USERPROFILE"))
        .filter(|v| !v.is_empty())
        .map(PathBuf::from);

    resolve_paths_from(
        &app_dir,
        portable_executable_dir.as_deref(),
        local_app_data.as_deref(),
        xdg_data_home.as_deref(),
        home.as_deref(),
    )
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::{SystemTime, UNIX_EPOCH};

    fn make_temp_dir(prefix: &str) -> PathBuf {
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let dir = env::temp_dir().join(format!("scorebridge-{prefix}-{}-{nanos}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn portable_marker_uses_adjacent_data_dir() {
        let app_dir = make_temp_dir("portable-marker");
        let fallback_dir = make_temp_dir("fallback-unused");
        fs::write(app_dir.join(".portable"), b"").unwrap();

        let paths = resolve_paths_from(
            &app_dir,
            None,
            Some(&fallback_dir),
            Some(&fallback_dir),
            Some(&fallback_dir),
        );

        assert!(paths.is_portable);
        assert_eq!(paths.data_dir, app_dir.join("data"));
        assert_eq!(paths.exports_dir, app_dir.join("data").join("exports"));
        assert_eq!(
            paths.runtime_config_path,
            app_dir.join("data").join("runtime-config.json")
        );

        let _ = fs::remove_dir_all(&app_dir);
        let _ = fs::remove_dir_all(&fallback_dir);
    }

    #[test]
    fn portable_executable_dir_env_uses_scorebridge_data_subdir() {
        let app_dir = make_temp_dir("portable-env-app");
        let exe_dir = make_temp_dir("portable-env-root");

        let paths = resolve_paths_from(&app_dir, Some(&exe_dir), None, None, None);

        assert!(paths.is_portable);
        assert_eq!(paths.data_dir, exe_dir.join("ScoreBridgeOMR-data"));

        let _ = fs::remove_dir_all(&app_dir);
        let _ = fs::remove_dir_all(&exe_dir);
    }

    #[test]
    fn fallback_when_no_portable_marker() {
        let app_dir = make_temp_dir("installed-app");
        let user_root = make_temp_dir("user-root");

        let paths = resolve_paths_from(
            &app_dir,
            None,
            Some(&user_root),
            Some(&user_root),
            Some(&user_root),
        );

        assert!(!paths.is_portable);
        assert!(paths.data_dir.starts_with(&user_root));
        assert!(paths.data_dir.ends_with(Path::new("ScoreBridgeOMR").join("data")));

        let _ = fs::remove_dir_all(&app_dir);
        let _ = fs::remove_dir_all(&user_root);
    }
}

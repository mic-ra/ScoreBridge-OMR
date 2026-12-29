pub mod check;
pub mod config;
pub mod paths;
pub mod splash;
pub mod url_guard;

use config::{load_runtime_config, normalize_ui_language, sanitize_optional_path, write_runtime_config, RuntimeDesktopConfig};
use paths::{resolve_app_paths, AppPaths};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use splash::{build_splash_html, percent_encode_data_url, SPLASH_STAGES};
use std::env;
use std::process::Command;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Mutex;
use std::thread;
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use tauri::{Manager, State, WebviewUrl, WebviewWindowBuilder};
use url::Url;
use url_guard::sanitize_allowed_github_url;

pub const APP_VERSION: &str = env!("CARGO_PKG_VERSION");
pub const FIXED_GITHUB_REPO: &str = "mic-ra/ScoreBridge-OMR";
const INCREMENT_7_PENDING: &str =
    "Not yet implemented in Increment 6 (scheduled for Increment 7).";

pub struct AppState {
    pub paths: AppPaths,
    pub config: Mutex<RuntimeDesktopConfig>,
    pub version: String,
    pub last_heartbeat_ms: AtomicU64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DesktopStatusResponse {
    pub standalone: bool,
    pub is_portable: bool,
    pub app_version: String,
    pub ui_language: String,
    pub musescore_detected_path: Option<String>,
    pub configured_musescore_path: String,
    pub auto_check_updates: bool,
    pub github_repo: String,
}

fn deserialize_double_option<'de, D, T>(deserializer: D) -> Result<Option<Option<T>>, D::Error>
where
    D: serde::Deserializer<'de>,
    T: Deserialize<'de>,
{
    Ok(Some(Option::deserialize(deserializer)?))
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DesktopSettingsPayload {
    pub ui_language: Option<String>,
    #[serde(default, deserialize_with = "deserialize_double_option")]
    pub musescore_path: Option<Option<String>>,
    pub auto_check_updates: Option<bool>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DesktopSettingsResponse {
    pub ui_language: String,
    pub musescore_detected_path: Option<String>,
    pub configured_musescore_path: String,
    pub auto_check_updates: bool,
}

fn current_unix_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

fn build_status_response(paths: &AppPaths, cfg: &RuntimeDesktopConfig, version: &str) -> DesktopStatusResponse {
    DesktopStatusResponse {
        standalone: true,
        is_portable: paths.is_portable,
        app_version: version.to_string(),
        ui_language: cfg.ui_language.clone(),
        musescore_detected_path: None,
        configured_musescore_path: cfg.musescore_path.clone().unwrap_or_default(),
        auto_check_updates: cfg.auto_check_updates,
        github_repo: FIXED_GITHUB_REPO.to_string(),
    }
}

fn is_splash_hold_preview() -> bool {
    if env::args().any(|arg| arg == "--splash-preview") {
        return true;
    }
    env::var("SCOREBRIDGE_SPLASH_HOLD")
        .map(|v| v.trim() == "1")
        .unwrap_or(false)
}

fn open_url_safely(safe_url: &str) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    let status = Command::new("explorer").arg(safe_url).spawn();

    #[cfg(target_os = "macos")]
    let status = Command::new("open").arg(safe_url).spawn();

    #[cfg(all(not(target_os = "windows"), not(target_os = "macos")))]
    let status = Command::new("xdg-open").arg(safe_url).spawn();

    status
        .map(|_| ())
        .map_err(|e| format!("Failed to open external browser: {e}"))
}

#[tauri::command]
fn get_desktop_status(state: State<'_, AppState>) -> Result<DesktopStatusResponse, String> {
    let cfg = state
        .config
        .lock()
        .map_err(|_| "Runtime config state lock poisoned.".to_string())?;
    Ok(build_status_response(&state.paths, &cfg, &state.version))
}

#[tauri::command]
fn desktop_heartbeat(state: State<'_, AppState>) {
    state
        .last_heartbeat_ms
        .store(current_unix_ms(), Ordering::Relaxed);
}

#[tauri::command]
fn update_desktop_settings(
    payload: DesktopSettingsPayload,
    state: State<'_, AppState>,
) -> Result<DesktopSettingsResponse, String> {
    let mut cfg = state
        .config
        .lock()
        .map_err(|_| "Runtime config state lock poisoned.".to_string())?;

    if let Some(ref lang) = payload.ui_language {
        cfg.ui_language = normalize_ui_language(Some(lang));
    }
    if let Some(ref path_opt) = payload.musescore_path {
        cfg.musescore_path = sanitize_optional_path(path_opt.as_deref());
    }
    if let Some(auto_check) = payload.auto_check_updates {
        cfg.auto_check_updates = auto_check;
    }

    write_runtime_config(&state.paths.runtime_config_path, &cfg)?;

    Ok(DesktopSettingsResponse {
        ui_language: cfg.ui_language.clone(),
        musescore_detected_path: None,
        configured_musescore_path: cfg.musescore_path.clone().unwrap_or_default(),
        auto_check_updates: cfg.auto_check_updates,
    })
}

#[tauri::command]
fn open_external_url(url: String) -> Result<(), String> {
    let Some(safe_url) = sanitize_allowed_github_url(&url) else {
        return Err("Blocked external URL: only allowed HTTPS GitHub links may be opened.".to_string());
    };
    open_url_safely(&safe_url)
}

#[tauri::command]
fn check_desktop_updates() -> Result<Value, String> {
    Err(INCREMENT_7_PENDING.to_string())
}

#[tauri::command]
fn open_in_musescore(_payload: Value) -> Result<Value, String> {
    Err(INCREMENT_7_PENDING.to_string())
}

#[tauri::command]
fn omr_guided_init(_payload: Value) -> Result<Value, String> {
    Err(INCREMENT_7_PENDING.to_string())
}

#[tauri::command]
fn omr_guided_step(_payload: Value) -> Result<Value, String> {
    Err(INCREMENT_7_PENDING.to_string())
}

#[tauri::command]
fn omr_detect_instruments(_payload: Value) -> Result<Value, String> {
    Err(INCREMENT_7_PENDING.to_string())
}

#[tauri::command]
fn omr_detect_harmonies(_payload: Value) -> Result<Value, String> {
    Err(INCREMENT_7_PENDING.to_string())
}

#[tauri::command]
fn omr_detect_lyric_bands(_payload: Value) -> Result<Value, String> {
    Err(INCREMENT_7_PENDING.to_string())
}

#[tauri::command]
fn omr_detect_lyrics(_payload: Value) -> Result<Value, String> {
    Err(INCREMENT_7_PENDING.to_string())
}

pub fn run() {
    let paths = resolve_app_paths();
    let initial_cfg = load_runtime_config(&paths.runtime_config_path);
    let is_portable = paths.is_portable;
    let hold_preview = is_splash_hold_preview();

    let state = AppState {
        paths,
        config: Mutex::new(initial_cfg),
        version: APP_VERSION.to_string(),
        last_heartbeat_ms: AtomicU64::new(current_unix_ms()),
    };

    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(main_win) = app.get_webview_window("main") {
                let _ = main_win.show();
                let _ = main_win.unminimize();
                let _ = main_win.set_focus();
            }
        }))
        .manage(state)
        .setup(move |app| {
            let splash_html = build_splash_html(APP_VERSION, is_portable, hold_preview);
            let splash_data_url = percent_encode_data_url(&splash_html);
            if let Ok(parsed_url) = Url::parse(&splash_data_url) {
                let _ = WebviewWindowBuilder::new(app, "splash", WebviewUrl::External(parsed_url))
                    .title(format!("ScoreBridge OMR — {APP_VERSION}"))
                    .inner_size(480.0, 240.0)
                    .resizable(false)
                    .decorations(false)
                    .always_on_top(true)
                    .center()
                    .visible(true)
                    .build();
            }

            if !hold_preview {
                let handle = app.handle().clone();
                thread::spawn(move || {
                    for (pct, label) in SPLASH_STAGES {
                        if let Some(splash_win) = handle.get_webview_window("splash") {
                            let label_json =
                                serde_json::to_string(label).unwrap_or_else(|_| "\"\"".to_string());
                            let js = format!("window.__updateSplash({pct}, {label_json});");
                            let _ = splash_win.eval(&js);
                        }
                        thread::sleep(Duration::from_millis(120));
                    }

                    if let Some(main_win) = handle.get_webview_window("main") {
                        let _ = main_win.show();
                        let _ = main_win.set_focus();
                    }
                    if let Some(splash_win) = handle.get_webview_window("splash") {
                        let _ = splash_win.close();
                    }
                });
            }

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            get_desktop_status,
            desktop_heartbeat,
            update_desktop_settings,
            check_desktop_updates,
            open_in_musescore,
            omr_guided_init,
            omr_guided_step,
            omr_detect_instruments,
            omr_detect_harmonies,
            omr_detect_lyric_bands,
            omr_detect_lyrics,
            open_external_url,
        ])
        .run(tauri::generate_context!())
        .expect("error while running ScoreBridge OMR desktop application");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn desktop_status_serializes_expected_camel_case_fields() {
        let paths = AppPaths {
            app_dir: std::path::PathBuf::from("/tmp/app"),
            data_dir: std::path::PathBuf::from("/tmp/data"),
            exports_dir: std::path::PathBuf::from("/tmp/data/exports"),
            runtime_config_path: std::path::PathBuf::from("/tmp/data/runtime-config.json"),
            tessdata_dir: std::path::PathBuf::from("/tmp/app/tessdata"),
            is_portable: true,
        };
        let cfg = RuntimeDesktopConfig::default();
        let status = build_status_response(&paths, &cfg, "2.5.1");
        let val = serde_json::to_value(status).unwrap();
        assert_eq!(val["standalone"], serde_json::json!(true));
        assert_eq!(val["isPortable"], serde_json::json!(true));
        assert_eq!(val["appVersion"], serde_json::json!("2.5.1"));
        assert_eq!(val["uiLanguage"], serde_json::json!("en"));
        assert_eq!(val["autoCheckUpdates"], serde_json::json!(true));
        assert_eq!(val["githubRepo"], serde_json::json!(FIXED_GITHUB_REPO));
    }

    #[test]
    fn increment_7_stubs_return_clear_pending_message() {
        assert_eq!(check_desktop_updates().unwrap_err(), INCREMENT_7_PENDING);
        assert_eq!(
            open_in_musescore(serde_json::json!({})).unwrap_err(),
            INCREMENT_7_PENDING
        );
        assert_eq!(
            omr_guided_init(serde_json::json!({})).unwrap_err(),
            INCREMENT_7_PENDING
        );
        assert_eq!(
            omr_guided_step(serde_json::json!({})).unwrap_err(),
            INCREMENT_7_PENDING
        );
        assert_eq!(
            omr_detect_instruments(serde_json::json!({})).unwrap_err(),
            INCREMENT_7_PENDING
        );
        assert_eq!(
            omr_detect_harmonies(serde_json::json!({})).unwrap_err(),
            INCREMENT_7_PENDING
        );
        assert_eq!(
            omr_detect_lyric_bands(serde_json::json!({})).unwrap_err(),
            INCREMENT_7_PENDING
        );
        assert_eq!(
            omr_detect_lyrics(serde_json::json!({})).unwrap_err(),
            INCREMENT_7_PENDING
        );
    }
}

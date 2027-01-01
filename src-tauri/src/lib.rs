pub mod check;
pub mod commands;
pub mod config;
pub mod paths;
pub mod splash;
pub mod url_guard;

use commands::musescore::{
    is_safe_musescore_executable, open_in_musescore_impl, resolve_musescore_target,
    OpenInMuseScoreResponse,
};
use commands::omr::{
    detect_lyric_bands_impl, extract_instrument_crops_impl, get_session_raster_impl,
    guided_init_impl, guided_step_impl, read_tessdata_file_impl, DetectLyricBandsPayload,
    DetectLyricBandsResponse, ExtractInstrumentCropsPayload, ExtractInstrumentCropsResponse,
    GuidedInitPayload, GuidedStepPayload, GuidedStepResult, SessionRasterPayload,
    SessionRasterResponse, TessdataFileResponse,
};
use commands::updater::{check_github_updates, GitHubUpdateCheckResult, FIXED_GITHUB_REPO};
use config::{
    load_runtime_config, normalize_ui_language, sanitize_optional_path, write_runtime_config,
    RuntimeDesktopConfig,
};
use omr_core::SessionCache;
use paths::{resolve_app_paths, AppPaths};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use splash::{build_splash_html, percent_encode_data_url, SPLASH_STAGES};
use std::env;
use std::fs;
use std::path::Path;
use std::process::Command;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use tauri::http::{header, Response, StatusCode};
use tauri::{Manager, State, WebviewUrl, WebviewWindowBuilder};
use url::Url;
use url_guard::sanitize_allowed_github_url;

pub const APP_VERSION: &str = env!("CARGO_PKG_VERSION");
const OCR_WEBVIEW_BRIDGE_MSG: &str =
    "Offline Tesseract OCR runs in the Tauri WebView worker bridge via omr_get_session_raster / omr_extract_instrument_crops / omr_read_tessdata_file.";

pub struct AppState {
    pub paths: AppPaths,
    pub config: Mutex<RuntimeDesktopConfig>,
    pub omr_cache: Arc<Mutex<SessionCache>>,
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

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OpenInMuseScorePayload {
    #[serde(default)]
    pub title: String,
    pub music_xml: String,
}

fn current_unix_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

fn build_status_response(
    paths: &AppPaths,
    cfg: &RuntimeDesktopConfig,
    version: &str,
) -> DesktopStatusResponse {
    let detected = resolve_musescore_target(cfg.musescore_path.as_deref());
    DesktopStatusResponse {
        standalone: true,
        is_portable: paths.is_portable,
        app_version: version.to_string(),
        ui_language: cfg.ui_language.clone(),
        musescore_detected_path: detected,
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

fn serve_tessdata_request(paths: &AppPaths, cfg_tessdata_dir: Option<&str>, raw_path: &str) -> Response<Vec<u8>> {
    let cleaned = raw_path.trim_start_matches('/').trim();
    let allowed = matches!(
        cleaned,
        "deu.traineddata.gz" | "eng.traineddata.gz" | "deu.traineddata" | "eng.traineddata"
    );
    if !allowed {
        return Response::builder()
            .status(StatusCode::NOT_FOUND)
            .header(header::CONTENT_TYPE, "text/plain")
            .body(b"Not found".to_vec())
            .unwrap();
    }

    let base_dir = cfg_tessdata_dir
        .map(Path::new)
        .filter(|p| p.is_dir())
        .unwrap_or(&paths.tessdata_dir);

    for sub in ["", "4.0.0_best_int", "4.0.0"] {
        let candidate = if sub.is_empty() {
            base_dir.join(cleaned)
        } else {
            base_dir.join(sub).join(cleaned)
        };
        if let Ok(meta) = fs::symlink_metadata(&candidate) {
            if !meta.file_type().is_symlink() && meta.is_file() && meta.len() > 0 {
                if let Ok(bytes) = fs::read(&candidate) {
                    let content_type = if cleaned.ends_with(".gz") {
                        "application/gzip"
                    } else {
                        "application/octet-stream"
                    };
                    return Response::builder()
                        .status(StatusCode::OK)
                        .header(header::CONTENT_TYPE, content_type)
                        .header(header::ACCESS_CONTROL_ALLOW_ORIGIN, "*")
                        .body(bytes)
                        .unwrap();
                }
            }
        }
    }

    Response::builder()
        .status(StatusCode::NOT_FOUND)
        .header(header::CONTENT_TYPE, "text/plain")
        .body(b"Tessdata language file not found".to_vec())
        .unwrap()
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
fn focus_main_window(app: tauri::AppHandle) {
    if let Some(main_win) = app.get_webview_window("main") {
        if main_win.is_minimized().unwrap_or(false) || !main_win.is_visible().unwrap_or(true) {
            return;
        }
        let _ = main_win.set_focus();
        #[cfg(windows)]
        {
            let _ = main_win.with_webview(|webview| {
                // Closing a native modal file dialog (<input type="file">) often
                // returns activation only to the outer host HWND; MoveFocus pushes
                // keyboard focus back into WebView2's inner control.
                // COREWEBVIEW2_MOVE_FOCUS_REASON::default() == PROGRAMMATIC (0).
                unsafe {
                    let _ = webview.controller().MoveFocus(Default::default());
                }
            });
        }
    }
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
        let sanitized = sanitize_optional_path(path_opt.as_deref());
        if let Some(ref candidate) = sanitized {
            if !is_safe_musescore_executable(candidate) {
                return Err(
                    "Invalid MuseScore path. Provide an absolute path to a MuseScore executable (outside Downloads/Temp)."
                        .to_string(),
                );
            }
        }
        cfg.musescore_path = sanitized;
    }
    if let Some(auto_check) = payload.auto_check_updates {
        cfg.auto_check_updates = auto_check;
    }

    write_runtime_config(&state.paths.runtime_config_path, &cfg)?;
    let detected = resolve_musescore_target(cfg.musescore_path.as_deref());

    Ok(DesktopSettingsResponse {
        ui_language: cfg.ui_language.clone(),
        musescore_detected_path: detected,
        configured_musescore_path: cfg.musescore_path.clone().unwrap_or_default(),
        auto_check_updates: cfg.auto_check_updates,
    })
}

#[tauri::command]
fn open_external_url(url: String) -> Result<(), String> {
    let Some(safe_url) = sanitize_allowed_github_url(&url) else {
        return Err(
            "Blocked external URL: only allowed HTTPS GitHub links may be opened.".to_string(),
        );
    };
    open_url_safely(&safe_url)
}

#[tauri::command]
async fn check_desktop_updates(
    state: State<'_, AppState>,
) -> Result<GitHubUpdateCheckResult, String> {
    check_github_updates(&state.version).await
}

#[tauri::command]
fn open_in_musescore(
    payload: OpenInMuseScorePayload,
    state: State<'_, AppState>,
) -> Result<OpenInMuseScoreResponse, String> {
    let configured = state
        .config
        .lock()
        .map_err(|_| "Runtime config state lock poisoned.".to_string())?
        .musescore_path
        .clone();
    open_in_musescore_impl(
        &state.paths,
        configured.as_deref(),
        &payload.title,
        &payload.music_xml,
    )
}

#[tauri::command]
async fn omr_guided_init(
    payload: GuidedInitPayload,
    state: State<'_, AppState>,
) -> Result<Value, String> {
    let cache = Arc::clone(&state.omr_cache);
    tauri::async_runtime::spawn_blocking(move || guided_init_impl(&cache, payload))
        .await
        .map_err(|e| format!("OMR worker join error: {e}"))?
}

#[tauri::command]
async fn omr_guided_step(
    payload: GuidedStepPayload,
    state: State<'_, AppState>,
) -> Result<GuidedStepResult, String> {
    let cache = Arc::clone(&state.omr_cache);
    tauri::async_runtime::spawn_blocking(move || guided_step_impl(&cache, payload))
        .await
        .map_err(|e| format!("OMR worker join error: {e}"))?
}

#[tauri::command]
async fn omr_detect_lyric_bands(
    payload: DetectLyricBandsPayload,
    state: State<'_, AppState>,
) -> Result<DetectLyricBandsResponse, String> {
    let cache = Arc::clone(&state.omr_cache);
    tauri::async_runtime::spawn_blocking(move || detect_lyric_bands_impl(&cache, payload))
        .await
        .map_err(|e| format!("OMR worker join error: {e}"))?
}

#[tauri::command]
async fn omr_get_session_raster(
    payload: SessionRasterPayload,
    state: State<'_, AppState>,
) -> Result<SessionRasterResponse, String> {
    let cache = Arc::clone(&state.omr_cache);
    tauri::async_runtime::spawn_blocking(move || get_session_raster_impl(&cache, payload))
        .await
        .map_err(|e| format!("OMR worker join error: {e}"))?
}

#[tauri::command]
async fn omr_extract_instrument_crops(
    payload: ExtractInstrumentCropsPayload,
    state: State<'_, AppState>,
) -> Result<ExtractInstrumentCropsResponse, String> {
    let cache = Arc::clone(&state.omr_cache);
    tauri::async_runtime::spawn_blocking(move || extract_instrument_crops_impl(&cache, payload))
        .await
        .map_err(|e| format!("OMR worker join error: {e}"))?
}

#[tauri::command]
async fn omr_read_tessdata_file(
    lang: String,
    state: State<'_, AppState>,
) -> Result<TessdataFileResponse, String> {
    let paths = state.paths.clone();
    let custom_dir = state
        .config
        .lock()
        .map_err(|_| "Runtime config state lock poisoned.".to_string())?
        .tessdata_dir
        .clone();
    tauri::async_runtime::spawn_blocking(move || {
        read_tessdata_file_impl(&paths, custom_dir.as_deref(), &lang)
    })
    .await
    .map_err(|e| format!("OCR tessdata worker join error: {e}"))?
}

#[tauri::command]
fn omr_detect_instruments(_payload: Value) -> Result<Value, String> {
    Err(OCR_WEBVIEW_BRIDGE_MSG.to_string())
}

#[tauri::command]
fn omr_detect_harmonies(_payload: Value) -> Result<Value, String> {
    Err(OCR_WEBVIEW_BRIDGE_MSG.to_string())
}

#[tauri::command]
fn omr_detect_lyrics(_payload: Value) -> Result<Value, String> {
    Err(OCR_WEBVIEW_BRIDGE_MSG.to_string())
}

pub fn run() {
    let paths = resolve_app_paths();
    let initial_cfg = load_runtime_config(&paths.runtime_config_path);
    let is_portable = paths.is_portable;
    let hold_preview = is_splash_hold_preview();

    let state = AppState {
        paths,
        config: Mutex::new(initial_cfg),
        omr_cache: Arc::new(Mutex::new(SessionCache::default())),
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
        .register_uri_scheme_protocol("tessdata", |ctx, req| {
            let state = ctx.app_handle().state::<AppState>();
            let custom_dir = state
                .config
                .lock()
                .ok()
                .and_then(|c| c.tessdata_dir.clone());
            serve_tessdata_request(&state.paths, custom_dir.as_deref(), req.uri().path())
        })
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
            focus_main_window,
            update_desktop_settings,
            check_desktop_updates,
            open_in_musescore,
            omr_guided_init,
            omr_guided_step,
            omr_detect_instruments,
            omr_detect_harmonies,
            omr_detect_lyric_bands,
            omr_detect_lyrics,
            omr_get_session_raster,
            omr_extract_instrument_crops,
            omr_read_tessdata_file,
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
        let status = build_status_response(&paths, &cfg, "3.2.2");
        let val = serde_json::to_value(status).unwrap();
        assert_eq!(val["standalone"], serde_json::json!(true));
        assert_eq!(val["isPortable"], serde_json::json!(true));
        assert_eq!(val["appVersion"], serde_json::json!("3.2.2"));
        assert_eq!(val["uiLanguage"], serde_json::json!("en"));
        assert_eq!(val["autoCheckUpdates"], serde_json::json!(true));
        assert_eq!(val["githubRepo"], serde_json::json!(FIXED_GITHUB_REPO));
    }

    #[test]
    fn tessdata_protocol_blocks_traversal_and_unknown_files() {
        let paths = AppPaths {
            app_dir: std::path::PathBuf::from("/tmp/app"),
            data_dir: std::path::PathBuf::from("/tmp/data"),
            exports_dir: std::path::PathBuf::from("/tmp/data/exports"),
            runtime_config_path: std::path::PathBuf::from("/tmp/data/runtime-config.json"),
            tessdata_dir: std::path::PathBuf::from("/tmp/app/tessdata"),
            is_portable: false,
        };
        let res = serve_tessdata_request(&paths, None, "/../runtime-config.json");
        assert_eq!(res.status(), StatusCode::NOT_FOUND);
        let res2 = serve_tessdata_request(&paths, None, "/fra.traineddata.gz");
        assert_eq!(res2.status(), StatusCode::NOT_FOUND);
    }
}

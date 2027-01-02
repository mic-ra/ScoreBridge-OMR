use crate::config::{load_runtime_config, RuntimeDesktopConfig};
use crate::paths::AppPaths;
use serde_json::{json, Value};
use std::path::Path;

fn has_traineddata(dir: &Path, lang: &str) -> bool {
    dir.join(format!("{lang}.traineddata.gz")).is_file()
        || dir.join(format!("{lang}.traineddata")).is_file()
}

fn find_dist_index(app_dir: &Path) -> Option<std::path::PathBuf> {
    let candidates = [
        app_dir.join("dist").join("index.html"),
        app_dir.join("resources").join("dist").join("index.html"),
    ];
    for candidate in &candidates {
        if candidate.is_file() {
            return Some(candidate.clone());
        }
    }
    None
}

pub fn run_check_report(paths: &AppPaths, version: &str) -> Value {
    let cfg: RuntimeDesktopConfig = load_runtime_config(&paths.runtime_config_path);
    let tess_dir = cfg
        .tessdata_dir
        .as_deref()
        .map(Path::new)
        .unwrap_or(&paths.tessdata_dir);
    let tess_deu = has_traineddata(tess_dir, "deu");
    let tess_eng = has_traineddata(tess_dir, "eng");
    let dist_index = find_dist_index(&paths.app_dir);
    // In release Tauri binaries, `frontendDist` is compiled directly into the executable.
    let dist_embedded = !cfg!(debug_assertions);
    let dist_ready = dist_index.is_some() || dist_embedded;
    let runtime_config_ready = paths
        .runtime_config_path
        .parent()
        .map(|parent| parent.exists() || std::fs::create_dir_all(parent).is_ok())
        .unwrap_or(false);

    let ok = dist_ready && runtime_config_ready;

    json!({
        "ok": ok,
        "mode": "tauri-check",
        "version": version,
        "isPortable": paths.is_portable,
        "appDir": paths.app_dir.display().to_string(),
        "dataDir": paths.data_dir.display().to_string(),
        "exportsDir": paths.exports_dir.display().to_string(),
        "runtimeConfigPath": paths.runtime_config_path.display().to_string(),
        "runtimeConfigReady": runtime_config_ready,
        "uiLanguage": cfg.ui_language,
        "musescorePath": cfg.musescore_path,
        "distReady": dist_ready,
        "distEmbedded": dist_embedded,
        "tessdata": {
            "dir": tess_dir.display().to_string(),
            "deu": tess_deu,
            "eng": tess_eng
        }
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::env;
    use std::fs;
    use std::time::{SystemTime, UNIX_EPOCH};

    #[test]
    fn check_report_detects_dist_and_tessdata() {
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let root = env::temp_dir().join(format!("scorebridge-check-{}-{nanos}", std::process::id()));
        let app_dir = root.join("app");
        let data_dir = root.join("data");
        let tess_dir = app_dir.join("tessdata");
        fs::create_dir_all(app_dir.join("dist")).unwrap();
        fs::create_dir_all(&data_dir).unwrap();
        fs::create_dir_all(&tess_dir).unwrap();
        fs::write(app_dir.join("dist").join("index.html"), b"<html></html>").unwrap();
        fs::write(tess_dir.join("deu.traineddata.gz"), b"deu").unwrap();
        fs::write(tess_dir.join("eng.traineddata"), b"eng").unwrap();

        let paths = AppPaths {
            app_dir: app_dir.clone(),
            data_dir: data_dir.clone(),
            exports_dir: data_dir.join("exports"),
            runtime_config_path: data_dir.join("runtime-config.json"),
            tessdata_dir: tess_dir,
            is_portable: true,
        };

        let report = run_check_report(&paths, "3.2.3");
        assert_eq!(report["ok"], json!(true));
        assert_eq!(report["mode"], json!("tauri-check"));
        assert_eq!(report["version"], json!("3.2.3"));
        assert_eq!(report["isPortable"], json!(true));
        assert_eq!(report["distReady"], json!(true));
        assert_eq!(report["runtimeConfigReady"], json!(true));
        assert_eq!(report["tessdata"]["deu"], json!(true));
        assert_eq!(report["tessdata"]["eng"], json!(true));

        let _ = fs::remove_dir_all(&root);
    }
}

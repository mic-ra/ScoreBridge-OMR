use serde::{Deserialize, Serialize};
use std::fs::{self, File};
use std::io::Write;
use std::path::Path;
use std::time::{SystemTime, UNIX_EPOCH};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct RuntimeDesktopConfig {
    #[serde(default = "default_ui_language")]
    pub ui_language: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub musescore_path: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub tessdata_dir: Option<String>,
    #[serde(default = "default_auto_check_updates")]
    pub auto_check_updates: bool,
}

fn default_ui_language() -> String {
    "en".to_string()
}

fn default_auto_check_updates() -> bool {
    true
}

impl Default for RuntimeDesktopConfig {
    fn default() -> Self {
        Self {
            ui_language: default_ui_language(),
            musescore_path: None,
            tessdata_dir: None,
            auto_check_updates: default_auto_check_updates(),
        }
    }
}

pub fn normalize_ui_language(raw: Option<&str>) -> String {
    match raw.map(|s| s.trim().to_ascii_lowercase()).as_deref() {
        Some("de") | Some("de-de") | Some("de-at") | Some("de-ch") => "de".to_string(),
        _ => "en".to_string(),
    }
}

pub fn sanitize_optional_path(raw: Option<&str>) -> Option<String> {
    let value = raw?.trim();
    if value.is_empty() {
        return None;
    }
    if value.chars().any(|c| c == '\0' || c.is_control()) {
        return None;
    }
    if value.len() > 1024 {
        return None;
    }
    Some(value.to_string())
}

pub fn load_runtime_config(path: &Path) -> RuntimeDesktopConfig {
    let Ok(raw) = fs::read_to_string(path) else {
        return RuntimeDesktopConfig::default();
    };
    let Ok(mut parsed) = serde_json::from_str::<RuntimeDesktopConfig>(&raw) else {
        return RuntimeDesktopConfig::default();
    };
    parsed.ui_language = normalize_ui_language(Some(&parsed.ui_language));
    parsed.musescore_path = sanitize_optional_path(parsed.musescore_path.as_deref());
    parsed.tessdata_dir = sanitize_optional_path(parsed.tessdata_dir.as_deref());
    parsed
}

pub fn write_runtime_config(path: &Path, config: &RuntimeDesktopConfig) -> Result<(), String> {
    let parent = path
        .parent()
        .ok_or_else(|| "Runtime config path has no parent directory.".to_string())?;
    fs::create_dir_all(parent)
        .map_err(|e| format!("Failed to create config directory '{}': {e}", parent.display()))?;

    let normalized = RuntimeDesktopConfig {
        ui_language: normalize_ui_language(Some(&config.ui_language)),
        musescore_path: sanitize_optional_path(config.musescore_path.as_deref()),
        tessdata_dir: sanitize_optional_path(config.tessdata_dir.as_deref()),
        auto_check_updates: config.auto_check_updates,
    };

    let bytes = serde_json::to_vec_pretty(&normalized)
        .map_err(|e| format!("Failed to serialize runtime config: {e}"))?;

    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    let tmp_path = parent.join(format!(
        ".runtime-config.{}.{}.tmp",
        std::process::id(),
        nanos
    ));

    let write_res = (|| -> Result<(), String> {
        let mut file = File::create(&tmp_path)
            .map_err(|e| format!("Failed to create temp config file: {e}"))?;
        file.write_all(&bytes)
            .map_err(|e| format!("Failed to write temp config file: {e}"))?;
        file.sync_all()
            .map_err(|e| format!("Failed to flush temp config file: {e}"))?;

        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let perms = fs::Permissions::from_mode(0o600);
            fs::set_permissions(&tmp_path, perms)
                .map_err(|e| format!("Failed to set config permissions: {e}"))?;
        }

        fs::rename(&tmp_path, path)
            .map_err(|e| format!("Failed to commit runtime config atomically: {e}"))?;
        Ok(())
    })();

    if write_res.is_err() {
        let _ = fs::remove_file(&tmp_path);
    }

    write_res
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::env;

    fn temp_config_path(name: &str) -> std::path::PathBuf {
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        env::temp_dir()
            .join(format!("scorebridge-cfg-{name}-{}-{nanos}", std::process::id()))
            .join("runtime-config.json")
    }

    #[test]
    fn roundtrip_atomic_config() {
        let path = temp_config_path("roundtrip");
        let cfg = RuntimeDesktopConfig {
            ui_language: "de".to_string(),
            musescore_path: Some("C:\\Program Files\\MuseScore 4\\bin\\MuseScore4.exe".to_string()),
            tessdata_dir: None,
            auto_check_updates: false,
        };

        write_runtime_config(&path, &cfg).unwrap();
        let loaded = load_runtime_config(&path);
        assert_eq!(loaded, cfg);

        let _ = fs::remove_dir_all(path.parent().unwrap());
    }

    #[test]
    fn invalid_ui_language_defaults_to_en() {
        assert_eq!(normalize_ui_language(Some("fr")), "en");
        assert_eq!(normalize_ui_language(Some("DE-de")), "de");
        assert_eq!(normalize_ui_language(None), "en");
    }

    #[test]
    fn rejects_control_characters_in_path() {
        assert_eq!(sanitize_optional_path(Some("bad\0path")), None);
        assert_eq!(sanitize_optional_path(Some("   ")), None);
        assert_eq!(
            sanitize_optional_path(Some("  /usr/bin/mscore  ")),
            Some("/usr/bin/mscore".to_string())
        );
    }
}

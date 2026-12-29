use crate::paths::AppPaths;
use serde::Serialize;
use std::fs::{self, File};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::{SystemTime, UNIX_EPOCH};

const MAX_MUSIC_XML_BYTES: usize = 20 * 1024 * 1024;
static NEXT_EXPORT_SEQ: AtomicU64 = AtomicU64::new(1);

const ALLOWED_MUSESCORE_EXES: &[&str] = &[
    "musescore4.exe",
    "musescore3.exe",
    "musescore.exe",
    "musescore studio 4.exe",
    "mscore.exe",
    "mscore",
    "musescore",
    "musescore4",
];

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OpenInMuseScoreResponse {
    pub ok: bool,
    pub opened_in_musescore: bool,
    pub file_path: String,
    pub musescore_path: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub message: Option<String>,
}

pub fn is_safe_musescore_executable(candidate: &str) -> bool {
    let trimmed = candidate.trim();
    if trimmed.is_empty() || trimmed.len() > 512 {
        return false;
    }
    if trimmed.chars().any(|c| {
        c.is_control()
            || matches!(
                c,
                '"' | '&' | '|' | ';' | '<' | '>' | '`' | '$' | '{' | '}' | '[' | ']' | '\r' | '\n'
            )
    }) {
        return false;
    }

    let path = Path::new(trimmed);
    if !path.is_absolute() {
        return false;
    }

    let normalized = trimmed.replace('\\', "/").to_ascii_lowercase();
    for segment in normalized.split('/') {
        if matches!(segment, "downloads" | "temp" | "tmp") {
            return false;
        }
    }

    let Some(base_name) = path
        .file_name()
        .and_then(|n| n.to_str())
        .map(|s| s.to_ascii_lowercase())
    else {
        return false;
    };
    if !ALLOWED_MUSESCORE_EXES.iter().any(|allowed| *allowed == base_name) {
        return false;
    }

    let Ok(lmeta) = fs::symlink_metadata(path) else {
        return false;
    };
    if lmeta.file_type().is_symlink() || !lmeta.is_file() {
        return false;
    }
    lmeta.len() > 0
}

pub fn find_auto_detected_musescore_path() -> Option<String> {
    let mut candidates: Vec<PathBuf> = Vec::new();

    #[cfg(target_os = "windows")]
    {
        let pf = std::env::var("ProgramFiles").unwrap_or_else(|_| r"C:\Program Files".to_string());
        let pf86 = std::env::var("ProgramFiles(x86)")
            .unwrap_or_else(|_| r"C:\Program Files (x86)".to_string());
        let local = std::env::var("LOCALAPPDATA").unwrap_or_default();

        candidates.push(Path::new(&pf).join("MuseScore 4").join("bin").join("MuseScore4.exe"));
        candidates.push(
            Path::new(&pf)
                .join("MuseScore Studio 4")
                .join("bin")
                .join("MuseScore4.exe"),
        );
        candidates.push(Path::new(&pf86).join("MuseScore 4").join("bin").join("MuseScore4.exe"));
        candidates.push(Path::new(&pf).join("MuseScore 3").join("bin").join("MuseScore3.exe"));
        candidates.push(Path::new(&pf86).join("MuseScore 3").join("bin").join("MuseScore3.exe"));
        if !local.is_empty() {
            candidates.push(
                Path::new(&local)
                    .join("Programs")
                    .join("MuseScore 4")
                    .join("bin")
                    .join("MuseScore4.exe"),
            );
        }
    }

    #[cfg(target_os = "macos")]
    {
        candidates.push(PathBuf::from("/Applications/MuseScore 4.app/Contents/MacOS/mscore"));
        candidates.push(PathBuf::from("/Applications/MuseScore 3.app/Contents/MacOS/mscore"));
    }

    #[cfg(all(not(target_os = "windows"), not(target_os = "macos")))]
    {
        candidates.push(PathBuf::from("/usr/bin/mscore"));
        candidates.push(PathBuf::from("/usr/bin/musescore"));
        candidates.push(PathBuf::from("/usr/local/bin/mscore"));
        candidates.push(PathBuf::from("/snap/bin/musescore"));
    }

    for candidate in candidates {
        if let Some(s) = candidate.to_str() {
            if is_safe_musescore_executable(s) {
                return Some(s.to_string());
            }
        }
    }
    None
}

pub fn resolve_musescore_target(configured: Option<&str>) -> Option<String> {
    if let Some(path) = configured {
        if is_safe_musescore_executable(path) {
            return Some(path.trim().to_string());
        }
    }
    find_auto_detected_musescore_path()
}

pub fn sanitize_music_xml_payload(raw_xml: &str) -> Result<String, String> {
    if raw_xml.is_empty() || raw_xml.len() > MAX_MUSIC_XML_BYTES {
        return Err("MusicXML content is empty or exceeds the 20 MB limit.".to_string());
    }

    let lower = raw_xml.to_ascii_lowercase();
    if lower.contains("<!entity") {
        return Err("Blocked disallowed XML ENTITY declaration.".to_string());
    }
    if has_internal_doctype_subset(&lower) {
        return Err("Blocked disallowed internal DOCTYPE declaration.".to_string());
    }
    if !raw_xml.contains("<score-partwise") && !raw_xml.contains("<score-timewise") {
        return Err("Invalid MusicXML format: missing score-partwise/score-timewise root.".to_string());
    }

    let cleaned: String = raw_xml
        .chars()
        .filter(|&c| {
            let code = c as u32;
            !(code <= 0x08 || code == 0x0B || code == 0x0C || (0x0E..=0x1F).contains(&code) || code == 0x7F)
        })
        .collect();
    Ok(cleaned)
}

fn has_internal_doctype_subset(lower_xml: &str) -> bool {
    let mut search_from = 0;
    while let Some(rel_idx) = lower_xml[search_from..].find("<!doctype") {
        let start = search_from + rel_idx;
        let rest = &lower_xml[start..];
        let mut inside_quote: Option<char> = None;
        for ch in rest.chars() {
            if let Some(q) = inside_quote {
                if ch == q {
                    inside_quote = None;
                }
                continue;
            }
            match ch {
                '"' | '\'' => inside_quote = Some(ch),
                '[' => return true,
                '>' => break,
                _ => {}
            }
        }
        search_from = start + 9;
    }
    false
}

pub fn sanitize_export_stem(raw_title: &str) -> String {
    let trimmed = raw_title.trim();
    if trimmed.is_empty() {
        return "scorebridge-partitur".to_string();
    }

    let mut out = String::new();
    let mut last_dash = false;
    for ch in trimmed.chars() {
        let lower = ch.to_ascii_lowercase();
        let allowed = lower.is_ascii_alphanumeric()
            || matches!(lower, '_' | '-' | 'ä' | 'ö' | 'ü' | 'ß' | 'Ä' | 'Ö' | 'Ü');
        if allowed {
            out.push(if matches!(lower, 'Ä' | 'Ö' | 'Ü') {
                ch.to_lowercase().next().unwrap_or(ch)
            } else {
                lower
            });
            last_dash = false;
        } else if !last_dash && !out.is_empty() {
            out.push('-');
            last_dash = true;
        }
        if out.chars().count() >= 64 {
            break;
        }
    }

    let cleaned = out.trim_matches('-').to_string();
    if cleaned.is_empty() {
        "scorebridge-partitur".to_string()
    } else {
        cleaned
    }
}

fn ensure_private_dir(dir: &Path) -> Result<(), String> {
    fs::create_dir_all(dir)
        .map_err(|e| format!("Failed to create directory '{}': {e}", dir.display()))?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let _ = fs::set_permissions(dir, fs::Permissions::from_mode(0o700));
    }
    Ok(())
}

fn write_private_file_atomic(target: &Path, content: &[u8]) -> Result<(), String> {
    let parent = target
        .parent()
        .ok_or_else(|| "Export path has no parent directory.".to_string())?;
    ensure_private_dir(parent)?;

    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    let seq = NEXT_EXPORT_SEQ.fetch_add(1, Ordering::Relaxed);
    let tmp_path = parent.join(format!(
        ".export-{}-{seq}-{nanos}.tmp",
        std::process::id()
    ));

    let write_res = (|| -> Result<(), String> {
        let mut file =
            File::create(&tmp_path).map_err(|e| format!("Failed to create temp export file: {e}"))?;
        file.write_all(content)
            .map_err(|e| format!("Failed to write temp export file: {e}"))?;
        file.sync_all()
            .map_err(|e| format!("Failed to sync temp export file: {e}"))?;

        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let _ = fs::set_permissions(&tmp_path, fs::Permissions::from_mode(0o600));
        }

        fs::rename(&tmp_path, target)
            .map_err(|e| format!("Failed to commit MusicXML export atomically: {e}"))?;
        Ok(())
    })();

    if write_res.is_err() {
        let _ = fs::remove_file(&tmp_path);
    }
    write_res
}

pub fn open_in_musescore_impl(
    paths: &AppPaths,
    configured_ms_path: Option<&str>,
    title: &str,
    music_xml: &str,
) -> Result<OpenInMuseScoreResponse, String> {
    let clean_xml = sanitize_music_xml_payload(music_xml)?;
    let stem = sanitize_export_stem(title);
    let suffix = (SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.subsec_nanos())
        .unwrap_or(0)
        ^ (NEXT_EXPORT_SEQ.fetch_add(1, Ordering::Relaxed) as u32))
        & 0xFF_FFFF;
    let filename = format!("{stem}-{suffix:06x}.musicxml");

    ensure_private_dir(&paths.exports_dir)?;
    let target_path = paths.exports_dir.join(&filename);
    if !target_path.starts_with(&paths.exports_dir) {
        return Err("Invalid export file path.".to_string());
    }

    write_private_file_atomic(&target_path, clean_xml.as_bytes())?;

    let target_str = target_path.display().to_string();
    let Some(ms_path) = resolve_musescore_target(configured_ms_path) else {
        return Ok(OpenInMuseScoreResponse {
            ok: true,
            opened_in_musescore: false,
            file_path: target_str,
            musescore_path: None,
            message: Some(
                "MusicXML was saved locally, but MuseScore was not found automatically. Set the executable path in Settings or download the .musicxml file directly."
                    .to_string(),
            ),
        });
    };

    Command::new(&ms_path)
        .arg(&target_path)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
        .map_err(|e| format!("Failed to launch MuseScore: {e}"))?;

    Ok(OpenInMuseScoreResponse {
        ok: true,
        opened_in_musescore: true,
        file_path: target_str,
        musescore_path: Some(ms_path),
        message: None,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn validates_music_xml_and_blocks_xxe() {
        let valid = r#"<?xml version="1.0"?><score-partwise version="4.0"></score-partwise>"#;
        assert!(sanitize_music_xml_payload(valid).is_ok());

        let with_entity =
            r#"<!DOCTYPE score-partwise [<!ENTITY xxe SYSTEM "file:///etc/passwd">]><score-partwise/>"#;
        assert!(sanitize_music_xml_payload(with_entity).is_err());

        let with_doctype_subset = r#"<!DOCTYPE score-partwise [ ]><score-partwise/>"#;
        assert!(sanitize_music_xml_payload(with_doctype_subset).is_err());

        assert!(sanitize_music_xml_payload("").is_err());
        assert!(sanitize_music_xml_payload("<html>not xml</html>").is_err());
    }

    #[test]
    fn sanitizes_export_stems() {
        assert_eq!(sanitize_export_stem("Ode to Joy!"), "ode-to-joy");
        assert_eq!(sanitize_export_stem("   "), "scorebridge-partitur");
        assert_eq!(sanitize_export_stem("../../etc/passwd"), "etc-passwd");
    }

    #[test]
    fn rejects_unsafe_musescore_paths() {
        assert!(!is_safe_musescore_executable("musescore4"));
        assert!(!is_safe_musescore_executable("/tmp/musescore4"));
        assert!(!is_safe_musescore_executable("/home/user/Downloads/MuseScore4.exe"));
        assert!(!is_safe_musescore_executable("/usr/bin/mscore; rm -rf /"));
        assert!(!is_safe_musescore_executable("/usr/bin/bash"));
    }

    #[cfg(unix)]
    #[test]
    fn rejects_symlink_executable_and_writes_export_atomically() {
        use std::env;

        struct DirCleanupGuard(PathBuf);
        impl Drop for DirCleanupGuard {
            fn drop(&mut self) {
                let _ = fs::remove_dir_all(&self.0);
            }
        }

        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        // `is_safe_musescore_executable` intentionally rejects `tmp`, `temp`, and `downloads`
        // segments, so avoid `env::temp_dir()` (`/tmp` on Linux) for the synthetic valid path.
        let base_dir = env::var_os("HOME")
            .map(PathBuf::from)
            .filter(|p| {
                if !p.is_absolute() {
                    return false;
                }
                let s = p.to_string_lossy().replace('\\', "/").to_ascii_lowercase();
                !s.split('/').any(|seg| matches!(seg, "downloads" | "temp" | "tmp"))
            })
            .unwrap_or_else(|| env::current_dir().unwrap());
        let root = base_dir.join(format!(
            ".scorebridge-ms-test-{}-{nanos}",
            std::process::id()
        ));
        let _cleanup = DirCleanupGuard(root.clone());

        let bin_dir = root.join("bin");
        let exports_dir = root.join("exports");
        fs::create_dir_all(&bin_dir).unwrap();

        let real_file = bin_dir.join("mscore");
        let link_file = bin_dir.join("musescore4");
        fs::write(&real_file, b"binary").unwrap();
        std::os::unix::fs::symlink(&real_file, &link_file).unwrap();

        assert!(is_safe_musescore_executable(real_file.to_str().unwrap()));
        assert!(!is_safe_musescore_executable(link_file.to_str().unwrap()));

        let paths = AppPaths {
            app_dir: root.clone(),
            data_dir: root.clone(),
            exports_dir: exports_dir.clone(),
            runtime_config_path: root.join("runtime-config.json"),
            tessdata_dir: root.join("tessdata"),
            is_portable: false,
        };
        let xml = r#"<?xml version="1.0"?><score-partwise version="4.0"></score-partwise>"#;
        let res = open_in_musescore_impl(&paths, Some(link_file.to_str().unwrap()), "Test Score", xml)
            .unwrap();
        assert!(res.ok);
        assert!(Path::new(&res.file_path).is_file());
        assert!(Path::new(&res.file_path).starts_with(&exports_dir));
    }
}

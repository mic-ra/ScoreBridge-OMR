use crate::url_guard::sanitize_allowed_github_url;
use serde::{Deserialize, Serialize};
use std::cmp::Ordering;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

pub const FIXED_GITHUB_REPO: &str = "mic-ra/ScoreBridge-OMR";
const REQUEST_TIMEOUT_SECS: u64 = 8;
const MAX_GITHUB_API_BODY_BYTES: usize = 2 * 1024 * 1024;

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GitHubUpdateAsset {
    pub name: String,
    pub download_url: String,
    pub size_bytes: u64,
    pub kind: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GitHubUpdateCheckResult {
    pub ok: bool,
    pub repo: String,
    pub current_version: String,
    pub latest_version: Option<String>,
    pub update_available: bool,
    pub source: String,
    pub release_name: Option<String>,
    pub published_at: Option<String>,
    pub release_url: String,
    pub notes_preview: Option<String>,
    pub assets: Vec<GitHubUpdateAsset>,
    pub checked_at: String,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ParsedSemver {
    pub major: u32,
    pub minor: u32,
    pub patch: u32,
    pub prerelease: String,
}

#[derive(Debug, Deserialize)]
struct GitHubReleaseApiAsset {
    name: Option<String>,
    browser_download_url: Option<String>,
    size: Option<u64>,
}

#[derive(Debug, Deserialize)]
struct GitHubReleaseApiResponse {
    tag_name: Option<String>,
    name: Option<String>,
    published_at: Option<String>,
    html_url: Option<String>,
    body: Option<String>,
    assets: Option<Vec<GitHubReleaseApiAsset>>,
}

#[derive(Debug, Deserialize)]
struct GitHubTagApiItem {
    name: Option<String>,
}

pub fn parse_semver(raw: &str) -> Option<ParsedSemver> {
    let trimmed = raw.trim();
    let stripped = trimmed
        .strip_prefix('v')
        .or_else(|| trimmed.strip_prefix('V'))
        .unwrap_or(trimmed);

    let without_build = stripped.split('+').next().unwrap_or(stripped);
    let (core, prerelease) = match without_build.split_once('-') {
        Some((c, pre)) => (c, pre),
        None => (without_build, ""),
    };

    if prerelease.len() > 40 {
        return None;
    }
    if !prerelease.is_empty()
        && !prerelease
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '.' || c == '-')
    {
        return None;
    }

    let mut parts = core.split('.');
    let major_str = parts.next()?;
    let minor_str = parts.next()?;
    let patch_str = parts.next()?;
    if parts.next().is_some() {
        return None;
    }

    for s in [major_str, minor_str, patch_str] {
        if s.is_empty() || s.len() > 5 || !s.chars().all(|c| c.is_ascii_digit()) {
            return None;
        }
    }

    Some(ParsedSemver {
        major: major_str.parse().ok()?,
        minor: minor_str.parse().ok()?,
        patch: patch_str.parse().ok()?,
        prerelease: prerelease.to_string(),
    })
}

pub fn compare_semver(a_raw: &str, b_raw: &str) -> Ordering {
    let (Some(a), Some(b)) = (parse_semver(a_raw), parse_semver(b_raw)) else {
        return Ordering::Equal;
    };

    match a
        .major
        .cmp(&b.major)
        .then(a.minor.cmp(&b.minor))
        .then(a.patch.cmp(&b.patch))
    {
        Ordering::Equal => {}
        ord => return ord,
    }

    if a.prerelease.is_empty() && !b.prerelease.is_empty() {
        return Ordering::Greater;
    }
    if !a.prerelease.is_empty() && b.prerelease.is_empty() {
        return Ordering::Less;
    }
    if a.prerelease == b.prerelease {
        return Ordering::Equal;
    }

    let a_parts: Vec<&str> = a.prerelease.split('.').collect();
    let b_parts: Vec<&str> = b.prerelease.split('.').collect();
    let max_len = a_parts.len().max(b_parts.len());

    for i in 0..max_len {
        let ap = a_parts.get(i).copied();
        let bp = b_parts.get(i).copied();
        match (ap, bp) {
            (None, Some(_)) => return Ordering::Less,
            (Some(_), None) => return Ordering::Greater,
            (Some(a_seg), Some(b_seg)) => {
                let a_num = if !a_seg.is_empty() && a_seg.chars().all(|c| c.is_ascii_digit()) {
                    a_seg.parse::<u64>().ok()
                } else {
                    None
                };
                let b_num = if !b_seg.is_empty() && b_seg.chars().all(|c| c.is_ascii_digit()) {
                    b_seg.parse::<u64>().ok()
                } else {
                    None
                };
                let seg_ord = match (a_num, b_num) {
                    (Some(an), Some(bn)) => an.cmp(&bn),
                    (Some(_), None) => Ordering::Less,
                    (None, Some(_)) => Ordering::Greater,
                    (None, None) => a_seg.cmp(b_seg),
                };
                if seg_ord != Ordering::Equal {
                    return seg_ord;
                }
            }
            (None, None) => break,
        }
    }

    Ordering::Equal
}

pub fn classify_release_asset(name: &str) -> &'static str {
    let lower = name.to_ascii_lowercase();
    if lower.ends_with(".sha256") {
        "checksum"
    } else if lower.contains("portable") && (lower.ends_with(".exe") || lower.ends_with(".zip")) {
        "portable"
    } else if lower.ends_with(".exe") {
        "installer"
    } else {
        "other"
    }
}

pub fn sanitize_release_notes_preview(body: Option<&str>) -> Option<String> {
    let raw = body?;
    let normalized = raw.replace("\r\n", "\n");
    let stripped: String = normalized
        .chars()
        .filter(|c| !matches!(c, '#' | '*' | '_' | '`' | '>'))
        .collect();

    let mut collapsed = String::with_capacity(stripped.len());
    let mut newline_run = 0u32;
    for ch in stripped.chars() {
        if ch == '\n' {
            newline_run += 1;
            if newline_run <= 2 {
                collapsed.push('\n');
            }
        } else {
            newline_run = 0;
            collapsed.push(ch);
        }
    }

    let trimmed = collapsed.trim();
    if trimmed.is_empty() {
        return None;
    }
    if trimmed.chars().count() > 480 {
        let prefix: String = trimmed.chars().take(477).collect();
        Some(format!("{prefix}..."))
    } else {
        Some(trimmed.to_string())
    }
}

pub fn format_utc_iso8601(unix_secs: u64) -> String {
    let days = (unix_secs / 86_400) as i64;
    let rem = unix_secs % 86_400;
    let hour = rem / 3_600;
    let minute = (rem % 3_600) / 60;
    let second = rem % 60;

    // Howard Hinnant's civil-from-days algorithm
    let z = days + 719_468;
    let era = if z >= 0 { z } else { z - 146_096 } / 146_097;
    let doe = (z - era * 146_097) as u64;
    let yoe = (doe - doe / 1_460 + doe / 36_524 - doe / 146_096) / 365;
    let y = (yoe as i64) + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let day = doy - (153 * mp + 2) / 5 + 1;
    let month = if mp < 10 { mp + 3 } else { mp - 9 };
    let year = if month <= 2 { y + 1 } else { y };

    format!("{year:04}-{month:02}-{day:02}T{hour:02}:{minute:02}:{second:02}Z")
}

fn build_http_client(current_version: &str) -> Result<reqwest::Client, String> {
    reqwest::Client::builder()
        .timeout(Duration::from_secs(REQUEST_TIMEOUT_SECS))
        .user_agent(format!("ScoreBridge-OMR/{current_version}"))
        .build()
        .map_err(|e| format!("Failed to initialize HTTPS update client: {e}"))
}

async fn read_bounded_github_json<T: serde::de::DeserializeOwned>(
    res: reqwest::Response,
    label: &str,
) -> Result<T, String> {
    if let Some(len) = res.content_length() {
        if len > MAX_GITHUB_API_BODY_BYTES as u64 {
            return Err(format!("GitHub {label} response exceeded maximum allowed size."));
        }
    }
    let bytes = res
        .bytes()
        .await
        .map_err(|e| format!("Failed to read GitHub {label} response: {e}"))?;
    if bytes.len() > MAX_GITHUB_API_BODY_BYTES {
        return Err(format!("GitHub {label} response exceeded maximum allowed size."));
    }
    serde_json::from_slice(&bytes)
        .map_err(|e| format!("Failed to parse GitHub {label} response: {e}"))
}

pub async fn check_github_updates(current_version_raw: &str) -> Result<GitHubUpdateCheckResult, String> {
    let trimmed = current_version_raw.trim();
    let current_version = trimmed
        .strip_prefix('v')
        .or_else(|| trimmed.strip_prefix('V'))
        .unwrap_or(trimmed);
    let current_version = if current_version.is_empty() {
        "3.0.0"
    } else {
        current_version
    };

    let checked_at = format_utc_iso8601(
        SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_secs())
            .unwrap_or(0),
    );
    let client = build_http_client(current_version)?;

    let latest_url = format!("https://api.github.com/repos/{FIXED_GITHUB_REPO}/releases/latest");
    let release_res = client
        .get(&latest_url)
        .header("Accept", "application/vnd.github+json")
        .header("X-GitHub-Api-Version", "2022-11-28")
        .send()
        .await
        .map_err(|err| {
            if err.is_timeout() {
                "GitHub update check timed out after 8 seconds.".to_string()
            } else {
                "Could not reach GitHub. Please check your internet connection.".to_string()
            }
        })?;

    let status = release_res.status().as_u16();
    if status == 403 || status == 429 {
        return Err("GitHub API rate limit reached. Please try again in a few minutes.".to_string());
    }

    if release_res.status().is_success() {
        let data: GitHubReleaseApiResponse =
            read_bounded_github_json(release_res, "release").await?;

        let tag_raw = data.tag_name.unwrap_or_default().trim().to_string();
        let latest_version = {
            let v = tag_raw
                .strip_prefix('v')
                .or_else(|| tag_raw.strip_prefix('V'))
                .unwrap_or(&tag_raw);
            if v.is_empty() {
                None
            } else {
                Some(v.to_string())
            }
        };

        let update_available = latest_version
            .as_deref()
            .map(|latest| {
                parse_semver(latest).is_some()
                    && compare_semver(latest, current_version) == Ordering::Greater
            })
            .unwrap_or(false);

        let fallback_url = format!("https://github.com/{FIXED_GITHUB_REPO}/releases");
        let release_url = data
            .html_url
            .as_deref()
            .and_then(sanitize_allowed_github_url)
            .unwrap_or(fallback_url);

        let assets: Vec<GitHubUpdateAsset> = data
            .assets
            .unwrap_or_default()
            .into_iter()
            .take(16)
            .filter_map(|asset| {
                let name: String = asset.name?.trim().chars().take(140).collect();
                let download_url = sanitize_allowed_github_url(asset.browser_download_url.as_deref()?)?;
                if name.is_empty() {
                    return None;
                }
                let kind = classify_release_asset(&name).to_string();
                Some(GitHubUpdateAsset {
                    name,
                    download_url,
                    size_bytes: asset.size.unwrap_or(0),
                    kind,
                })
            })
            .collect();

        let release_name = data
            .name
            .map(|n| n.trim().chars().take(120).collect::<String>())
            .filter(|n| !n.is_empty())
            .or_else(|| if tag_raw.is_empty() { None } else { Some(tag_raw) });

        return Ok(GitHubUpdateCheckResult {
            ok: true,
            repo: FIXED_GITHUB_REPO.to_string(),
            current_version: current_version.to_string(),
            latest_version,
            update_available,
            source: "release".to_string(),
            release_name,
            published_at: data.published_at,
            release_url,
            notes_preview: sanitize_release_notes_preview(data.body.as_deref()),
            assets,
            checked_at,
        });
    }

    if status != 404 {
        return Err(format!("GitHub API responded with status {status}."));
    }

    // Fallback: inspect repository SemVer tags when no published GitHub Release exists yet.
    let tags_url = format!("https://api.github.com/repos/{FIXED_GITHUB_REPO}/tags?per_page=15");
    let tags_res = client
        .get(&tags_url)
        .header("Accept", "application/vnd.github+json")
        .header("X-GitHub-Api-Version", "2022-11-28")
        .send()
        .await
        .map_err(|_| "Could not reach GitHub while checking repository tags.".to_string())?;

    let tags_status = tags_res.status().as_u16();
    if tags_status == 404 {
        return Err(format!(
            "GitHub repository \"{FIXED_GITHUB_REPO}\" was not found or is private."
        ));
    }
    if tags_status == 403 || tags_status == 429 {
        return Err("GitHub API rate limit reached. Please try again in a few minutes.".to_string());
    }
    if !tags_res.status().is_success() {
        return Err(format!("GitHub API responded with status {tags_status}."));
    }

    let tags: Vec<GitHubTagApiItem> = read_bounded_github_json(tags_res, "tags").await?;

    let mut valid_tags: Vec<String> = tags
        .into_iter()
        .filter_map(|t| t.name.map(|s| s.trim().to_string()))
        .filter(|tag| parse_semver(tag).is_some())
        .collect();
    valid_tags.sort_by(|a, b| compare_semver(b, a));

    let top_tag = valid_tags.into_iter().next();
    let latest_version = top_tag.as_deref().map(|tag| {
        tag.strip_prefix('v')
            .or_else(|| tag.strip_prefix('V'))
            .unwrap_or(tag)
            .to_string()
    });
    let update_available = latest_version
        .as_deref()
        .map(|latest| compare_semver(latest, current_version) == Ordering::Greater)
        .unwrap_or(false);

    let release_url = match &top_tag {
        Some(tag) => format!("https://github.com/{FIXED_GITHUB_REPO}/releases/tag/{tag}"),
        None => format!("https://github.com/{FIXED_GITHUB_REPO}/releases"),
    };

    Ok(GitHubUpdateCheckResult {
        ok: true,
        repo: FIXED_GITHUB_REPO.to_string(),
        current_version: current_version.to_string(),
        latest_version,
        update_available,
        source: if top_tag.is_some() { "tag" } else { "none" }.to_string(),
        release_name: top_tag,
        published_at: None,
        release_url,
        notes_preview: None,
        assets: Vec::new(),
        checked_at,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_and_compares_semver() {
        assert_eq!(compare_semver("2.5.2", "2.5.1"), Ordering::Greater);
        assert_eq!(compare_semver("v2.5.1", "2.5.1"), Ordering::Equal);
        assert_eq!(compare_semver("2.5.1-beta.1", "2.5.1"), Ordering::Less);
        assert_eq!(compare_semver("2.5.1-beta.2", "2.5.1-beta.1"), Ordering::Greater);
        assert!(parse_semver("not-a-version").is_none());
    }

    #[test]
    fn classifies_release_assets() {
        assert_eq!(
            classify_release_asset("ScoreBridgeOMR-Portable-v3.0.0-x64.zip"),
            "portable"
        );
        assert_eq!(
            classify_release_asset("ScoreBridgeOMR-Setup-v3.0.0-x64.exe"),
            "installer"
        );
        assert_eq!(
            classify_release_asset("ScoreBridgeOMR-Setup-v3.0.0-x64.exe.sha256"),
            "checksum"
        );
    }

    #[test]
    fn formats_utc_epoch_and_sanitizes_notes() {
        assert_eq!(format_utc_iso8601(0), "1970-01-01T00:00:00Z");
        assert_eq!(format_utc_iso8601(1_704_067_200), "2024-01-01T00:00:00Z");
        assert_eq!(
            sanitize_release_notes_preview(Some("## Hello\r\n\r\n\r\n*world*")),
            Some("Hello\n\nworld".to_string())
        );
    }
}

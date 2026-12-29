use url::Url;

const ALLOWED_GITHUB_HOSTS: &[&str] = &[
    "github.com",
    "objects.githubusercontent.com",
    "release-assets.githubusercontent.com",
    "github-releases.githubusercontent.com",
];

pub fn sanitize_allowed_github_url(raw: &str) -> Option<String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() || trimmed.len() > 2048 {
        return None;
    }
    let parsed = Url::parse(trimmed).ok()?;
    if parsed.scheme() != "https" {
        return None;
    }
    if !parsed.username().is_empty() || parsed.password().is_some() {
        return None;
    }
    let host = parsed.host_str()?.to_ascii_lowercase();
    if !ALLOWED_GITHUB_HOSTS.iter().any(|allowed| *allowed == host) {
        return None;
    }
    Some(parsed.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn accepts_allowed_github_https_urls() {
        assert!(sanitize_allowed_github_url(
            "https://github.com/mic-ra/ScoreBridge-OMR/releases/latest"
        )
        .is_some());
        assert!(sanitize_allowed_github_url(
            "https://objects.githubusercontent.com/github-production-release-asset/test.exe"
        )
        .is_some());
    }

    #[test]
    fn rejects_non_https_and_untrusted_hosts() {
        assert!(sanitize_allowed_github_url("http://github.com/mic-ra/ScoreBridge-OMR").is_none());
        assert!(sanitize_allowed_github_url("javascript:alert(1)").is_none());
        assert!(sanitize_allowed_github_url("file:///etc/passwd").is_none());
        assert!(sanitize_allowed_github_url("https://evil-github.com/release").is_none());
        assert!(sanitize_allowed_github_url("https://user:pass@github.com/repo").is_none());
    }
}

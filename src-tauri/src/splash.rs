pub const SCOREBRIDGE_BRAND_NAME: &str = "ScoreBridge OMR";

pub const SPLASH_STAGES: &[(u8, &str)] = &[
    (18, "Initializing local workspace & profile\u{2026}"),
    (48, "Starting offline OMR engine\u{2026}"),
    (78, "Loading workbench & score canvas\u{2026}"),
    (100, "Ready for your sheet music"),
];

pub const SPLASH_HUMOR_MESSAGES: &[&str] = &[
    "Ironing out creases and tuning the five staff lines\u{2026}",
    "Waking up the local OMR engine (it prefers espresso)\u{2026}",
    "Teaching the algorithm to tell staccato dots from stray dust\u{2026}",
    "Counting barlines \u{2014} one, two, three, hopefully four\u{2026}",
    "Sorting ledger lines and beams by musical altitude\u{2026}",
    "Polishing the treble clef until MusicXML shines\u{2026}",
];

const SCOREBRIDGE_SPLASH_LOGO_SVG: &str = r#"<svg viewBox="0 0 725 725" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
  <path style="color:#000000;fill:#ffff00;stroke-linecap:square" d="M 130,0 C 58.498993,0 0,58.498993 0,130 v 31.1875 H 60.000003 V 130 c 0,-39.298877 30.70112,-69.999997 69.999997,-69.999997 h 31.1875 V 0 Z M 563.8125,0 V 60.000003 H 595 c 39.29888,0 70,30.70112 70,69.999997 v 31.1875 h 60 V 130 C 725,58.498993 666.50101,0 595,0 Z M 0,563.8125 V 595 c 0,71.50101 58.498993,130 130,130 h 31.1875 V 665 H 130 C 90.701123,665 60.000003,634.29888 60.000003,595 v -31.1875 z m 665,0 V 595 c 0,39.29888 -30.70112,70 -70,70 h -31.1875 v 60 H 595 c 71.50101,0 130,-58.49899 130,-130 v -31.1875 z" />
  <g transform="translate(-76.153687,-76.153687)">
    <path style="fill:#0ceefe;stroke:none;stroke-width:0.606031;stroke-linecap:square" d="m 477.72986,465.93689 -82.07226,77.99024 c -0.002,0.002 -0.004,0.0137 -0.004,0.0137 v 28.05991 a 8.2154514,8.2154514 112.5 0 1 -2.40625,5.8092 l -0.19178,0.19178 c -11.9354,11.9354 -15.25612,8.79378 -14.69999,-7.97876 0.29039,-8.75823 -1.07185,-17.29877 -4.26253,-25.21497 -14.5669,-36.14104 -61.79551,-46.49121 -105.48437,-23.11914 -43.68853,23.3719 -69.87067,72.76402 -52.72656,107.75586 10.75605,21.9535 29.13733,40.0747 49.06836,48.83789 41.52687,18.06343 90.3876,8.72027 128.15039,-13.9961 73.55206,-53.86138 84.80731,-120.99934 84.63281,-198.34375 -4e-5,-0.01 -9.1e-4,-0.009 -0.004,-0.006 z" />
    <rect style="fill:#0ceefe;fill-opacity:1;stroke:#ff0000;stroke-width:0.711795;stroke-linecap:butt;stroke-opacity:1;paint-order:fill markers stroke" width="113.23007" height="105.94585" x="545.80267" y="779.25739" rx="0.0063759699" transform="matrix(0.72490238,-0.68885161,0,1,0,0)" />
    <path style="fill:#0ceefe;fill-opacity:1;stroke:none;stroke-width:0.606031;stroke-linecap:butt;stroke-linejoin:round;paint-order:fill markers stroke" d="m 395.65564,216.10291 v 152.63281 l 82.07422,-77.99023 c 57.22995,-54.84807 98.44339,-48.34874 130.8919,-21.74476 30.10356,24.68139 28.62056,36.10281 3.25849,36.10218 -33.13708,0 -60,26.86292 -60,60 0,33.13708 26.86292,60 60,60 33.13708,0 60,-26.86292 60,-60 -0.003,-1.11661 -0.0366,-2.23294 -0.10156,-3.34766 0,-76.48877 -131.568,-290.207393 -276.12305,-145.65234 z" />
  </g>
</svg>"#;

pub fn format_splash_version_label(version: &str, is_portable: bool) -> String {
    let trimmed = version.trim();
    let stripped = trimmed
        .strip_prefix('v')
        .or_else(|| trimmed.strip_prefix('V'))
        .unwrap_or(trimmed);
    let clean = if stripped.is_empty() { "3.2.2" } else { stripped };
    if is_portable {
        format!("v{clean} (portable)")
    } else {
        format!("v{clean}")
    }
}

fn escape_html(raw: &str) -> String {
    raw.replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
        .replace('\'', "&#39;")
}

pub fn build_splash_html(version: &str, is_portable: bool, hold_preview: bool) -> String {
    let version_label = format_splash_version_label(version, is_portable);
    let (initial_pct, initial_stage) = SPLASH_STAGES[0];
    let initial_humor = SPLASH_HUMOR_MESSAGES[0];
    let humor_json =
        serde_json::to_string(SPLASH_HUMOR_MESSAGES).unwrap_or_else(|_| "[]".to_string());
    let preview_hint = if hold_preview {
        r#"<span class="preview-hint">Preview hold · Esc to close</span>"#
    } else {
        ""
    };
    let esc_script = if hold_preview {
        r#"window.addEventListener('keydown', function (e) { if (e.key === 'Escape') window.close(); });"#
    } else {
        ""
    };

    format!(
        r#"<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data:;" />
<title>{brand} — {ver}</title>
<style>
  *, *::before, *::after {{ box-sizing: border-box; }}
  html, body {{
    margin: 0; padding: 0; width: 100%; height: 100%; overflow: hidden;
    background: #060a1f; color: #f8fafc;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif;
    user-select: none; -webkit-font-smoothing: antialiased;
  }}
  .splash-shell {{
    position: relative; width: 100%; height: 100%; padding: 28px 30px 24px;
    display: flex; flex-direction: column; justify-content: space-between;
    background:
      radial-gradient(circle at 88% 12%, rgba(12, 238, 254, 0.14), transparent 44%),
      radial-gradient(circle at 10% 90%, rgba(4, 5, 98, 0.65), transparent 55%),
      linear-gradient(145deg, #050824 0%, #091130 58%, #070d23 100%);
    border: 1px solid rgba(148, 163, 184, 0.2);
  }}
  .splash-header {{ display: flex; align-items: center; gap: 18px; }}
  .logo-wrap {{ width: 64px; height: 64px; flex-shrink: 0; }}
  .logo-wrap svg {{ width: 100%; height: 100%; display: block; }}
  .brand-meta {{ min-width: 0; flex: 1; }}
  .brand-title {{ margin: 0; font-size: 24px; font-weight: 700; letter-spacing: -0.02em; line-height: 1.15; color: #0ceefeff; }}
  .version-line {{ margin-top: 5px; font-size: 13px; font-weight: 500; font-variant-numeric: tabular-nums; color: #94a3b8; letter-spacing: 0.01em; }}
  .progress-section {{ display: flex; flex-direction: column; gap: 10px; }}
  .humor-line {{ margin: 0; min-height: 20px; font-size: 13px; line-height: 1.4; color: #e2e8f0; transition: opacity 180ms ease; }}
  .bar-track {{ position: relative; width: 100%; height: 6px; border-radius: 999px; background: rgba(148, 163, 184, 0.18); overflow: hidden; }}
  .bar-fill {{
    position: relative; height: 100%; width: {pct}%; border-radius: 999px;
    background: linear-gradient(90deg, #0ceefe 0%, #38bdf8 70%, #ffff00 100%);
    transition: width 260ms cubic-bezier(0.16, 1, 0.3, 1);
  }}
  .bar-fill::after {{
    content: ""; position: absolute; inset: 0;
    background: linear-gradient(90deg, transparent 0%, rgba(255,255,255,0.45) 50%, transparent 100%);
    animation: barShimmer 1.35s linear infinite;
  }}
  .status-footer {{ display: flex; align-items: center; justify-content: space-between; gap: 12px; font-size: 11.5px; color: #94a3b8; }}
  .stage-label {{ overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }}
  .percent-value {{ font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-variant-numeric: tabular-nums; color: #cbd5e1; flex-shrink: 0; }}
  .preview-hint {{ position: absolute; top: 10px; right: 14px; font-size: 10.5px; color: #94a3b8; }}
  @keyframes barShimmer {{ 0% {{ transform: translateX(-100%); }} 100% {{ transform: translateX(200%); }} }}
  @media (prefers-reduced-motion: reduce) {{ .bar-fill::after {{ animation: none; }} }}
</style>
</head>
<body>
  <div class="splash-shell" role="status" aria-live="polite">
    {preview_hint}
    <div class="splash-header">
      <div class="logo-wrap">{logo}</div>
      <div class="brand-meta">
        <h1 class="brand-title">{brand}</h1>
        <div class="version-line">{ver}</div>
      </div>
    </div>
    <div class="progress-section">
      <p id="humor-text" class="humor-line">{humor}</p>
      <div class="bar-track" aria-hidden="true"><div id="bar-fill" class="bar-fill"></div></div>
      <div class="status-footer">
        <span id="stage-label" class="stage-label">{stage}</span>
        <span id="percent-value" class="percent-value">{pct}%</span>
      </div>
    </div>
  </div>
  <script>
    (function () {{
      var messages = {humor_json};
      var idx = 0;
      var humorEl = document.getElementById('humor-text');
      var fillEl = document.getElementById('bar-fill');
      var stageEl = document.getElementById('stage-label');
      var pctEl = document.getElementById('percent-value');
      window.__updateSplash = function (percent, stageLabel) {{
        var clamped = Math.max(0, Math.min(100, Math.round(Number(percent) || 0)));
        if (fillEl) fillEl.style.width = clamped + '%';
        if (pctEl) pctEl.textContent = clamped + '%';
        if (stageEl && typeof stageLabel === 'string' && stageLabel.trim()) stageEl.textContent = stageLabel;
      }};
      setInterval(function () {{
        if (!humorEl || !messages.length) return;
        idx = (idx + 1) % messages.length;
        humorEl.style.opacity = '0';
        setTimeout(function () {{
          humorEl.textContent = messages[idx];
          humorEl.style.opacity = '1';
        }}, 180);
      }}, 2500);
      {esc_script}
    }})();
  </script>
</body>
</html>"#,
        brand = escape_html(SCOREBRIDGE_BRAND_NAME),
        ver = escape_html(&version_label),
        logo = SCOREBRIDGE_SPLASH_LOGO_SVG,
        humor = escape_html(initial_humor),
        stage = escape_html(initial_stage),
        pct = initial_pct,
        humor_json = humor_json,
        preview_hint = preview_hint,
        esc_script = esc_script,
    )
}

pub fn percent_encode_data_url(input: &str) -> String {
    let mut out = String::with_capacity(input.len() + input.len() / 2);
    for byte in input.bytes() {
        let keep = byte.is_ascii_alphanumeric() || matches!(byte, b'-' | b'_' | b'.' | b'~');
        if keep {
            out.push(byte as char);
        } else {
            out.push('%');
            const HEX: &[u8; 16] = b"0123456789ABCDEF";
            out.push(HEX[(byte >> 4) as usize] as char);
            out.push(HEX[(byte & 0x0F) as usize] as char);
        }
    }
    format!("data:text/html;charset=utf-8,{out}")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn formats_version_label_for_installed_and_portable() {
        assert_eq!(format_splash_version_label("3.2.2", false), "v3.2.2");
        assert_eq!(
            format_splash_version_label("v3.2.2", true),
            "v3.2.2 (portable)"
        );
        assert_eq!(format_splash_version_label("", false), "v3.2.2");
    }

    #[test]
    fn splash_html_includes_brand_version_and_hold_escape() {
        let normal = build_splash_html("3.2.2", false, false);
        assert!(normal.contains("ScoreBridge OMR"));
        assert!(normal.contains("#0ceefeff"));
        assert!(normal.contains("v3.2.2"));
        assert!(!normal.contains("Preview hold"));

        let held = build_splash_html("3.2.2", true, true);
        assert!(held.contains("v3.2.2 (portable)"));
        assert!(held.contains("Preview hold"));
        assert!(held.contains("Escape"));
    }

    #[test]
    fn encodes_html_as_valid_data_url() {
        let url_str = percent_encode_data_url("<html>hi</html>");
        assert!(url_str.starts_with("data:text/html;charset=utf-8,"));
        assert!(url::Url::parse(&url_str).is_ok());
    }
}

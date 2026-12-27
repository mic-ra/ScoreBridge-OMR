export interface SplashStage {
  percent: number;
  label: string;
}

export const SCOREBRIDGE_BRAND_NAME = 'ScoreBridge OMR';

export const SPLASH_STAGES: readonly SplashStage[] = [
  { percent: 18, label: 'Initializing local workspace & profile…' },
  { percent: 48, label: 'Starting offline OMR engine…' },
  { percent: 78, label: 'Loading workbench & score canvas…' },
  { percent: 100, label: 'Ready for your sheet music' },
] as const;

export const SPLASH_HUMOR_MESSAGES: readonly string[] = [
  'Ironing out creases and tuning the five staff lines…',
  'Waking up the local OMR engine (it prefers espresso)…',
  'Teaching the algorithm to tell staccato dots from stray dust…',
  'Counting barlines — one, two, three, hopefully four…',
  'Sorting ledger lines and beams by musical altitude…',
  'Polishing the treble clef until MusicXML shines…',
] as const;

export function formatSplashVersionLabel(version: string, isPortable: boolean): string {
  const clean = version.trim().replace(/^v/i, '') || '2.5.0';
  return isPortable ? `v${clean} (portable)` : `v${clean}`;
}

export const SCOREBRIDGE_SPLASH_LOGO_SVG = `<svg viewBox="0 0 725 725" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
  <path
     style="color:#000000;fill:#ffff00;stroke-linecap:square"
     d="M 130,0 C 58.498993,0 0,58.498993 0,130 v 31.1875 H 60.000003 V 130 c 0,-39.298877 30.70112,-69.999997 69.999997,-69.999997 h 31.1875 V 0 Z M 563.8125,0 V 60.000003 H 595 c 39.29888,0 70,30.70112 70,69.999997 v 31.1875 h 60 V 130 C 725,58.498993 666.50101,0 595,0 Z M 0,563.8125 V 595 c 0,71.50101 58.498993,130 130,130 h 31.1875 V 665 H 130 C 90.701123,665 60.000003,634.29888 60.000003,595 v -31.1875 z m 665,0 V 595 c 0,39.29888 -30.70112,70 -70,70 h -31.1875 v 60 H 595 c 71.50101,0 130,-58.49899 130,-130 v -31.1875 z" />
  <g transform="translate(-76.153687,-76.153687)">
    <path
       style="fill:#0ceefe;stroke:none;stroke-width:0.606031;stroke-linecap:square"
       d="m 477.72986,465.93689 -82.07226,77.99024 c -0.002,0.002 -0.004,0.0137 -0.004,0.0137 v 28.05991 a 8.2154514,8.2154514 112.5 0 1 -2.40625,5.8092 l -0.19178,0.19178 c -11.9354,11.9354 -15.25612,8.79378 -14.69999,-7.97876 0.29039,-8.75823 -1.07185,-17.29877 -4.26253,-25.21497 -14.5669,-36.14104 -61.79551,-46.49121 -105.48437,-23.11914 -43.68853,23.3719 -69.87067,72.76402 -52.72656,107.75586 10.75605,21.9535 29.13733,40.0747 49.06836,48.83789 41.52687,18.06343 90.3876,8.72027 128.15039,-13.9961 73.55206,-53.86138 84.80731,-120.99934 84.63281,-198.34375 -4e-5,-0.01 -9.1e-4,-0.009 -0.004,-0.006 z" />
    <rect
       style="fill:#0ceefe;fill-opacity:1;stroke:#ff0000;stroke-width:0.711795;stroke-linecap:butt;stroke-opacity:1;paint-order:fill markers stroke"
       width="113.23007"
       height="105.94585"
       x="545.80267"
       y="779.25739"
       rx="0.0063759699"
       transform="matrix(0.72490238,-0.68885161,0,1,0,0)" />
    <path
       style="fill:#0ceefe;fill-opacity:1;stroke:none;stroke-width:0.606031;stroke-linecap:butt;stroke-linejoin:round;paint-order:fill markers stroke"
       d="m 395.65564,216.10291 v 152.63281 l 82.07422,-77.99023 c 57.22995,-54.84807 98.44339,-48.34874 130.8919,-21.74476 30.10356,24.68139 28.62056,36.10281 3.25849,36.10218 -33.13708,0 -60,26.86292 -60,60 0,33.13708 26.86292,60 60,60 33.13708,0 60,-26.86292 60,-60 -0.003,-1.11661 -0.0366,-2.23294 -0.10156,-3.34766 0,-76.48877 -131.568,-290.207393 -276.12305,-145.65234 z" />
  </g>
</svg>`;

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export interface ElectronSplashOptions {
  version: string;
  isPortable: boolean;
  holdPreview?: boolean;
}

export function buildElectronSplashHtml({
  version,
  isPortable,
  holdPreview = false,
}: ElectronSplashOptions): string {
  const versionLabel = formatSplashVersionLabel(version, isPortable);
  const initialStage = SPLASH_STAGES[0];
  const initialHumor = SPLASH_HUMOR_MESSAGES[0];
  const humorListJson = JSON.stringify(SPLASH_HUMOR_MESSAGES);

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data:;" />
<title>${escapeHtml(SCOREBRIDGE_BRAND_NAME)} — ${escapeHtml(versionLabel)}</title>
<style>
  *, *::before, *::after { box-sizing: border-box; }
  html, body {
    margin: 0;
    padding: 0;
    width: 100%;
    height: 100%;
    overflow: hidden;
    background: #060a1f;
    color: #f8fafc;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif;
    user-select: none;
    -webkit-font-smoothing: antialiased;
  }
  .splash-shell {
    position: relative;
    width: 100%;
    height: 100%;
    padding: 28px 30px 24px;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    background:
      radial-gradient(circle at 88% 12%, rgba(12, 238, 254, 0.14), transparent 44%),
      radial-gradient(circle at 10% 90%, rgba(4, 5, 98, 0.65), transparent 55%),
      linear-gradient(145deg, #050824 0%, #091130 58%, #070d23 100%);
    border: 1px solid rgba(148, 163, 184, 0.2);
  }
  .splash-header {
    display: flex;
    align-items: center;
    gap: 18px;
  }
  .logo-wrap {
    width: 64px;
    height: 64px;
    flex-shrink: 0;
  }
  .logo-wrap svg {
    width: 100%;
    height: 100%;
    display: block;
  }
  .brand-meta {
    min-width: 0;
    flex: 1;
  }
  .brand-title {
    margin: 0;
    font-size: 24px;
    font-weight: 700;
    letter-spacing: -0.02em;
    line-height: 1.15;
    color: #0ceefeff;
  }
  .version-line {
    margin-top: 5px;
    font-size: 13px;
    font-weight: 500;
    font-variant-numeric: tabular-nums;
    color: #94a3b8;
    letter-spacing: 0.01em;
  }
  .progress-section {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  .humor-line {
    margin: 0;
    min-height: 20px;
    font-size: 13px;
    line-height: 1.4;
    color: #e2e8f0;
    transition: opacity 180ms ease;
  }
  .bar-track {
    position: relative;
    width: 100%;
    height: 6px;
    border-radius: 999px;
    background: rgba(148, 163, 184, 0.18);
    overflow: hidden;
  }
  .bar-fill {
    position: relative;
    height: 100%;
    width: ${initialStage.percent}%;
    border-radius: 999px;
    background: linear-gradient(90deg, #0ceefe 0%, #38bdf8 70%, #ffff00 100%);
    transition: width 260ms cubic-bezier(0.16, 1, 0.3, 1);
  }
  .bar-fill::after {
    content: "";
    position: absolute;
    inset: 0;
    background: linear-gradient(90deg, transparent 0%, rgba(255,255,255,0.45) 50%, transparent 100%);
    animation: barShimmer 1.35s linear infinite;
  }
  .status-footer {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    font-size: 11.5px;
    color: #94a3b8;
  }
  .stage-label {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .percent-value {
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-variant-numeric: tabular-nums;
    color: #cbd5e1;
    flex-shrink: 0;
  }
  .preview-hint {
    position: absolute;
    top: 10px;
    right: 14px;
    font-size: 10.5px;
    color: #94a3b8;
  }
  @keyframes barShimmer {
    0% { transform: translateX(-100%); }
    100% { transform: translateX(200%); }
  }
  @media (prefers-reduced-motion: reduce) {
    .bar-fill::after {
      animation: none;
    }
  }
</style>
</head>
<body>
  <div class="splash-shell" role="status" aria-live="polite">
    ${holdPreview ? '<span class="preview-hint">Preview hold · Esc to close</span>' : ''}
    <div class="splash-header">
      <div class="logo-wrap">${SCOREBRIDGE_SPLASH_LOGO_SVG}</div>
      <div class="brand-meta">
        <h1 class="brand-title">${escapeHtml(SCOREBRIDGE_BRAND_NAME)}</h1>
        <div class="version-line">${escapeHtml(versionLabel)}</div>
      </div>
    </div>

    <div class="progress-section">
      <p id="humor-text" class="humor-line">${escapeHtml(initialHumor)}</p>
      <div class="bar-track" aria-hidden="true">
        <div id="bar-fill" class="bar-fill"></div>
      </div>
      <div class="status-footer">
        <span id="stage-label" class="stage-label">${escapeHtml(initialStage.label)}</span>
        <span id="percent-value" class="percent-value">${initialStage.percent}%</span>
      </div>
    </div>
  </div>
  <script>
    (function () {
      var messages = ${humorListJson};
      var idx = 0;
      var humorEl = document.getElementById('humor-text');
      var fillEl = document.getElementById('bar-fill');
      var stageEl = document.getElementById('stage-label');
      var pctEl = document.getElementById('percent-value');

      window.__updateSplash = function (percent, stageLabel) {
        var clamped = Math.max(0, Math.min(100, Math.round(Number(percent) || 0)));
        if (fillEl) fillEl.style.width = clamped + '%';
        if (pctEl) pctEl.textContent = clamped + '%';
        if (stageEl && typeof stageLabel === 'string' && stageLabel.trim()) {
          stageEl.textContent = stageLabel;
        }
      };

      window.addEventListener('message', function (event) {
        if (event && event.data && event.data.type === 'splash:update') {
          window.__updateSplash(event.data.percent, event.data.label);
        }
      });

      setInterval(function () {
        if (!humorEl || !messages.length) return;
        idx = (idx + 1) % messages.length;
        humorEl.style.opacity = '0';
        setTimeout(function () {
          humorEl.textContent = messages[idx];
          humorEl.style.opacity = '1';
        }, 180);
      }, 2500);

      ${
        holdPreview
          ? `window.addEventListener('keydown', function (e) {
              if (e.key === 'Escape') window.close();
            });`
          : ''
      }
    })();
  </script>
</body>
</html>`;
}

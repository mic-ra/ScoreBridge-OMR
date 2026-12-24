export const FIXED_GITHUB_REPO = 'mic-ra/ScoreBridge-OMR';
export const FIXED_GITHUB_REPO_URL = `https://github.com/${FIXED_GITHUB_REPO}`;

export interface GitHubUpdateAsset {
  name: string;
  downloadUrl: string;
  sizeBytes: number;
  kind: 'installer' | 'portable' | 'checksum' | 'other';
}

export interface GitHubUpdateCheckResult {
  ok: boolean;
  repo: string;
  currentVersion: string;
  latestVersion: string | null;
  updateAvailable: boolean;
  source: 'release' | 'tag' | 'none';
  releaseName: string | null;
  publishedAt: string | null;
  releaseUrl: string;
  notesPreview: string | null;
  assets: GitHubUpdateAsset[];
  checkedAt: string;
}

const GITHUB_REPO_SLUG_RE = /^[A-Za-z0-9_.-]{1,100}\/[A-Za-z0-9_.-]{1,100}$/;
const ALLOWED_GITHUB_DOWNLOAD_HOSTS = new Set([
  'github.com',
  'objects.githubusercontent.com',
  'release-assets.githubusercontent.com',
  'github-releases.githubusercontent.com',
]);

/**
 * Normalizes a GitHub repo slug (`owner/repo`) or full `https://github.com/owner/repo` URL.
 * Rejects localhost, IPs, query strings, path traversal, or non-GitHub hosts.
 */
export function normalizeGitHubRepoSlug(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  let value = raw.trim();
  if (!value || value.length > 240) return null;

  if (/^https?:\/\//i.test(value)) {
    try {
      const parsed = new URL(value);
      if (parsed.protocol !== 'https:') return null;
      if (parsed.hostname.toLowerCase() !== 'github.com') return null;
      if (parsed.username || parsed.password || parsed.search || parsed.hash) return null;
      const parts = parsed.pathname.replace(/^\/+|\/+$/g, '').split('/');
      if (parts.length < 2) return null;
      value = `${parts[0]}/${parts[1]}`;
    } catch {
      return null;
    }
  } else {
    value = value.replace(/^\/+|\/+$/g, '');
  }

  value = value.replace(/\.git$/i, '');
  if (!GITHUB_REPO_SLUG_RE.test(value)) return null;

  const [owner, repo] = value.split('/');
  if (!owner || !repo || owner === '.' || owner === '..' || repo === '.' || repo === '..') {
    return null;
  }
  return `${owner}/${repo}`;
}

export function sanitizeGitHubHttpsUrl(rawUrl: unknown): string | null {
  if (typeof rawUrl !== 'string') return null;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return null;
    if (!ALLOWED_GITHUB_DOWNLOAD_HOSTS.has(parsed.hostname.toLowerCase())) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

export interface ParsedSemver {
  major: number;
  minor: number;
  patch: number;
  prerelease: string;
}

export function parseSemver(raw: unknown): ParsedSemver | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim().replace(/^v/i, '');
  const m = trimmed.match(/^(\d{1,5})\.(\d{1,5})\.(\d{1,5})(?:-([0-9A-Za-z.-]{1,40}))?(?:\+[0-9A-Za-z.-]+)?$/);
  if (!m) return null;
  return {
    major: Number(m[1]),
    minor: Number(m[2]),
    patch: Number(m[3]),
    prerelease: m[4] ?? '',
  };
}

/**
 * Returns > 0 if `a > b`, < 0 if `a < b`, 0 if equal.
 * Follows SemVer precedence: release > pre-release for identical major.minor.patch.
 */
export function compareSemver(aRaw: string, bRaw: string): number {
  const a = parseSemver(aRaw);
  const b = parseSemver(bRaw);
  if (!a || !b) return 0;

  if (a.major !== b.major) return a.major - b.major;
  if (a.minor !== b.minor) return a.minor - b.minor;
  if (a.patch !== b.patch) return a.patch - b.patch;

  if (!a.prerelease && b.prerelease) return 1;
  if (a.prerelease && !b.prerelease) return -1;
  if (a.prerelease === b.prerelease) return 0;

  const aParts = a.prerelease.split('.');
  const bParts = b.prerelease.split('.');
  const maxLen = Math.max(aParts.length, bParts.length);
  for (let i = 0; i < maxLen; i++) {
    const ap = aParts[i];
    const bp = bParts[i];
    if (ap === undefined) return -1;
    if (bp === undefined) return 1;
    const aNum = /^\d+$/.test(ap) ? Number(ap) : null;
    const bNum = /^\d+$/.test(bp) ? Number(bp) : null;
    if (aNum !== null && bNum !== null) {
      if (aNum !== bNum) return aNum - bNum;
    } else if (aNum !== null) {
      return -1;
    } else if (bNum !== null) {
      return 1;
    } else if (ap !== bp) {
      return ap < bp ? -1 : 1;
    }
  }
  return 0;
}

function classifyReleaseAsset(name: string): GitHubUpdateAsset['kind'] {
  const lower = name.toLowerCase();
  if (lower.endsWith('.sha256')) return 'checksum';
  if (lower.includes('portable') && (lower.endsWith('.exe') || lower.endsWith('.zip'))) return 'portable';
  if (lower.endsWith('.exe')) return 'installer';
  return 'other';
}

function sanitizeReleaseNotesPreview(body: unknown): string | null {
  if (typeof body !== 'string') return null;
  const cleaned = body
    .replace(/\r\n/g, '\n')
    .replace(/[#*_`>]/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  if (!cleaned) return null;
  return cleaned.length > 480 ? `${cleaned.slice(0, 477)}...` : cleaned;
}

async function fetchGitHubJson(url: string, appVersion: string): Promise<Response> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  try {
    return await fetch(url, {
      method: 'GET',
      headers: {
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        'User-Agent': `ScoreBridge-OMR/${appVersion}`,
      },
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timeout);
  }
}

export class GitHubUpdateCheckError extends Error {
  statusCode: number;
  code: 'INVALID_REPO' | 'NOT_FOUND' | 'RATE_LIMITED' | 'NETWORK' | 'UPSTREAM';

  constructor(
    message: string,
    statusCode: number,
    code: GitHubUpdateCheckError['code']
  ) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
  }
}

export async function checkGitHubUpdates(options: {
  repoSlug: string;
  currentVersion: string;
}): Promise<GitHubUpdateCheckResult> {
  const repo = normalizeGitHubRepoSlug(options.repoSlug);
  if (!repo) {
    throw new GitHubUpdateCheckError(
      'Invalid GitHub repository format. Expected owner/repo (e.g. myuser/ScoreBridgeOMR).',
      400,
      'INVALID_REPO'
    );
  }

  const currentVersion = options.currentVersion.replace(/^v/i, '').trim() || '2.3.2';
  const [owner, repoName] = repo.split('/');
  const encodedOwner = encodeURIComponent(owner);
  const encodedRepo = encodeURIComponent(repoName);
  const checkedAt = new Date().toISOString();

  let releaseRes: Response;
  try {
    releaseRes = await fetchGitHubJson(
      `https://api.github.com/repos/${encodedOwner}/${encodedRepo}/releases/latest`,
      currentVersion
    );
  } catch (err) {
    const isAbort = err instanceof Error && err.name === 'AbortError';
    throw new GitHubUpdateCheckError(
      isAbort
        ? 'GitHub update check timed out after 8 seconds.'
        : 'Could not reach GitHub. Please check your internet connection.',
      503,
      'NETWORK'
    );
  }

  if (releaseRes.status === 403 || releaseRes.status === 429) {
    throw new GitHubUpdateCheckError(
      'GitHub API rate limit reached. Please try again in a few minutes.',
      429,
      'RATE_LIMITED'
    );
  }

  if (releaseRes.ok) {
    const data = (await releaseRes.json()) as {
      tag_name?: unknown;
      name?: unknown;
      published_at?: unknown;
      html_url?: unknown;
      body?: unknown;
      assets?: Array<{
        name?: unknown;
        browser_download_url?: unknown;
        size?: unknown;
      }>;
    };

    const tagRaw = typeof data.tag_name === 'string' ? data.tag_name.trim() : '';
    const latestVersion = tagRaw.replace(/^v/i, '') || null;
    const updateAvailable =
      latestVersion !== null &&
      parseSemver(latestVersion) !== null &&
      compareSemver(latestVersion, currentVersion) > 0;

    const fallbackReleaseUrl = `https://github.com/${encodedOwner}/${encodedRepo}/releases`;
    const releaseUrl = sanitizeGitHubHttpsUrl(data.html_url) ?? fallbackReleaseUrl;

    const assets: GitHubUpdateAsset[] = Array.isArray(data.assets)
      ? data.assets
          .slice(0, 16)
          .map((asset): GitHubUpdateAsset | null => {
            const name = typeof asset.name === 'string' ? asset.name.trim().slice(0, 140) : '';
            const downloadUrl = sanitizeGitHubHttpsUrl(asset.browser_download_url);
            if (!name || !downloadUrl) return null;
            return {
              name,
              downloadUrl,
              sizeBytes: typeof asset.size === 'number' && asset.size >= 0 ? asset.size : 0,
              kind: classifyReleaseAsset(name),
            };
          })
          .filter((item): item is GitHubUpdateAsset => item !== null)
      : [];

    return {
      ok: true,
      repo,
      currentVersion,
      latestVersion,
      updateAvailable,
      source: 'release',
      releaseName:
        typeof data.name === 'string' && data.name.trim()
          ? data.name.trim().slice(0, 120)
          : tagRaw || null,
      publishedAt:
        typeof data.published_at === 'string' ? data.published_at : null,
      releaseUrl,
      notesPreview: sanitizeReleaseNotesPreview(data.body),
      assets,
      checkedAt,
    };
  }

  if (releaseRes.status !== 404) {
    throw new GitHubUpdateCheckError(
      `GitHub API responded with status ${releaseRes.status}.`,
      502,
      'UPSTREAM'
    );
  }

  // Fallback: no published GitHub Release yet — inspect repository tags (e.g. v2.0.0)
  let tagsRes: Response;
  try {
    tagsRes = await fetchGitHubJson(
      `https://api.github.com/repos/${encodedOwner}/${encodedRepo}/tags?per_page=15`,
      currentVersion
    );
  } catch {
    throw new GitHubUpdateCheckError(
      'Could not reach GitHub while checking repository tags.',
      503,
      'NETWORK'
    );
  }

  if (tagsRes.status === 404) {
    throw new GitHubUpdateCheckError(
      `GitHub repository "${repo}" was not found or is private.`,
      404,
      'NOT_FOUND'
    );
  }
  if (tagsRes.status === 403 || tagsRes.status === 429) {
    throw new GitHubUpdateCheckError(
      'GitHub API rate limit reached. Please try again in a few minutes.',
      429,
      'RATE_LIMITED'
    );
  }
  if (!tagsRes.ok) {
    throw new GitHubUpdateCheckError(
      `GitHub API responded with status ${tagsRes.status}.`,
      502,
      'UPSTREAM'
    );
  }

  const tags = (await tagsRes.json()) as Array<{ name?: unknown }>;
  const validSemverTags = Array.isArray(tags)
    ? tags
        .map((t) => (typeof t?.name === 'string' ? t.name.trim() : ''))
        .filter((tag) => parseSemver(tag) !== null)
        .sort((a, b) => compareSemver(b, a))
    : [];

  const topTag = validSemverTags[0] ?? null;
  const latestVersion = topTag ? topTag.replace(/^v/i, '') : null;
  const updateAvailable =
    latestVersion !== null && compareSemver(latestVersion, currentVersion) > 0;

  return {
    ok: true,
    repo,
    currentVersion,
    latestVersion,
    updateAvailable,
    source: topTag ? 'tag' : 'none',
    releaseName: topTag,
    publishedAt: null,
    releaseUrl: topTag
      ? `https://github.com/${encodedOwner}/${encodedRepo}/releases/tag/${encodeURIComponent(topTag)}`
      : `https://github.com/${encodedOwner}/${encodedRepo}/releases`,
    notesPreview: null,
    assets: [],
    checkedAt,
  };
}

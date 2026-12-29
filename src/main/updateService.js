const { app, shell } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const https = require('node:https');

const DEFAULT_REPO = 'MrNoBody0402/StreamHub-App';
const CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000; // Check every 6 hours
const INITIAL_DELAY_MS = 2500;
const REQUEST_TIMEOUT_MS = 12000;
const MAX_REDIRECTS = 5;

const ALLOWED_DOWNLOAD_HOSTS = [
  'github.com',
  'objects.githubusercontent.com',
  'github-releases.githubusercontent.com',
  'release-assets.githubusercontent.com',
];

function normalizeVersion(raw) {
  return String(raw || '')
    .trim()
    .replace(/^v/i, '')
    .split('+')[0];
}

function parseSemver(raw) {
  const cleaned = normalizeVersion(raw);
  const [core, prerelease = ''] = cleaned.split('-', 2);
  const parts = core.split('.').map((n) => {
    const parsed = Number.parseInt(n, 10);
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
  });
  while (parts.length < 3) parts.push(0);
  return { major: parts[0], minor: parts[1], patch: parts[2], prerelease };
}

function compareVersions(a, b) {
  const va = parseSemver(a);
  const vb = parseSemver(b);
  if (va.major !== vb.major) return va.major > vb.major ? 1 : -1;
  if (va.minor !== vb.minor) return va.minor > vb.minor ? 1 : -1;
  if (va.patch !== vb.patch) return va.patch > vb.patch ? 1 : -1;

  // Release beats prerelease for same core version
  if (!va.prerelease && vb.prerelease) return 1;
  if (va.prerelease && !vb.prerelease) return -1;
  if (va.prerelease && vb.prerelease && va.prerelease !== vb.prerelease) {
    return va.prerelease.localeCompare(vb.prerelease, undefined, { numeric: true });
  }
  return 0;
}

function isAllowedDownloadUrl(rawUrl) {
  try {
    const u = new URL(rawUrl);
    if (u.protocol !== 'https:') return false;
    const host = u.hostname.toLowerCase();
    return ALLOWED_DOWNLOAD_HOSTS.some((d) => host === d || host.endsWith(`.${d}`));
  } catch {
    return false;
  }
}

function isAllowedReleaseUrl(rawUrl, repo) {
  try {
    const u = new URL(rawUrl);
    if (u.protocol !== 'https:') return false;
    const expectedPrefix = `/${repo.toLowerCase()}/`;
    return u.hostname.toLowerCase() === 'github.com' && u.pathname.toLowerCase().startsWith(expectedPrefix);
  } catch {
    return false;
  }
}

function selectPreferredAsset(assets, isPortable) {
  if (!Array.isArray(assets) || assets.length === 0) return null;
  const exeAssets = assets.filter(
    (a) =>
      a &&
      typeof a.name === 'string' &&
      a.name.toLowerCase().endsWith('.exe') &&
      typeof a.browser_download_url === 'string' &&
      isAllowedDownloadUrl(a.browser_download_url)
  );
  if (exeAssets.length === 0) return null;

  const portable = exeAssets.find((a) => a.name.toLowerCase().includes('portable'));
  const setup = exeAssets.find(
    (a) => a.name.toLowerCase().includes('setup') || a.name.toLowerCase().includes('installer')
  );

  if (isPortable) {
    return portable || setup || exeAssets[0];
  }
  return setup || portable || exeAssets[0];
}

function normalizeReleasePayload(raw, repo, isPortable) {
  if (!raw || typeof raw !== 'object') return null;
  const tag = String(raw.tag_name || raw.version || '').trim();
  const version = normalizeVersion(tag);
  if (!version) return null;

  const asset = selectPreferredAsset(raw.assets, isPortable);
  const directUrl =
    typeof raw.downloadUrl === 'string' && isAllowedDownloadUrl(raw.downloadUrl)
      ? raw.downloadUrl
      : null;

  const releaseUrl =
    typeof raw.html_url === 'string' && isAllowedReleaseUrl(raw.html_url, repo)
      ? raw.html_url
      : `https://github.com/${repo}/releases`;

  const rawNotes = typeof raw.body === 'string' ? raw.body : typeof raw.notes === 'string' ? raw.notes : '';

  return {
    version,
    tagName: tag || `v${version}`,
    title: String(raw.name || `StreamHUB v${version}`).trim(),
    notes: rawNotes.trim() || 'Bug fixes, performance improvements, and streaming reliability updates.',
    publishedAt: raw.published_at || raw.publishedAt || null,
    releaseUrl,
    downloadUrl: asset ? asset.browser_download_url : directUrl,
    assetName: asset ? asset.name : null,
    assetSize: asset && Number.isFinite(asset.size) ? asset.size : null,
    isPortable,
  };
}

class UpdateService {
  constructor({ repo = DEFAULT_REPO, getDismissedVersion, onStateChange, onUpdateAvailable }) {
    this.repo = repo;
    this.getDismissedVersion = getDismissedVersion || (() => '');
    this.onStateChange = onStateChange || (() => {});
    this.onUpdateAvailable = onUpdateAvailable || (() => {});
    this.currentVersion = normalizeVersion(app.getVersion() || '1.0.0');
    this.isPortable = Boolean(process.env.PORTABLE_EXECUTABLE_FILE);
    this.customFeedUrl = (process.env.STREAMHUB_UPDATE_URL || '').trim();
    this.timer = null;
    this.initialTimer = null;
    this.checkInFlight = null;
    this.downloadInFlight = null;

    this.state = {
      currentVersion: this.currentVersion,
      status: 'idle', // idle | checking | available | up-to-date | downloading | downloaded | error
      updateInfo: null,
      lastCheckedAt: null,
      error: null,
      downloadProgress: 0,
      bytesDownloaded: 0,
      totalBytes: 0,
      downloadedFilePath: null,
      isPortable: this.isPortable,
    };
  }

  getState() {
    return { ...this.state };
  }

  updateState(partial) {
    this.state = { ...this.state, ...partial };
    this.onStateChange(this.getState());
  }

  start() {
    this.stop();
    this.initialTimer = setTimeout(() => {
      this.checkForUpdates({ manual: false }).catch(() => {});
    }, INITIAL_DELAY_MS);
    this.timer = setInterval(() => {
      this.checkForUpdates({ manual: false }).catch(() => {});
    }, CHECK_INTERVAL_MS);
  }

  stop() {
    if (this.initialTimer) {
      clearTimeout(this.initialTimer);
      this.initialTimer = null;
    }
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  async fetchLatestRelease() {
    const url = this.customFeedUrl || `https://api.github.com/repos/${this.repo}/releases/latest`;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

    try {
      const res = await fetch(url, {
        headers: {
          Accept: 'application/vnd.github+json',
          'User-Agent': `StreamHUB-Desktop/${this.currentVersion}`,
        },
        signal: controller.signal,
      });

      if (res.status === 404) {
        return { noReleasesYet: true, release: null };
      }

      if (!res.ok) {
        throw new Error(`Update server responded with HTTP ${res.status}`);
      }

      const json = await res.json();
      if (json.draft || json.prerelease) {
        return { noReleasesYet: true, release: null };
      }

      return {
        noReleasesYet: false,
        release: normalizeReleasePayload(json, this.repo, this.isPortable),
      };
    } finally {
      clearTimeout(timeout);
    }
  }

  async checkForUpdates({ manual = false } = {}) {
    if (this.checkInFlight) return this.checkInFlight;

    this.checkInFlight = (async () => {
      if (manual) {
        this.updateState({ status: 'checking', error: null });
      }

      try {
        const { noReleasesYet, release } = await this.fetchLatestRelease();
        const checkedAt = new Date().toISOString();

        if (noReleasesYet || !release) {
          this.updateState({
            status: manual ? 'up-to-date' : 'idle',
            lastCheckedAt: checkedAt,
            updateInfo: null,
            error: null,
          });
          return this.getState();
        }

        const isNewer = compareVersions(release.version, this.currentVersion) > 0;
        if (!isNewer) {
          this.updateState({
            status: manual ? 'up-to-date' : 'idle',
            lastCheckedAt: checkedAt,
            updateInfo: null,
            error: null,
          });
          return this.getState();
        }

        const alreadyDownloaded =
          this.state.downloadedFilePath &&
          fs.existsSync(this.state.downloadedFilePath) &&
          this.state.updateInfo &&
          this.state.updateInfo.version === release.version;

        this.updateState({
          status: alreadyDownloaded ? 'downloaded' : 'available',
          lastCheckedAt: checkedAt,
          updateInfo: release,
          error: null,
        });

        const dismissedVersion = normalizeVersion(this.getDismissedVersion());
        const shouldAutoPopup = manual || dismissedVersion !== release.version;

        if (shouldAutoPopup) {
          this.onUpdateAvailable({
            state: this.getState(),
            manual,
          });
        }

        return this.getState();
      } catch (err) {
        const message =
          err && err.name === 'AbortError'
            ? 'Update check timed out. Please try again.'
            : (err && err.message) || 'Could not reach the update server.';

        this.updateState({
          status: manual ? 'error' : this.state.status === 'available' ? 'available' : 'idle',
          error: manual ? message : null,
        });
        return this.getState();
      } finally {
        this.checkInFlight = null;
      }
    })();

    return this.checkInFlight;
  }

  downloadWithRedirects(url, destPath, redirectsLeft = MAX_REDIRECTS) {
    return new Promise((resolve, reject) => {
      if (!isAllowedDownloadUrl(url)) {
        reject(new Error('Blocked untrusted download URL.'));
        return;
      }

      const req = https.get(
        url,
        {
          headers: {
            'User-Agent': `StreamHUB-Desktop/${this.currentVersion}`,
          },
          timeout: 30000,
        },
        (res) => {
          if (
            res.statusCode >= 300 &&
            res.statusCode < 400 &&
            res.headers.location &&
            redirectsLeft > 0
          ) {
            res.resume();
            const nextUrl = new URL(res.headers.location, url).toString();
            this.downloadWithRedirects(nextUrl, destPath, redirectsLeft - 1)
              .then(resolve)
              .catch(reject);
            return;
          }

          if (res.statusCode !== 200) {
            res.resume();
            reject(new Error(`Download failed with HTTP ${res.statusCode}`));
            return;
          }

          const totalBytes = Number.parseInt(res.headers['content-length'] || '0', 10) || 0;
          let bytesDownloaded = 0;
          let lastEmit = 0;

          const tempPath = `${destPath}.part`;
          const fileStream = fs.createWriteStream(tempPath);

          res.on('data', (chunk) => {
            bytesDownloaded += chunk.length;
            const now = Date.now();
            if (now - lastEmit > 120 || (totalBytes > 0 && bytesDownloaded === totalBytes)) {
              lastEmit = now;
              const pct = totalBytes > 0 ? Math.min(100, Math.round((bytesDownloaded / totalBytes) * 100)) : 0;
              this.updateState({
                status: 'downloading',
                downloadProgress: pct,
                bytesDownloaded,
                totalBytes,
              });
            }
          });

          res.on('error', (err) => {
            fileStream.destroy();
            fs.rmSync(tempPath, { force: true });
            reject(err);
          });

          fileStream.on('error', (err) => {
            fs.rmSync(tempPath, { force: true });
            reject(err);
          });

          fileStream.on('finish', () => {
            fileStream.close(() => {
              try {
                fs.renameSync(tempPath, destPath);
                resolve({ destPath, bytesDownloaded, totalBytes });
              } catch (err) {
                reject(err);
              }
            });
          });

          res.pipe(fileStream);
        }
      );

      req.on('timeout', () => {
        req.destroy(new Error('Download timed out.'));
      });

      req.on('error', (err) => {
        reject(err);
      });
    });
  }

  async downloadUpdateAsset(info, destPath) {
    try {
      return await this.downloadWithRedirects(info.downloadUrl, destPath);
    } catch (err) {
      if (!err || err.message !== 'Download failed with HTTP 404') {
        throw err;
      }

      const { release } = await this.fetchLatestRelease();
      if (
        !release ||
        compareVersions(release.version, this.currentVersion) <= 0 ||
        !release.downloadUrl
      ) {
        throw err;
      }

      const safeFileName = (release.assetName || `StreamHUB-${release.version}-Update.exe`)
        .replace(/[^a-zA-Z0-9._-]/g, '_');
      const refreshedPath = path.join(path.dirname(destPath), safeFileName);

      this.updateState({
        updateInfo: release,
        downloadProgress: 0,
        bytesDownloaded: 0,
        totalBytes: release.assetSize || 0,
      });

      return this.downloadWithRedirects(release.downloadUrl, refreshedPath);
    }
  }

  async downloadUpdate() {
    if (this.downloadInFlight) return this.downloadInFlight;

    const info = this.state.updateInfo;
    if (!info) {
      return this.getState();
    }

    if (!info.downloadUrl) {
      if (info.releaseUrl && isAllowedReleaseUrl(info.releaseUrl, this.repo)) {
        await shell.openExternal(info.releaseUrl);
      }
      return this.getState();
    }

    const safeFileName = (info.assetName || `StreamHUB-${info.version}-Update.exe`).replace(/[^a-zA-Z0-9._-]/g, '_');
    const updatesDir = path.join(app.getPath('userData'), 'updates');
    fs.mkdirSync(updatesDir, { recursive: true });
    const destPath = path.join(updatesDir, safeFileName);

    this.updateState({
      status: 'downloading',
      downloadProgress: 0,
      bytesDownloaded: 0,
      totalBytes: info.assetSize || 0,
      error: null,
    });

    this.downloadInFlight = this.downloadUpdateAsset(info, destPath)
      .then((res) => {
        this.updateState({
          status: 'downloaded',
          downloadProgress: 100,
          bytesDownloaded: res.bytesDownloaded,
          totalBytes: res.totalBytes || res.bytesDownloaded,
          downloadedFilePath: res.destPath,
          error: null,
        });
        return this.getState();
      })
      .catch((err) => {
        this.updateState({
          status: 'error',
          error: (err && err.message) || 'Failed to download update.',
        });
        return this.getState();
      })
      .finally(() => {
        this.downloadInFlight = null;
      });

    return this.downloadInFlight;
  }

  async installUpdate() {
    const filePath = this.state.downloadedFilePath;
    if (!filePath || !fs.existsSync(filePath)) {
      return { ok: false, error: 'Downloaded update file not found.' };
    }

    const errMsg = await shell.openPath(filePath);
    if (errMsg) {
      return { ok: false, error: errMsg };
    }

    // Close app shortly after launching installer so setup can overwrite installed files
    if (!this.isPortable && path.basename(filePath).toLowerCase().includes('setup')) {
      setTimeout(() => {
        app.quit();
      }, 600);
    }
    return { ok: true };
  }

  showInFolder() {
    const filePath = this.state.downloadedFilePath;
    if (!filePath || !fs.existsSync(filePath)) return false;
    shell.showItemInFolder(filePath);
    return true;
  }

  openReleasePage() {
    const url =
      (this.state.updateInfo && this.state.updateInfo.releaseUrl) ||
      `https://github.com/${this.repo}/releases`;
    if (isAllowedReleaseUrl(url, this.repo)) {
      shell.openExternal(url);
      return true;
    }
    return false;
  }
}

module.exports = {
  UpdateService,
  DEFAULT_REPO,
  compareVersions,
  normalizeVersion,
  isAllowedReleaseUrl,
};

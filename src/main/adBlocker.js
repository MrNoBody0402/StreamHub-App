const fs = require('node:fs');
const path = require('node:path');
const { ElectronBlocker } = require('@ghostery/adblocker-electron');

const BUNDLED_ENGINE_PATH = path.resolve(__dirname, '../../assets/adblocker-engine.bin');
const REFRESH_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

// Supplemental ad-network and popunder hosts that may evade the bundled filter lists
const EXTRA_AD_HOSTS = [
  'popads.net',
  'popcash.net',
  'propellerads.com',
  'propellerclick.com',
  'onclickalgo.com',
  'onclickmax.com',
  'adsterra.com',
  'highperformanceformat.com',
  'effectivegatecpm.com',
  'profitablegatecpm.com',
  'hilltopads.net',
  'clickadu.com',
  'exoclick.com',
  'realsrv.com',
  'magsrv.com',
  'tsyndicate.com',
  'acscdn.com',
  'richpush.co',
  'alwing.com',
  'trafficjunky.net',
  'juicyads.com',
  'adtng.com',
  'doubleclick.net',
  'googlesyndication.com',
  'googleadservices.com',
  'taboola.com',
  'outbrain.com',
  'mgid.com',
  'monetag.com',
  'whos.amung.us',
  'histats.com',
  'bebi.com',
  'adskeeper.co.uk',
  'admaven.com',
  'pushame.com',
  'notifpush.com',
  'zurich-cdn.com',
  'ad-delivery.net',
  'adform.net',
  'adnxs.com',
  'adroll.com',
  'adsrvr.org',
  'advertising.com',
  'amazon-adsystem.com',
  'bidswitch.net',
  'casalemedia.com',
  'contextweb.com',
  'criteo.com',
  'criteo.net',
  'exosrv.com',
  'openx.net',
  'pubmatic.com',
  'rubiconproject.com',
  'sharethrough.com',
  'smartadserver.com',
  'sovrn.com',
  'trafficstars.com',
  'triplelift.com',
  'yieldmo.com',
  'zedo.com',
];

function isExtraAdHost(rawUrl) {
  try {
    const hostname = new URL(rawUrl).hostname.toLowerCase();
    return EXTRA_AD_HOSTS.some((d) => hostname === d || hostname.endsWith(`.${d}`));
  } catch {
    return false;
  }
}

class AntiAdShield {
  constructor({ userDataDir, onStatsChange }) {
    this.cachePath = path.join(userDataDir, 'adblocker-engine.bin');
    this.onStatsChange = onStatsChange;
    this.blocker = null;
    this.session = null;
    this.enabled = true;
    this.blockedCount = 0;
    this.lastBlockedHost = '';
  }

  incrementBlocked(url = '') {
    this.blockedCount += 1;
    try {
      this.lastBlockedHost = new URL(url).hostname.toLowerCase();
    } catch {
      this.lastBlockedHost = '';
    }
    if (typeof this.onStatsChange === 'function') {
      this.onStatsChange(this.getStats());
    }
  }

  getStats() {
    return {
      enabled: this.enabled,
      blockedCount: this.blockedCount,
      lastBlockedHost: this.lastBlockedHost,
    };
  }

  resetStats() {
    this.blockedCount = 0;
    this.lastBlockedHost = '';
    const stats = this.getStats();
    if (typeof this.onStatsChange === 'function') {
      this.onStatsChange(stats);
    }
    return stats;
  }

  async loadEngine() {
    // 1. Prefer fresh cached engine in userData if recent
    try {
      if (fs.existsSync(this.cachePath)) {
        const bytes = fs.readFileSync(this.cachePath);
        const blocker = ElectronBlocker.deserialize(bytes);
        this.scheduleBackgroundRefreshIfStale();
        return blocker;
      }
    } catch (err) {
      console.warn('Cached adblocker load failed, falling back:', err.message);
    }

    // 2. Load precompiled engine bundled inside assets/
    try {
      if (fs.existsSync(BUNDLED_ENGINE_PATH)) {
        const bytes = fs.readFileSync(BUNDLED_ENGINE_PATH);
        const blocker = ElectronBlocker.deserialize(bytes);
        this.scheduleBackgroundRefreshIfStale();
        return blocker;
      }
    } catch (err) {
      console.warn('Bundled adblocker load failed, fetching online:', err.message);
    }

    // 3. Online fallback
    const blocker = await ElectronBlocker.fromPrebuiltFull(fetch);
    try {
      fs.mkdirSync(path.dirname(this.cachePath), { recursive: true });
      fs.writeFileSync(this.cachePath, blocker.serialize());
    } catch {
      // Ignore cache write errors
    }
    return blocker;
  }

  scheduleBackgroundRefreshIfStale() {
    let isStale = true;
    try {
      if (fs.existsSync(this.cachePath)) {
        const stat = fs.statSync(this.cachePath);
        isStale = Date.now() - stat.mtimeMs > REFRESH_MAX_AGE_MS;
      }
    } catch {
      isStale = false;
    }
    if (!isStale) return;

    setTimeout(async () => {
      try {
        const fresh = await ElectronBlocker.fromPrebuiltFull(fetch);
        fs.mkdirSync(path.dirname(this.cachePath), { recursive: true });
        fs.writeFileSync(this.cachePath, fresh.serialize());
      } catch {
        // Silent fallback if offline
      }
    }, 15000);
  }

  async attachToSession(targetSession, initialEnabled = true) {
    this.session = targetSession;
    this.enabled = Boolean(initialEnabled);
    this.blocker = await this.loadEngine();

    // Wrap onBeforeRequest so we enforce EXTRA_AD_HOSTS + track live blocked count
    const originalOnBeforeRequest = this.blocker.onBeforeRequest;
    this.blocker.onBeforeRequest = (details, callback) => {
      if (this.enabled && details.url && !details.url.startsWith('http://127.0.0.1') && isExtraAdHost(details.url)) {
        this.incrementBlocked(details.url);
        callback({ cancel: true });
        return;
      }

      originalOnBeforeRequest(details, (response) => {
        if (response && (response.cancel || response.redirectURL)) {
          this.incrementBlocked(details.url);
        }
        callback(response);
      });
    };

    // Allow video fullscreen & pointerLock while denying intrusive prompts (notifications, geolocation, etc.)
    const ALLOWED_PERMISSIONS = new Set(['fullscreen', 'pointerLock']);
    targetSession.setPermissionRequestHandler((_webContents, permission, callback) => {
      callback(ALLOWED_PERMISSIONS.has(permission));
    });

    if (this.enabled) {
      this.blocker.enableBlockingInSession(targetSession);
    }
  }

  setEnabled(nextEnabled) {
    this.enabled = Boolean(nextEnabled);
    if (this.blocker && this.session) {
      const currentlyOn = this.blocker.isBlockingEnabled(this.session);
      if (this.enabled && !currentlyOn) {
        this.blocker.enableBlockingInSession(this.session);
      } else if (!this.enabled && currentlyOn) {
        this.blocker.disableBlockingInSession(this.session);
      }
    }
    if (typeof this.onStatsChange === 'function') {
      this.onStatsChange(this.getStats());
    }
    return this.getStats();
  }
}

module.exports = {
  AntiAdShield,
  isExtraAdHost,
};

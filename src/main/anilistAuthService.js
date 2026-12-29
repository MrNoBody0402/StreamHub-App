const { BrowserWindow, safeStorage, shell } = require('electron');
const path = require('node:path');
const fs = require('node:fs');

const ANILIST_GRAPHQL_URL = 'https://graphql.anilist.co';
const ANILIST_OAUTH_AUTHORIZE_URL = 'https://anilist.co/api/v2/oauth/authorize';
const ANILIST_DEVELOPER_URL = 'https://anilist.co/settings/developer';
const ANILIST_REDIRECT_HINT = 'https://anilist.co/api/v2/oauth/pin';
const REQUEST_TIMEOUT_MS = 12000;

const STATUS_MAP = {
  CURRENT: 'CURRENT',
  WATCHING: 'CURRENT',
  PLANNING: 'PLANNING',
  COMPLETED: 'COMPLETED',
  COMPLETE: 'COMPLETED',
};

function normalizeStatus(raw) {
  const key = String(raw || '').trim().toUpperCase();
  return STATUS_MAP[key] || null;
}

function getDefaultClientId() {
  if (process.env.STREAMHUB_ANILIST_CLIENT_ID) {
    return String(process.env.STREAMHUB_ANILIST_CLIENT_ID).trim();
  }
  try {
    const pkgPath = path.resolve(__dirname, '../../package.json');
    const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf-8'));
    if (pkg && pkg.streamhub && pkg.streamhub.anilistClientId) {
      return String(pkg.streamhub.anilistClientId).trim();
    }
  } catch {
    // Ignore missing/unreadable config
  }
  return '';
}

function encryptToken(token) {
  if (!token) return null;
  try {
    if (safeStorage && safeStorage.isEncryptionAvailable()) {
      return {
        encrypted: true,
        value: safeStorage.encryptString(token).toString('base64'),
      };
    }
  } catch (err) {
    console.warn('safeStorage encryption failed, using plain fallback:', err.message);
  }
  return {
    encrypted: false,
    value: Buffer.from(token, 'utf-8').toString('base64'),
  };
}

function decryptToken(stored) {
  if (!stored || typeof stored !== 'object' || !stored.value) return '';
  try {
    const buf = Buffer.from(stored.value, 'base64');
    if (stored.encrypted && safeStorage && safeStorage.isEncryptionAvailable()) {
      return safeStorage.decryptString(buf);
    }
    if (!stored.encrypted) {
      return buf.toString('utf-8');
    }
  } catch (err) {
    console.warn('Failed to decrypt AniList token:', err.message);
  }
  return '';
}

function extractTokenFromUrl(rawUrl) {
  if (typeof rawUrl !== 'string') return null;
  const hashIndex = rawUrl.indexOf('#');
  if (hashIndex !== -1) {
    const hashParams = new URLSearchParams(rawUrl.slice(hashIndex + 1));
    const token = hashParams.get('access_token');
    if (token) return token.trim();
  }
  try {
    const u = new URL(rawUrl);
    const token = u.searchParams.get('access_token');
    if (token) return token.trim();
  } catch {
    // Ignore invalid URLs
  }
  return null;
}

class AniListAuthService {
  constructor({ readState, writeState, onStateChange }) {
    this.readState = readState;
    this.writeState = writeState;
    this.onStateChange = onStateChange || (() => {});
    this.defaultClientId = getDefaultClientId();
    this.authWindow = null;

    this.token = '';
    this.user = null;
    this.entries = []; // Flattened list of CURRENT / PLANNING / COMPLETED anime entries
    this.syncing = false;
    this.lastSyncedAt = null;
    this.lastError = null;
  }

  getClientId() {
    const state = this.readState() || {};
    return String(state.anilistClientId || this.defaultClientId || '').trim();
  }

  setClientId(clientId) {
    const cleaned = String(clientId || '').replace(/[^\d]/g, '').trim();
    this.writeState({ anilistClientId: cleaned });
    this.emitState();
    return this.getPublicState();
  }

  getCounts() {
    const counts = { CURRENT: 0, PLANNING: 0, COMPLETED: 0 };
    for (const e of this.entries) {
      if (e.status === 'CURRENT') counts.CURRENT += 1;
      else if (e.status === 'PLANNING') counts.PLANNING += 1;
      else if (e.status === 'COMPLETED') counts.COMPLETED += 1;
    }
    return counts;
  }

  getPublicState() {
    return {
      connected: Boolean(this.token && this.user),
      hasDefaultClientId: Boolean(this.defaultClientId),
      clientId: this.getClientId(),
      redirectHint: ANILIST_REDIRECT_HINT,
      user: this.user,
      counts: this.getCounts(),
      entries: this.entries,
      syncing: this.syncing,
      lastSyncedAt: this.lastSyncedAt,
      error: this.lastError,
    };
  }

  emitState() {
    this.onStateChange(this.getPublicState());
  }

  async graphql(query, variables = {}, tokenOverride = null) {
    const bearer = tokenOverride !== null ? tokenOverride : this.token;
    const headers = {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      'User-Agent': 'StreamHUB-Desktop/1.1',
    };
    if (bearer) {
      headers.Authorization = `Bearer ${bearer}`;
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    try {
      const res = await fetch(ANILIST_GRAPHQL_URL, {
        method: 'POST',
        headers,
        body: JSON.stringify({ query, variables }),
        signal: controller.signal,
      });

      const json = await res.json().catch(() => null);
      if (!res.ok) {
        const msg =
          json?.errors?.[0]?.message ||
          (res.status === 401
            ? 'AniList session expired. Please sign in again.'
            : `AniList API returned HTTP ${res.status}`);
        const err = new Error(msg);
        err.statusCode = res.status;
        throw err;
      }
      if (json?.errors?.length) {
        throw new Error(json.errors[0].message || 'AniList GraphQL error');
      }
      return json?.data || null;
    } finally {
      clearTimeout(timeout);
    }
  }

  async fetchViewer(tokenOverride = null) {
    const query = `
      query {
        Viewer {
          id
          name
          siteUrl
          avatar {
            medium
            large
          }
          statistics {
            anime {
              count
              episodesWatched
            }
          }
        }
      }
    `;
    const data = await this.graphql(query, {}, tokenOverride);
    const viewer = data?.Viewer;
    if (!viewer || !viewer.id) {
      throw new Error('Could not verify AniList account.');
    }
    return {
      id: viewer.id,
      name: viewer.name,
      siteUrl: viewer.siteUrl || `https://anilist.co/user/${encodeURIComponent(viewer.name)}`,
      avatar: viewer.avatar?.large || viewer.avatar?.medium || null,
      animeCount: viewer.statistics?.anime?.count || 0,
      episodesWatched: viewer.statistics?.anime?.episodesWatched || 0,
    };
  }

  mapCollectionEntry(entry) {
    const m = entry?.media;
    if (!m || !m.id) return null;
    return {
      entryId: entry.id,
      anilistId: m.id,
      malId: m.idMal || null,
      status: entry.status,
      progress: Number(entry.progress || 0),
      updatedAt: Number(entry.updatedAt || 0),
      title: m.title?.english || m.title?.romaji || m.title?.native || 'Untitled',
      titleEnglish: m.title?.english || '',
      titleRomaji: m.title?.romaji || '',
      titleNative: m.title?.native || '',
      format: m.format || 'TV',
      episodes: m.episodes || null,
      year: m.startDate?.year || null,
      coverImage: m.coverImage?.large || m.coverImage?.medium || null,
      averageScore: m.averageScore ? Number((m.averageScore / 10).toFixed(1)) : null,
      siteUrl: m.siteUrl || `https://anilist.co/anime/${m.id}`,
    };
  }

  async sync() {
    if (!this.token) {
      return this.getPublicState();
    }

    this.syncing = true;
    this.lastError = null;
    this.emitState();

    try {
      const viewer = await this.fetchViewer();
      this.user = viewer;
      this.writeState({ anilistUser: viewer });

      const query = `
        query ($userId: Int) {
          MediaListCollection(userId: $userId, type: ANIME, forceSingleCompletedList: true) {
            lists {
              status
              isCustomList
              entries {
                id
                status
                progress
                updatedAt
                media {
                  id
                  idMal
                  format
                  episodes
                  averageScore
                  siteUrl
                  startDate {
                    year
                  }
                  title {
                    english
                    romaji
                    native
                  }
                  coverImage {
                    medium
                    large
                  }
                }
              }
            }
          }
        }
      `;

      const data = await this.graphql(query, { userId: viewer.id });
      const lists = data?.MediaListCollection?.lists || [];
      const seen = new Map();

      for (const list of lists) {
        if (list.isCustomList) continue;
        for (const rawEntry of list.entries || []) {
          if (!['CURRENT', 'PLANNING', 'COMPLETED'].includes(rawEntry.status)) continue;
          const mapped = this.mapCollectionEntry(rawEntry);
          if (mapped && !seen.has(mapped.anilistId)) {
            seen.set(mapped.anilistId, mapped);
          }
        }
      }

      this.entries = Array.from(seen.values()).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
      this.lastSyncedAt = new Date().toISOString();
      this.lastError = null;
    } catch (err) {
      if (err.statusCode === 401) {
        this.logout();
        this.lastError = 'Your AniList session expired. Please sign in again.';
      } else {
        this.lastError = err.message || 'Could not sync AniList account.';
      }
    } finally {
      this.syncing = false;
      this.emitState();
    }

    return this.getPublicState();
  }

  async hydrate() {
    const state = this.readState() || {};
    const savedToken = decryptToken(state.anilistToken);
    if (!savedToken) {
      return this.getPublicState();
    }
    this.token = savedToken;
    this.user = state.anilistUser || null;
    this.emitState();
    // Sync silently in the background on startup
    this.sync().catch(() => {});
    return this.getPublicState();
  }

  async loginWithToken(rawToken) {
    const token = String(rawToken || '').trim().replace(/^Bearer\s+/i, '');
    if (!token || token.length < 20) {
      throw new Error('Please enter a valid AniList access token.');
    }

    const viewer = await this.fetchViewer(token);
    this.token = token;
    this.user = viewer;
    this.lastError = null;
    this.writeState({
      anilistToken: encryptToken(token),
      anilistUser: viewer,
    });
    await this.sync();
    return this.getPublicState();
  }

  openLoginPopup(parentWindow, customClientId = '') {
    const clientId = String(customClientId || this.getClientId() || '').replace(/[^\d]/g, '').trim();
    if (!clientId) {
      return Promise.reject(
        new Error('Enter your AniList Client ID first (or create one at anilist.co/settings/developer).')
      );
    }

    if (customClientId) {
      this.writeState({ anilistClientId: clientId });
    }

    if (this.authWindow && !this.authWindow.isDestroyed()) {
      this.authWindow.focus();
      return Promise.resolve({ pending: true });
    }

    const authUrl = `${ANILIST_OAUTH_AUTHORIZE_URL}?client_id=${encodeURIComponent(clientId)}&response_type=token`;

    return new Promise((resolve, reject) => {
      let settled = false;
      const authWin = new BrowserWindow({
        width: 520,
        height: 700,
        parent: parentWindow && !parentWindow.isDestroyed() ? parentWindow : undefined,
        modal: false,
        title: 'Sign in with AniList',
        backgroundColor: '#0b1622',
        autoHideMenuBar: true,
        webPreferences: {
          contextIsolation: true,
          nodeIntegration: false,
          sandbox: true,
        },
      });
      this.authWindow = authWin;

      const finishWithToken = async (token) => {
        if (settled) return;
        settled = true;
        if (!authWin.isDestroyed()) authWin.close();
        try {
          const state = await this.loginWithToken(token);
          resolve({ ok: true, state });
        } catch (err) {
          reject(err);
        }
      };

      const checkUrl = (targetUrl) => {
        const token = extractTokenFromUrl(targetUrl);
        if (token) {
          finishWithToken(token);
          return true;
        }
        return false;
      };

      authWin.webContents.on('will-navigate', (_event, url) => {
        checkUrl(url);
      });
      authWin.webContents.on('will-redirect', (_event, url) => {
        checkUrl(url);
      });
      authWin.webContents.on('did-navigate', (_event, url) => {
        checkUrl(url);
      });
      authWin.webContents.on('did-navigate-in-page', (_event, url) => {
        checkUrl(url);
      });
      authWin.webContents.on('did-finish-load', async () => {
        const currentUrl = authWin.webContents.getURL();
        if (checkUrl(currentUrl)) return;
        // Fallback: if AniList rendered the token on the /oauth/pin page DOM
        if (currentUrl.startsWith(ANILIST_REDIRECT_HINT)) {
          try {
            const pageToken = await authWin.webContents.executeJavaScript(`
              (() => {
                const input = document.querySelector('textarea, input[type="text"], code');
                return input ? (input.value || input.textContent || '').trim() : '';
              })()
            `);
            if (pageToken && pageToken.length > 40 && !/\s/.test(pageToken)) {
              finishWithToken(pageToken);
            }
          } catch {
            // Ignore extraction failures
          }
        }
      });

      authWin.on('closed', () => {
        this.authWindow = null;
        if (!settled) {
          settled = true;
          resolve({ ok: false, canceled: true, state: this.getPublicState() });
        }
      });

      authWin.loadURL(authUrl);
    });
  }

  openDeveloperSettings() {
    shell.openExternal(ANILIST_DEVELOPER_URL);
    return true;
  }

  logout() {
    this.token = '';
    this.user = null;
    this.entries = [];
    this.lastSyncedAt = null;
    this.lastError = null;
    this.writeState({
      anilistToken: null,
      anilistUser: null,
    });
    this.emitState();
    return this.getPublicState();
  }

  async saveEntry({ anilistId, status, progress = null, totalEpisodes = null }) {
    if (!this.token) {
      throw new Error('Please sign in with AniList first.');
    }
    const safeId = Number(anilistId);
    const safeStatus = normalizeStatus(status);
    if (!Number.isInteger(safeId) || safeId <= 0) {
      throw new Error('Could not find a matching AniList entry for this title.');
    }
    if (!safeStatus) {
      throw new Error('Invalid status. Choose Watching, Planning, or Complete.');
    }

    const existing = this.entries.find((e) => e.anilistId === safeId);
    let nextProgress = null;

    if (safeStatus === 'COMPLETED') {
      const cap = Number(totalEpisodes || existing?.episodes || 0);
      if (cap > 0) nextProgress = cap;
      else if (Number.isInteger(progress) && progress > 0) nextProgress = progress;
    } else if (safeStatus === 'CURRENT' && Number.isInteger(progress) && progress > 0) {
      nextProgress = Math.max(progress, existing?.progress || 0);
      const cap = Number(totalEpisodes || existing?.episodes || 0);
      if (cap > 0) nextProgress = Math.min(nextProgress, cap);
    }

    const mutation = `
      mutation ($mediaId: Int, $status: MediaListStatus, $progress: Int) {
        SaveMediaListEntry(mediaId: $mediaId, status: $status, progress: $progress) {
          id
          status
          progress
          updatedAt
          media {
            id
            idMal
            format
            episodes
            averageScore
            siteUrl
            startDate {
              year
            }
            title {
              english
              romaji
              native
            }
            coverImage {
              medium
              large
            }
          }
        }
      }
    `;

    const variables = { mediaId: safeId, status: safeStatus };
    if (nextProgress !== null) {
      variables.progress = nextProgress;
    }

    const data = await this.graphql(mutation, variables);
    const savedRaw = data?.SaveMediaListEntry;
    const mapped = this.mapCollectionEntry(savedRaw);
    if (mapped) {
      this.entries = [
        mapped,
        ...this.entries.filter((e) => e.anilistId !== mapped.anilistId),
      ];
    }
    this.emitState();
    return {
      ok: true,
      entry: mapped,
      state: this.getPublicState(),
    };
  }

  async deleteEntry(entryId) {
    if (!this.token) {
      throw new Error('Please sign in with AniList first.');
    }
    const safeEntryId = Number(entryId);
    if (!Number.isInteger(safeEntryId) || safeEntryId <= 0) {
      throw new Error('Invalid AniList list entry ID.');
    }

    const mutation = `
      mutation ($id: Int) {
        DeleteMediaListEntry(id: $id) {
          deleted
        }
      }
    `;
    const data = await this.graphql(mutation, { id: safeEntryId });
    if (data?.DeleteMediaListEntry?.deleted) {
      this.entries = this.entries.filter((e) => e.entryId !== safeEntryId);
      this.emitState();
      return { ok: true, state: this.getPublicState() };
    }
    throw new Error('Could not remove entry from AniList.');
  }
}

module.exports = {
  AniListAuthService,
  ANILIST_REDIRECT_HINT,
  normalizeStatus,
};

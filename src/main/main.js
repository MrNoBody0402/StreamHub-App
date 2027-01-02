const { app, BrowserWindow, Menu, ipcMain, screen, session, shell } = require('electron');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { URL } = require('node:url');
const tmdb = require('./tmdbService');
const { AntiAdShield, isExtraAdHost } = require('./adBlocker');
const { UpdateService, DEFAULT_REPO, isAllowedReleaseUrl } = require('./updateService');
const { AniListAuthService } = require('./anilistAuthService');
const {
  getAnimeReleaseCalendar,
  getAnimeCatalog,
  searchAnime,
  getAnimeDetails,
  getAnimeWatchData,
  getAnimeRecommendations,
} = require('./animeService');

const PREFERRED_PORT = 45821;
const RENDERER_DIR = path.resolve(__dirname, '../renderer');
const ASSETS_DIR = path.resolve(__dirname, '../../assets');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.json': 'application/json; charset=utf-8',
};

let mainWindow = null;
let server = null;
let serverBaseUrl = '';
let antiAdShield = null;
let updateService = null;
let anilistService = null;
let statsEmitTimer = null;

function getStateFilePath() {
  return path.join(app.getPath('userData'), 'streamhub-state.json');
}

function readPersistedState() {
  try {
    const raw = fs.readFileSync(getStateFilePath(), 'utf-8');
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writePersistedState(partial) {
  try {
    const current = readPersistedState();
    const next = { ...current, ...partial };
    fs.mkdirSync(app.getPath('userData'), { recursive: true });
    fs.writeFileSync(getStateFilePath(), JSON.stringify(next, null, 2), 'utf-8');
  } catch (err) {
    console.error('Failed to persist state:', err.message);
  }
}

function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(JSON.stringify(payload));
}

function serveStaticFile(res, baseDir, relPath) {
  const safePath = path.normalize(path.join(baseDir, relPath));
  if (!safePath.startsWith(baseDir)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  fs.readFile(safePath, (err, content) => {
    if (err) {
      res.writeHead(404);
      res.end('Not Found');
      return;
    }
    const ext = path.extname(safePath).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
    });
    res.end(content);
  });
}

function startLocalServer() {
  return new Promise((resolve, reject) => {
    const requestHandler = async (req, res) => {
      try {
        const reqUrl = new URL(req.url, 'http://127.0.0.1');
        const pathname = reqUrl.pathname;

        if (pathname === '/api/home') {
          const data = await tmdb.getHomeData({
            query: reqUrl.searchParams.get('q') || '',
            genre: reqUrl.searchParams.get('genre') || '',
            typeFilter: reqUrl.searchParams.get('type') || 'all',
            subtype: reqUrl.searchParams.get('subtype') || 'all',
            page: reqUrl.searchParams.get('page') || 1,
          });
          return sendJson(res, 200, data);
        }

        const watchMatch = pathname.match(/^\/api\/watch\/(movie|tv)\/(\d+)$/);
        if (watchMatch) {
          const [, mediaType, tmdbId] = watchMatch;
          const persisted = readPersistedState();
          const requestedAudio = (reqUrl.searchParams.get('audio') || persisted.animeAudio || 'sub').toLowerCase();
          const data = await tmdb.getWatchData(
            mediaType,
            Number(tmdbId),
            reqUrl.searchParams.get('season') || 1,
            reqUrl.searchParams.get('episode') || 1,
            requestedAudio === 'dub' ? 'dub' : 'sub'
          );
          return sendJson(res, 200, data);
        }

        const recMatch = pathname.match(/^\/api\/recommendations\/(movie|tv)\/(\d+)$/);
        if (recMatch) {
          const [, mediaType, tmdbId] = recMatch;
          const page = Math.max(1, Number.parseInt(reqUrl.searchParams.get('page') || '2', 10) || 2);
          const data = await tmdb.getMediaRecommendations(mediaType, Number(tmdbId), page);
          if (!data) {
            return sendJson(res, 502, { error: 'Could not load recommendations.' });
          }
          return sendJson(res, 200, data);
        }

        const actorMatch = pathname.match(/^\/api\/actor\/(\d+)$/);
        if (actorMatch) {
          const personId = Number(actorMatch[1]);
          const page = Math.max(1, Number.parseInt(reqUrl.searchParams.get('page') || '1', 10) || 1);
          const data = await tmdb.getPersonDetails(personId, page);
          return sendJson(res, 200, data);
        }

        if (pathname === '/api/anime/calendar') {
          const force = reqUrl.searchParams.get('refresh') === '1';
          const data = await getAnimeReleaseCalendar({ force });
          return sendJson(res, 200, data);
        }

        if (pathname === '/api/anime/catalog') {
          const data = await getAnimeCatalog({
            page: reqUrl.searchParams.get('page') || 1,
            subtype: reqUrl.searchParams.get('subtype') || 'all',
            genre: reqUrl.searchParams.get('genre') || '',
            genres: reqUrl.searchParams.get('genres') || '',
            years: reqUrl.searchParams.get('years') || '',
            sort: reqUrl.searchParams.get('sort') || 'popularity',
          });
          return sendJson(res, 200, data);
        }

        if (pathname === '/api/anime/search') {
          const q = (reqUrl.searchParams.get('q') || '').trim();
          const results = await searchAnime(q, {
            page: reqUrl.searchParams.get('page') || 1,
            subtype: reqUrl.searchParams.get('subtype') || 'all',
            genre: reqUrl.searchParams.get('genre') || '',
          });
          return sendJson(res, 200, { mode: 'search', query: q, results, searchResults: results });
        }

        const animeWatchMatch = pathname.match(/^\/api\/anime\/(\d+)\/watch$/);
        if (animeWatchMatch) {
          const persisted = readPersistedState();
          const requestedAudio = (reqUrl.searchParams.get('audio') || persisted.animeAudio || 'sub').toLowerCase();
          const data = await getAnimeWatchData(
            animeWatchMatch[1],
            reqUrl.searchParams.get('episode') || 1,
            requestedAudio === 'dub' ? 'dub' : 'sub'
          );
          if (!data) return sendJson(res, 404, { error: 'Anime not found.' });
          return sendJson(res, 200, data);
        }

        const animeRecommendationsMatch = pathname.match(/^\/api\/anime\/(\d+)\/recommendations$/);
        if (animeRecommendationsMatch) {
          const data = await getAnimeRecommendations(
            animeRecommendationsMatch[1],
            reqUrl.searchParams.get('page') || 2
          );
          if (!data) return sendJson(res, 404, { error: 'Anime not found.' });
          return sendJson(res, 200, data);
        }

        const animeDetailsMatch = pathname.match(/^\/api\/anime\/details\/(\d+)$/);
        if (animeDetailsMatch) {
          const details = await getAnimeDetails(animeDetailsMatch[1]);
          if (!details) return sendJson(res, 404, { error: 'Anime not found.' });
          return sendJson(res, 200, details);
        }

        if (pathname === '/api/search') {
          const q = (reqUrl.searchParams.get('q') || '').trim();
          if (q.length < 2) {
            return sendJson(res, 200, { mode: 'search', query: q, results: [], searchResults: [] });
          }
          const typeFilter = ['movie', 'tv', 'anime'].includes(reqUrl.searchParams.get('type'))
            ? reqUrl.searchParams.get('type')
            : 'all';
          const limit = Math.min(60, Math.max(1, Number.parseInt(reqUrl.searchParams.get('limit') || '14', 10) || 14));
          const [raw, animeResults] = await Promise.all([
            typeFilter === 'anime' ? Promise.resolve([]) : tmdb.searchMedia(q),
            typeFilter === 'movie' || typeFilter === 'tv' ? Promise.resolve([]) : searchAnime(q, { page: 1 }),
          ]);
          const liveActionResults = raw
            .filter((item) => typeFilter === 'all' || typeFilter === item.media_type)
            .map((item) => {
              const releaseDate = item.release_date || item.first_air_date || '';
              return {
                id: item.id,
                title: item.title || item.name || 'Untitled',
                media_type: item.media_type || 'movie',
                poster_path: item.poster_path,
                year: releaseDate ? releaseDate.slice(0, 4) : '',
                vote_average: item.vote_average ? Number(item.vote_average.toFixed(1)) : 0,
              };
            });
          const results = [];
          const anime = animeResults.slice(0, limit);
          const liveAction = liveActionResults.slice(0, limit);
          for (let index = 0; index < Math.max(anime.length, liveAction.length); index += 1) {
            if (anime[index]) results.push(anime[index]);
            if (liveAction[index]) results.push(liveAction[index]);
          }
          const limitedResults = results.slice(0, limit);
          return sendJson(res, 200, {
            mode: 'search',
            query: q,
            results: limitedResults,
            searchResults: limitedResults,
          });
        }

        if (pathname.startsWith('/assets/')) {
          return serveStaticFile(res, ASSETS_DIR, pathname.replace(/^\/assets\//, ''));
        }

        if (pathname === '/' || pathname === '/index.html') {
          return serveStaticFile(res, RENDERER_DIR, 'index.html');
        }

        const fileRel = pathname.replace(/^\/+/, '');
        if (fileRel.includes('.')) {
          return serveStaticFile(res, RENDERER_DIR, fileRel);
        }

        return serveStaticFile(res, RENDERER_DIR, 'index.html');
      } catch (err) {
        console.error('Server request error:', err);
        if (err.statusCode === 429) {
          return sendJson(res, 429, {
            error: 'AniList is temporarily limiting requests. Please wait a little while, then try again.',
          });
        }
        return sendJson(res, 500, { error: 'Internal server error' });
      }
    };

    const httpServer = http.createServer(requestHandler);
    httpServer.on('error', (err) => {
      if (err.code === 'EADDRINUSE') {
        const fallbackServer = http.createServer(requestHandler);
        fallbackServer.listen(0, '127.0.0.1', () => {
          const addr = fallbackServer.address();
          server = fallbackServer;
          serverBaseUrl = `http://127.0.0.1:${addr.port}`;
          resolve(serverBaseUrl);
        });
      } else {
        reject(err);
      }
    });

    httpServer.listen(PREFERRED_PORT, '127.0.0.1', () => {
      const addr = httpServer.address();
      server = httpServer;
      serverBaseUrl = `http://127.0.0.1:${addr.port}`;
      resolve(serverBaseUrl);
    });
  });
}

function computeResponsiveWindowBounds(savedBounds) {
  const primaryWorkArea = screen.getPrimaryDisplay().workArea;
  const allDisplays = screen.getAllDisplays();

  const defaultWidth = Math.max(360, Math.min(1680, Math.round(primaryWorkArea.width * 0.88)));
  const defaultHeight = Math.max(520, Math.min(1040, Math.round(primaryWorkArea.height * 0.90)));
  const defaultX = primaryWorkArea.x + Math.round((primaryWorkArea.width - defaultWidth) / 2);
  const defaultY = primaryWorkArea.y + Math.round((primaryWorkArea.height - defaultHeight) / 2);

  if (!savedBounds || typeof savedBounds.width !== 'number' || typeof savedBounds.height !== 'number') {
    return {
      width: defaultWidth,
      height: defaultHeight,
      x: defaultX,
      y: defaultY,
      isMaximized: false,
    };
  }

  // Ensure saved bounds intersect an active display and fit within that display's workArea
  const matchingDisplay = allDisplays.find((d) => {
    const wa = d.workArea;
    const centerX = (savedBounds.x ?? defaultX) + savedBounds.width / 2;
    const centerY = (savedBounds.y ?? defaultY) + savedBounds.height / 2;
    return centerX >= wa.x && centerX <= wa.x + wa.width && centerY >= wa.y && centerY <= wa.y + wa.height;
  });

  if (!matchingDisplay) {
    return {
      width: defaultWidth,
      height: defaultHeight,
      x: defaultX,
      y: defaultY,
      isMaximized: Boolean(savedBounds.isMaximized),
    };
  }

  const targetArea = matchingDisplay.workArea;
  const clampedWidth = Math.max(360, Math.min(savedBounds.width, targetArea.width));
  const clampedHeight = Math.max(520, Math.min(savedBounds.height, targetArea.height));
  const clampedX = Math.max(targetArea.x, Math.min(savedBounds.x ?? targetArea.x, targetArea.x + targetArea.width - clampedWidth));
  const clampedY = Math.max(targetArea.y, Math.min(savedBounds.y ?? targetArea.y, targetArea.y + targetArea.height - clampedHeight));

  return {
    width: clampedWidth,
    height: clampedHeight,
    x: clampedX,
    y: clampedY,
    isMaximized: Boolean(savedBounds.isMaximized),
  };
}

function createWindow() {
  const persisted = readPersistedState();
  const bounds = computeResponsiveWindowBounds(persisted.windowBounds);
  const pngIcon = path.join(ASSETS_DIR, 'icon.png');
  const iconPath = fs.existsSync(pngIcon) ? pngIcon : undefined;

  mainWindow = new BrowserWindow({
    width: bounds.width,
    height: bounds.height,
    x: bounds.x,
    y: bounds.y,
    minWidth: 360,
    minHeight: 520,
    title: 'StreamHUB',
    backgroundColor: '#07080c',
    autoHideMenuBar: true,
    fullscreenable: true,
    show: false,
    icon: iconPath,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  Menu.setApplicationMenu(null);

  if (bounds.isMaximized) {
    mainWindow.maximize();
  }

  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
  });

  // Block popup windows / ad redirects triggered by embedded video players
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (antiAdShield) {
      antiAdShield.incrementBlocked(url);
    }
    return { action: 'deny' };
  });

  mainWindow.webContents.on('will-navigate', (event, targetUrl) => {
    if (!targetUrl.startsWith(serverBaseUrl)) {
      event.preventDefault();
      if (antiAdShield) {
        antiAdShield.incrementBlocked(targetUrl);
      }
    }
  });

  mainWindow.webContents.on('will-frame-navigate', (event, targetUrl) => {
    if (antiAdShield && antiAdShield.enabled && isExtraAdHost(targetUrl)) {
      event.preventDefault();
      antiAdShield.incrementBlocked(targetUrl);
    }
  });

  mainWindow.on('enter-full-screen', () => {
    mainWindow?.webContents.send('window:fullscreen-changed', true);
  });

  mainWindow.on('leave-full-screen', () => {
    mainWindow?.webContents.send('window:fullscreen-changed', false);
  });

  mainWindow.webContents.on('enter-html-full-screen', () => {
    mainWindow?.webContents.send('window:fullscreen-changed', true);
  });

  mainWindow.webContents.on('leave-html-full-screen', () => {
    mainWindow?.webContents.send('window:fullscreen-changed', false);
  });

  // Keyboard shortcuts: F11 fullscreen, F5 / Ctrl+R reload
  mainWindow.webContents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown') return;
    if (input.key === 'F11') {
      event.preventDefault();
      mainWindow.setFullScreen(!mainWindow.isFullScreen());
    } else if (input.key === 'Escape' && mainWindow.isFullScreen()) {
      mainWindow.setFullScreen(false);
    } else if (input.key === 'F5' || ((input.control || input.meta) && input.key.toLowerCase() === 'r')) {
      event.preventDefault();
      mainWindow.webContents.reload();
    }
  });

  const saveBounds = () => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    const isMaximized = mainWindow.isMaximized();
    const normalBounds = mainWindow.getNormalBounds();
    writePersistedState({
      windowBounds: {
        ...normalBounds,
        isMaximized,
      },
    });
  };

  mainWindow.on('resize', saveBounds);
  mainWindow.on('move', saveBounds);
  mainWindow.on('close', saveBounds);

  mainWindow.loadURL(serverBaseUrl);
}

function registerIpcHandlers() {
  ipcMain.handle('window:toggle-fullscreen', () => {
    if (!mainWindow) return false;
    const next = !mainWindow.isFullScreen();
    mainWindow.setFullScreen(next);
    return next;
  });

  ipcMain.handle('window:is-fullscreen', () => {
    return mainWindow ? mainWindow.isFullScreen() : false;
  });

  ipcMain.handle('window:screen-info', () => {
    const primary = screen.getPrimaryDisplay();
    return {
      workArea: primary.workAreaSize,
      scaleFactor: primary.scaleFactor,
    };
  });

  ipcMain.handle('app:open-external', (_event, targetUrl) => {
    if (
      typeof targetUrl === 'string' &&
      (targetUrl.startsWith('https://www.themoviedb.org/') ||
        targetUrl.startsWith('https://anilist.co/') ||
        isAllowedReleaseUrl(targetUrl, DEFAULT_REPO))
    ) {
      shell.openExternal(targetUrl);
      return true;
    }
    return false;
  });

  ipcMain.handle('app:get-version', () => app.getVersion());

  ipcMain.handle('prefs:get', () => {
    const state = readPersistedState();
    return {
      animeAudio: state.animeAudio === 'dub' ? 'dub' : 'sub',
      preferredServer: ['vidsrc', '2embed', 'vidlink', 'embedmaster', 'bingeapi', 'megaplay', 'zokoanime', 'vidnest', 'animepahe', 'anisrc'].includes(state.preferredServer)
        ? state.preferredServer
        : 'auto',
      rememberContinueWatching: state.rememberContinueWatching !== false,
      showAdultAnime: state.showAdultAnime !== false,
      includeAnimeExtras: state.includeAnimeExtras !== false,
      defaultAnimeSection: ['trending', 'popular', 'topRated'].includes(state.defaultAnimeSection)
        ? state.defaultAnimeSection
        : 'trending',
      cardDensity: state.cardDensity === 'compact' ? 'compact' : 'comfortable',
      accentColor: ['rose', 'violet', 'sky'].includes(state.accentColor) ? state.accentColor : 'rose',
      reduceMotion: state.reduceMotion === true,
      seasonalThemesEnabled: state.seasonalThemesEnabled !== false,
      seasonalTheme: ['auto', 'valentine', 'halloween', 'christmas'].includes(state.seasonalTheme)
        ? state.seasonalTheme
        : 'auto',
    };
  });

  ipcMain.handle('prefs:save', (_event, payload) => {
    if (!payload || typeof payload !== 'object') return false;
    const next = {};
    if (payload.animeAudio === 'sub' || payload.animeAudio === 'dub') {
      next.animeAudio = payload.animeAudio;
    }
    if (['auto', 'vidsrc', '2embed', 'vidlink', 'embedmaster', 'bingeapi', 'megaplay', 'zokoanime', 'vidnest', 'animepahe', 'anisrc'].includes(payload.preferredServer)) {
      next.preferredServer = payload.preferredServer;
    }
    if (typeof payload.rememberContinueWatching === 'boolean') {
      next.rememberContinueWatching = payload.rememberContinueWatching;
    }
    if (typeof payload.showAdultAnime === 'boolean') next.showAdultAnime = payload.showAdultAnime;
    if (typeof payload.includeAnimeExtras === 'boolean') next.includeAnimeExtras = payload.includeAnimeExtras;
    if (['trending', 'popular', 'topRated'].includes(payload.defaultAnimeSection)) {
      next.defaultAnimeSection = payload.defaultAnimeSection;
    }
    if (payload.cardDensity === 'comfortable' || payload.cardDensity === 'compact') {
      next.cardDensity = payload.cardDensity;
    }
    if (['rose', 'violet', 'sky'].includes(payload.accentColor)) next.accentColor = payload.accentColor;
    if (typeof payload.reduceMotion === 'boolean') next.reduceMotion = payload.reduceMotion;
    if (typeof payload.seasonalThemesEnabled === 'boolean') {
      next.seasonalThemesEnabled = payload.seasonalThemesEnabled;
    }
    if (['auto', 'valentine', 'halloween', 'christmas'].includes(payload.seasonalTheme)) {
      next.seasonalTheme = payload.seasonalTheme;
    }
    writePersistedState(next);
    return true;
  });

  ipcMain.handle('update:get-state', () => {
    return updateService ? updateService.getState() : null;
  });

  ipcMain.handle('update:check', async (_event, options) => {
    if (!updateService) return null;
    const manual = Boolean(options && options.manual);
    return updateService.checkForUpdates({ manual });
  });

  ipcMain.handle('update:download', async () => {
    if (!updateService) return null;
    return updateService.downloadUpdate();
  });

  ipcMain.handle('update:install', async () => {
    if (!updateService) return { ok: false, error: 'Update service unavailable.' };
    return updateService.installUpdate();
  });

  ipcMain.handle('update:show-in-folder', () => {
    return updateService ? updateService.showInFolder() : false;
  });

  ipcMain.handle('update:dismiss', (_event, version) => {
    if (typeof version === 'string' && version.trim()) {
      writePersistedState({ dismissedUpdateVersion: version.trim() });
      return true;
    }
    return false;
  });

  ipcMain.handle('update:open-release', () => {
    return updateService ? updateService.openReleasePage() : false;
  });

  // --- AniList Account & Tracking IPC ---
  ipcMain.handle('anilist:get-state', () => {
    return anilistService ? anilistService.getPublicState() : null;
  });

  ipcMain.handle('anilist:set-client-id', (_event, clientId) => {
    return anilistService ? anilistService.setClientId(clientId) : null;
  });

  ipcMain.handle('anilist:login-popup', async (_event, payload) => {
    if (!anilistService) return { ok: false, error: 'AniList service unavailable.' };
    try {
      const clientId = payload && typeof payload.clientId === 'string' ? payload.clientId : '';
      return await anilistService.openLoginPopup(mainWindow, clientId);
    } catch (err) {
      return { ok: false, error: (err && err.message) || 'AniList login failed.' };
    }
  });

  ipcMain.handle('anilist:login-token', async (_event, token) => {
    if (!anilistService) return { ok: false, error: 'AniList service unavailable.' };
    try {
      const state = await anilistService.loginWithToken(token);
      return { ok: true, state };
    } catch (err) {
      return { ok: false, error: (err && err.message) || 'Invalid AniList token.' };
    }
  });

  ipcMain.handle('anilist:open-dev-settings', () => {
    return anilistService ? anilistService.openDeveloperSettings() : false;
  });

  ipcMain.handle('anilist:logout', () => {
    return anilistService ? anilistService.logout() : null;
  });

  ipcMain.handle('anilist:sync', async () => {
    return anilistService ? anilistService.sync() : null;
  });

  ipcMain.handle('anilist:save-status', async (_event, payload) => {
    if (!anilistService) return { ok: false, error: 'AniList service unavailable.' };
    try {
      if (!payload || typeof payload !== 'object') {
        throw new Error('Missing anime details.');
      }

      const anilistId = Number(payload.anilistId || 0);
      if (!Number.isSafeInteger(anilistId) || anilistId <= 0) {
        throw new Error('A valid AniList ID is required to update this anime.');
      }
      let totalEpisodes = Number(payload.totalEpisodes || 0) || null;
      let progress = Number.isInteger(payload.progress) ? payload.progress : null;
      if (payload.mediaType === 'movie' && !totalEpisodes) {
        totalEpisodes = 1;
      }

      return await anilistService.saveEntry({
        anilistId,
        status: payload.status,
        progress,
        totalEpisodes,
      });
    } catch (err) {
      return { ok: false, error: (err && err.message) || 'Could not update AniList.' };
    }
  });

  ipcMain.handle('anilist:delete-entry', async (_event, entryId) => {
    if (!anilistService) return { ok: false, error: 'AniList service unavailable.' };
    try {
      return await anilistService.deleteEntry(entryId);
    } catch (err) {
      return { ok: false, error: (err && err.message) || 'Could not remove AniList entry.' };
    }
  });

  ipcMain.handle('library:get', () => {
    const state = readPersistedState();
    return {
      watchlist: Array.isArray(state.watchlist) ? state.watchlist : [],
      continueWatching: Array.isArray(state.continueWatching) ? state.continueWatching : [],
    };
  });

  ipcMain.handle('library:save', (_event, payload) => {
    if (!payload || typeof payload !== 'object') return false;
    const next = {};
    if (Array.isArray(payload.watchlist)) next.watchlist = payload.watchlist;
    if (Array.isArray(payload.continueWatching)) next.continueWatching = payload.continueWatching;
    writePersistedState(next);
    return true;
  });

  ipcMain.handle('adblock:get-stats', () => {
    return antiAdShield ? antiAdShield.getStats() : { enabled: true, blockedCount: 0, lastBlockedHost: '' };
  });

  ipcMain.handle('adblock:toggle', () => {
    if (!antiAdShield) return { enabled: true, blockedCount: 0, lastBlockedHost: '' };
    const nextStats = antiAdShield.setEnabled(!antiAdShield.enabled);
    writePersistedState({ adBlockEnabled: nextStats.enabled });
    return nextStats;
  });

  ipcMain.handle('adblock:reset-stats', () => {
    return antiAdShield ? antiAdShield.resetStats() : { enabled: true, blockedCount: 0, lastBlockedHost: '' };
  });
}

function scheduleStatsBroadcast(stats) {
  if (statsEmitTimer) return;
  statsEmitTimer = setTimeout(() => {
    statsEmitTimer = null;
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('adblock:stats', stats);
    }
  }, 250);
}

app.whenReady().then(async () => {
  if (process.platform === 'win32') {
    app.setAppUserModelId('com.streamhub.desktop');
  }
  const persisted = readPersistedState();
  const initialAdBlockEnabled = persisted.adBlockEnabled !== false;

  antiAdShield = new AntiAdShield({
    userDataDir: app.getPath('userData'),
    onStatsChange: (stats) => scheduleStatsBroadcast(stats),
  });

  updateService = new UpdateService({
    repo: DEFAULT_REPO,
    getDismissedVersion: () => readPersistedState().dismissedUpdateVersion || '',
    onStateChange: (state) => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('update:state', state);
      }
    },
    onUpdateAvailable: (payload) => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('update:available', payload);
      }
    },
  });

  anilistService = new AniListAuthService({
    readState: readPersistedState,
    writeState: writePersistedState,
    onStateChange: (state) => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('anilist:state', state);
      }
    },
  });

  registerIpcHandlers();
  await Promise.all([
    startLocalServer(),
    antiAdShield.attachToSession(session.defaultSession, initialAdBlockEnabled).catch((err) => {
      console.error('Anti-Ad Shield init failed:', err);
    }),
  ]);
  createWindow();
  updateService.start();
  anilistService.hydrate().catch(() => {});

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (updateService) {
    updateService.stop();
  }
  if (server) {
    server.close();
  }
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

(() => {
  const {
    TMDB_IMG_W500,
    TMDB_IMG_W185,
    TMDB_IMG_W92,
    TMDB_IMG_ORIG,
    el,
    createMediaCard,
    createSectionHeading,
    createLoadingState,
    renderSafeMarkdown,
  } = window.StreamComponents;

  const GENRE_LISTS = {
    all: [
      ['action', 'Action'],
      ['adventure', 'Adventure'],
      ['animation', 'Animation'],
      ['comedy', 'Comedy'],
      ['crime', 'Crime'],
      ['documentary', 'Documentary'],
      ['drama', 'Drama'],
      ['family', 'Family'],
      ['fantasy', 'Fantasy'],
      ['mystery', 'Mystery'],
      ['romance', 'Romance'],
      ['scifi', 'Sci-Fi'],
      ['war', 'War'],
      ['western', 'Western'],
    ],
    movie: [
      ['action', 'Action'],
      ['adventure', 'Adventure'],
      ['animation', 'Animation'],
      ['comedy', 'Comedy'],
      ['crime', 'Crime'],
      ['documentary', 'Documentary'],
      ['drama', 'Drama'],
      ['family', 'Family'],
      ['fantasy', 'Fantasy'],
      ['history', 'History'],
      ['horror', 'Horror'],
      ['music', 'Music'],
      ['mystery', 'Mystery'],
      ['romance', 'Romance'],
      ['scifi', 'Sci-Fi'],
      ['thriller', 'Thriller'],
      ['tvmovie', 'TV Movie'],
      ['war', 'War'],
      ['western', 'Western'],
    ],
    tv: [
      ['action_adventure', 'Action & Adventure'],
      ['animation', 'Animation'],
      ['comedy', 'Comedy'],
      ['crime', 'Crime'],
      ['documentary', 'Documentary'],
      ['drama', 'Drama'],
      ['family', 'Family'],
      ['kids', 'Kids'],
      ['mystery', 'Mystery'],
      ['reality', 'Reality'],
      ['romance', 'Romance'],
      ['scifi_fantasy', 'Sci-Fi & Fantasy'],
      ['soap', 'Soap'],
      ['war_politics', 'War & Politics'],
      ['western', 'Western'],
    ],
    anime: [
      ['action', 'Action'],
      ['adventure', 'Adventure'],
      ['comedy', 'Comedy'],
      ['crime', 'Crime'],
      ['drama', 'Drama'],
      ['fantasy', 'Fantasy'],
      ['isekai', 'Isekai'],
      ['mecha', 'Mecha'],
      ['mystery', 'Mystery'],
      ['romance', 'Romance'],
      ['scifi', 'Sci-Fi'],
      ['sliceoflife', 'Slice of Life'],
      ['sports', 'Sports'],
      ['supernatural', 'Supernatural'],
    ],
  };
  const ANIME_FILTER_GENRES = [
    ['action', 'Action'],
    ['adventure', 'Adventure'],
    ['comedy', 'Comedy'],
    ['crime', 'Crime'],
    ['drama', 'Drama'],
    ['ecchi', 'Ecchi'],
    ['fantasy', 'Fantasy'],
    ['hentai', 'Hentai'],
    ['horror', 'Horror'],
    ['isekai', 'Isekai'],
    ['mahou_shoujo', 'Mahou Shoujo'],
    ['mecha', 'Mecha'],
    ['music', 'Music'],
    ['mystery', 'Mystery'],
    ['psychological', 'Psychological'],
    ['romance', 'Romance'],
    ['scifi', 'Sci-Fi'],
    ['sliceoflife', 'Slice of Life'],
    ['sports', 'Sports'],
    ['supernatural', 'Supernatural'],
    ['thriller', 'Thriller'],
  ];
  const ANIME_SORT_OPTIONS = [
    ['popularity', 'Popularity'],
    ['leastPopular', 'Least Popular'],
    ['scoreDesc', 'Highest Score'],
    ['scoreAsc', 'Lowest Score'],
    ['titleAsc', 'Title A-Z'],
    ['titleDesc', 'Title Z-A'],
    ['newest', 'Newest Season'],
    ['oldest', 'Oldest Season'],
    ['episodesDesc', 'Most Episodes'],
    ['episodesAsc', 'Fewest Episodes'],
  ];

  const GENRE_LABELS = {};
  Object.values(GENRE_LISTS).forEach((list) => {
    list.forEach(([slug, label]) => {
      GENRE_LABELS[slug] = label;
    });
  });

  function formatGenreLabel(slug) {
    if (!slug) return '';
    return GENRE_LABELS[slug] || slug.charAt(0).toUpperCase() + slug.slice(1);
  }

  let activeGenreBarType = null;
  let animeFilterOpenMenu = null;
  const animeFilterSearchValues = { genres: '', years: '' };

  function renderGenreBar(tabType, activeGenre = '') {
    const genreBar = document.getElementById('genre-bar');
    if (!genreBar) return;
    const safeType = GENRE_LISTS[tabType] ? tabType : 'all';
    const isAnimeContext = safeType === 'anime';
    const typePrefix = safeType !== 'all' ? `type=${encodeURIComponent(safeType)}&` : '';

    if (activeGenreBarType !== safeType) {
      activeGenreBarType = safeType;
      genreBar.replaceChildren();
      const labelSpan = el('span', 'text-[11px] font-bold text-zinc-400 uppercase tracking-wider shrink-0 mr-1');
      labelSpan.textContent = isAnimeContext ? 'Anime Genres' : 'Genres';
      genreBar.appendChild(labelSpan);

      GENRE_LISTS[safeType].forEach(([slug, label]) => {
        const a = el(
          'a',
          'genre-pill-link glass-pill px-3 py-1 rounded-full text-zinc-300 hover:text-white transition whitespace-nowrap shrink-0',
          { href: `#/?${typePrefix}genre=${slug}`, 'data-genre': slug }
        );
        a.textContent = label;
        genreBar.appendChild(a);
      });
    }

    genreBar.querySelectorAll('.genre-pill-link').forEach((pill) => {
      const slug = pill.dataset.genre;
      const isActive = Boolean(activeGenre) && activeGenre === slug;
      pill.classList.toggle('genre-pill-active', isActive && !isAnimeContext);
      pill.classList.toggle('genre-pill-active-anime', isActive && isAnimeContext);
      if (isActive) {
        pill.setAttribute('aria-current', 'page');
      } else {
        pill.removeAttribute('aria-current');
      }
    });
  }

  const mainEl = document.getElementById('app-main');
  const searchInput = document.getElementById('search-input');
  const searchDropdown = document.getElementById('search-dropdown');
  const searchIcon = document.getElementById('search-icon');
  const searchSpinner = document.getElementById('search-spinner');

  let activeCleanup = null;
  let routeRequestId = 0;
  let lastCatalogType = 'all';
  let lastCatalogPage = 1;
  let lastRenderedRouteName = null;
  let lastRenderedRouteHash = null;
  let catalogReturnState = null;
  let toastTimer = null;
  const PREFERENCE_STORAGE_KEY = 'streamhub_preferences';
  const DEFAULT_PREFERENCES = {
    animeAudio: 'sub',
    preferredServer: 'auto',
    rememberContinueWatching: true,
    showAdultAnime: true,
    includeAnimeExtras: true,
    defaultAnimeSection: 'trending',
    cardDensity: 'comfortable',
    accentColor: 'rose',
    reduceMotion: false,
    seasonalThemesEnabled: true,
    seasonalTheme: 'auto',
  };
  let appPreferences = { ...DEFAULT_PREFERENCES };

  function normalizePreferences(candidate = {}) {
    const prefs = candidate && typeof candidate === 'object' ? candidate : {};
    return {
      animeAudio: prefs.animeAudio === 'dub' ? 'dub' : 'sub',
preferredServer: [
        'auto',
        'vidsrc',
        '2embed',
        'embedmaster',
        'bingeapi',
        'vidlink',
        'framextv',
        'megaplay',
        'beamcube',
        'anipm',
        'zokoanime',
        'vidnest',
        'strmcx',
        'animepahe',
        'anisrc',
        'anixo',
        'vidplus',
      ].includes(prefs.preferredServer)
        ? prefs.preferredServer
        : 'auto',
      rememberContinueWatching: prefs.rememberContinueWatching !== false,
      showAdultAnime: prefs.showAdultAnime !== false,
      includeAnimeExtras: prefs.includeAnimeExtras !== false,
      defaultAnimeSection: ['trending', 'popular', 'topRated'].includes(prefs.defaultAnimeSection)
        ? prefs.defaultAnimeSection
        : 'trending',
      cardDensity: prefs.cardDensity === 'compact' ? 'compact' : 'comfortable',
      accentColor: ['rose', 'violet', 'sky'].includes(prefs.accentColor) ? prefs.accentColor : 'rose',
      reduceMotion: prefs.reduceMotion === true,
      seasonalThemesEnabled: prefs.seasonalThemesEnabled !== false,
      seasonalTheme: ['auto', 'valentine', 'halloween', 'christmas'].includes(prefs.seasonalTheme)
        ? prefs.seasonalTheme
        : 'auto',
    };
  }

  function loadLocalPreferences() {
    let saved = {};
    try {
      saved = JSON.parse(localStorage.getItem(PREFERENCE_STORAGE_KEY) || '{}');
    } catch (err) {
      console.error('Could not read local preferences:', err);
    }
    appPreferences = normalizePreferences({
      ...saved,
      animeAudio: saved.animeAudio || getAnimeAudio(),
    });
    applyAppearancePreferences();
  }

  function applyAppearancePreferences() {
    document.documentElement.dataset.accent = appPreferences.accentColor;
    document.documentElement.dataset.cardDensity = appPreferences.cardDensity;
    document.documentElement.dataset.reduceMotion = String(appPreferences.reduceMotion);
    updateSeasonalThemeAndClock();
  }

  const SEASONAL_THEMES = {
    1: { id: 'valentine', label: 'Valentine’s Month', icon: '❤️' },
    9: { id: 'halloween', label: 'Halloween Month', icon: '🎃' },
    11: { id: 'christmas', label: 'Christmas Month', icon: '🎄' },
  };
  let seasonalClockEl = null;

  function updateSeasonalThemeAndClock() {
    const root = document.documentElement;
    if (!appPreferences.seasonalThemesEnabled) {
      root.removeAttribute('data-season');
      seasonalClockEl?.remove();
      seasonalClockEl = null;
      return;
    }

    const now = new Date();
    const season = appPreferences.seasonalTheme === 'auto'
      ? SEASONAL_THEMES[now.getMonth()]
      : Object.values(SEASONAL_THEMES).find(({ id }) => id === appPreferences.seasonalTheme);
    if (season) root.dataset.season = season.id;
    else root.removeAttribute('data-season');

    if (!seasonalClockEl) {
      seasonalClockEl = document.createElement('div');
      seasonalClockEl.id = 'seasonal-clock-pill';
      seasonalClockEl.className = 'seasonal-clock-pill';
      document.body.appendChild(seasonalClockEl);
    }

    const dateStr = now.toLocaleDateString(undefined, {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
    const timeStr = now.toLocaleTimeString(undefined, {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    seasonalClockEl.textContent = season
      ? `${season.icon} ${season.label} · ${dateStr} · ${timeStr}`
      : `${dateStr} · ${timeStr}`;
  }

  setInterval(updateSeasonalThemeAndClock, 1000);

  async function saveAppPreferences(partial) {
    const next = normalizePreferences({ ...appPreferences, ...partial });
    appPreferences = next;
    try {
      localStorage.setItem(PREFERENCE_STORAGE_KEY, JSON.stringify(next));
      localStorage.setItem('streamhub_anime_audio', next.animeAudio);
    } catch (err) {
      console.error('Could not save local preferences:', err);
      throw err;
    }
    applyAppearancePreferences();
    if (window.streamHub && typeof window.streamHub.savePrefs === 'function') {
      const saved = await window.streamHub.savePrefs(next);
      if (!saved) throw new Error('Desktop preferences could not be saved.');
    }
    return next;
  }

  function shouldShowAnime(item) {
    if (!item) return false;
    if (!appPreferences.showAdultAnime && item.isAdult) return false;
    if (!appPreferences.includeAnimeExtras && ['OVA', 'SPECIAL'].includes(item.format)) return false;
    return true;
  }

function getServerProviderId(server) {
    const source = String(server?.provider || server?.name || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    if (source.includes('vidsrc')) return 'vidsrc';
    if (source.includes('2embed')) return '2embed';
    if (source.includes('embedmaster')) return 'embedmaster';
    if (source.includes('bingeapi')) return 'bingeapi';
    if (source.includes('vidlink')) return 'vidlink';
    if (source.includes('framextv')) return 'framextv';
    if (source.includes('megaplay')) return 'megaplay';
    if (source.includes('beamcube')) return 'beamcube';
    if (source.includes('anipm')) return 'anipm';
    if (source.includes('zokoanime')) return 'zokoanime';
    if (source.includes('vidnest')) return 'vidnest';
    if (source.includes('strmcx')) return 'strmcx';
    if (source.includes('animepahe')) return 'animepahe';
    if (source.includes('anisrc')) return 'anisrc';
    if (source.includes('anixo')) return 'anixo';
    if (source.includes('vidplus')) return 'vidplus';
    return '';
  }

  function getPreferredServerIndex(servers = []) {
    if (appPreferences.preferredServer === 'auto') return 0;
    const index = servers.findIndex((server) => getServerProviderId(server) === appPreferences.preferredServer);
    return index >= 0 ? index : 0;
  }

  // --- AniList Account & Tracking State ---
  const ANILIST_STATUS_OPTIONS = [
    { key: 'CURRENT', label: 'Watching', activeClass: 'active-watching', badgeClass: 'bg-sky-600/90 text-white border-sky-300/40', dotClass: 'bg-sky-400' },
    { key: 'PLANNING', label: 'Planning', activeClass: 'active-planning', badgeClass: 'bg-amber-600/90 text-white border-amber-300/40', dotClass: 'bg-amber-400' },
    { key: 'COMPLETED', label: 'Complete', activeClass: 'active-complete', badgeClass: 'bg-emerald-600/90 text-white border-emerald-300/40', dotClass: 'bg-emerald-400' },
  ];

  const ANILIST_STATUS_BY_KEY = Object.fromEntries(ANILIST_STATUS_OPTIONS.map((o) => [o.key, o]));

  let anilistState = {
    connected: false,
    hasDefaultClientId: false,
    clientId: '',
    user: null,
    counts: { CURRENT: 0, PLANNING: 0, COMPLETED: 0 },
    entries: [],
    syncing: false,
    error: null,
  };
  let openQuickMenuEl = null;

  function closeQuickMenu() {
    if (openQuickMenuEl) {
      openQuickMenuEl.remove();
      openQuickMenuEl = null;
    }
  }

  function normAniTitle(str) {
    return String(str || '')
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function findAniListEntry({ anilistId = null, title = '', originalTitle = '', year = null, mediaType = 'tv' } = {}) {
    if (!anilistState.connected || !Array.isArray(anilistState.entries) || anilistState.entries.length === 0) {
      return null;
    }
    if (anilistId) {
      const byId = anilistState.entries.find((e) => Number(e.anilistId) === Number(anilistId));
      if (byId) return byId;
    }
    const targetTitles = [normAniTitle(title), normAniTitle(originalTitle)].filter(Boolean);
    if (targetTitles.length === 0) return null;

    const wantMovie = mediaType === 'movie';
    let best = null;
    let bestScore = 0;

    for (const entry of anilistState.entries) {
      const entryTitles = [
        normAniTitle(entry.title),
        normAniTitle(entry.titleEnglish),
        normAniTitle(entry.titleRomaji),
        normAniTitle(entry.titleNative),
      ].filter(Boolean);

      let score = 0;
      for (const tt of targetTitles) {
        for (const et of entryTitles) {
          if (et === tt) {
            score = Math.max(score, 100);
          }
        }
      }
      if (score === 0) continue;

      const isMovieFormat = entry.format === 'MOVIE';
      if (wantMovie === isMovieFormat) score += 25;

      const targetYear = year ? Number.parseInt(String(year).slice(0, 4), 10) : null;
      if (targetYear && entry.year) {
        const diff = Math.abs(entry.year - targetYear);
        if (diff === 0) score += 20;
        else if (diff === 1) score += 10;
      }

      if (score > bestScore) {
        bestScore = score;
        best = entry;
      }
    }

    return bestScore >= 100 ? best : null;
  }

  function openAniListModal() {
    const modal = document.getElementById('anilist-modal');
    if (modal) {
      renderAniListModal(anilistState);
      modal.classList.remove('hidden');
    }
  }

  function closeAniListModal() {
    const modal = document.getElementById('anilist-modal');
    if (modal) modal.classList.add('hidden');
  }

  function renderAniListModal(state) {
    const errBanner = document.getElementById('anilist-error-banner');
    const outView = document.getElementById('anilist-logged-out-view');
    const inView = document.getElementById('anilist-logged-in-view');
    const clientIdSection = document.getElementById('anilist-client-id-section');
    const clientIdInput = document.getElementById('anilist-client-id-input');
    const avatarImg = document.getElementById('anilist-user-avatar');
    const avatarFallback = document.getElementById('anilist-user-avatar-fallback');
    const nameEl = document.getElementById('anilist-user-name');
    const statsEl = document.getElementById('anilist-user-stats');
    const countW = document.getElementById('anilist-count-watching');
    const countP = document.getElementById('anilist-count-planning');
    const countC = document.getElementById('anilist-count-completed');
    const syncBtn = document.getElementById('anilist-sync-btn');
    const subtitleEl = document.getElementById('anilist-modal-subtitle');

    if (!outView || !inView) return;

    if (state.error) {
      errBanner.textContent = `⚠️ ${state.error}`;
      errBanner.classList.remove('hidden');
    } else {
      errBanner.classList.add('hidden');
    }

    if (clientIdInput && document.activeElement !== clientIdInput && state.clientId) {
      clientIdInput.value = state.clientId;
    }
    if (clientIdSection) {
      clientIdSection.classList.toggle('hidden', Boolean(state.hasDefaultClientId && !state.clientId));
    }

    if (state.connected && state.user) {
      outView.classList.add('hidden');
      inView.classList.remove('hidden');
      subtitleEl.textContent = `Linked as ${state.user.name}`;
      nameEl.textContent = state.user.name;
      statsEl.textContent = `${state.user.animeCount || 0} anime · ${state.user.episodesWatched || 0} episodes watched`;

      if (state.user.avatar) {
        avatarImg.src = state.user.avatar;
        avatarImg.classList.remove('hidden');
        avatarFallback.classList.add('hidden');
      } else {
        avatarImg.classList.add('hidden');
        avatarFallback.classList.remove('hidden');
      }

      countW.textContent = String(state.counts?.CURRENT || 0);
      countP.textContent = String(state.counts?.PLANNING || 0);
      countC.textContent = String(state.counts?.COMPLETED || 0);
      syncBtn.textContent = state.syncing ? '↻ Syncing...' : '↻ Sync Now';
      syncBtn.disabled = Boolean(state.syncing);
    } else {
      inView.classList.add('hidden');
      outView.classList.remove('hidden');
      subtitleEl.textContent = 'Sync Watching, Planning & Complete anime';
    }
  }

  async function saveAniListStatus({ meta, status, currentEntry, onSaved }) {
    if (!window.streamHub || !window.streamHub.anilistSaveStatus) return null;
    if (!anilistState.connected) {
      openAniListModal();
      showToast({
        icon: 'AL',
        title: 'Sign in with AniList',
        message: 'Connect your AniList account to track Watching, Planning, and Complete titles.',
        duration: 4500,
      });
      return null;
    }

    const label = ANILIST_STATUS_BY_KEY[status]?.label || status;

    // Clicking the already-active status removes it from the list
    if (currentEntry && currentEntry.status === status && currentEntry.entryId) {
      const delRes = await window.streamHub.anilistDeleteEntry(currentEntry.entryId);
      if (delRes && delRes.ok) {
        if (delRes.state) anilistState = delRes.state;
        showToast({
          icon: '🗑️',
          title: 'Removed from AniList',
          message: `"${meta.title}" was removed from ${label}.`,
          duration: 3000,
        });
        if (typeof onSaved === 'function') onSaved(null);
        return null;
      }
      showToast({
        icon: '⚠️',
        title: 'AniList Error',
        message: (delRes && delRes.error) || 'Could not remove entry.',
        duration: 4500,
      });
      return currentEntry;
    }

    const res = await window.streamHub.anilistSaveStatus({
      ...meta,
      status,
    });
    if (res && res.ok) {
      if (res.state) anilistState = res.state;
      showToast({
        icon: '✅',
        title: `AniList: ${label}`,
        message: `"${meta.title}" is now marked as ${label} on your AniList account.`,
        duration: 3500,
      });
      if (typeof onSaved === 'function') onSaved(res.entry || null);
      return res.entry || null;
    }

    showToast({
      icon: '⚠️',
      title: 'Could not save to AniList',
      message: (res && res.error) || 'Please try again.',
      duration: 5000,
    });
    return currentEntry || null;
  }

  function createAniListStatusSelector({ getMeta, initialEntry = null, onChanged = null }) {
    let activeEntry = initialEntry;
    let busy = false;
    const group = el('div', 'anilist-status-group', { role: 'group', 'aria-label': 'AniList tracking status' });
    const buttons = {};

    const syncUi = () => {
      ANILIST_STATUS_OPTIONS.forEach((opt) => {
        const btn = buttons[opt.key];
        const isActive = Boolean(activeEntry && activeEntry.status === opt.key);
        btn.className = `anilist-status-btn ${isActive ? opt.activeClass : ''}`;
        btn.disabled = busy;
        btn.setAttribute('aria-pressed', String(isActive));
        btn.title = isActive
          ? `Marked as ${opt.label} on AniList (click to remove)`
          : `Set as ${opt.label} on AniList`;
      });
    };

    ANILIST_STATUS_OPTIONS.forEach((opt) => {
      const btn = el('button', 'anilist-status-btn', { type: 'button' });
      btn.textContent = opt.label;
      btn.addEventListener('click', async () => {
        if (busy) return;
        if (!anilistState.connected) {
          openAniListModal();
          return;
        }
        busy = true;
        syncUi();
        try {
          activeEntry = await saveAniListStatus({
            meta: getMeta(),
            status: opt.key,
            currentEntry: activeEntry,
            onSaved: onChanged,
          });
        } finally {
          busy = false;
          syncUi();
        }
      });
      buttons[opt.key] = btn;
      group.appendChild(btn);
    });

    syncUi();
    return {
      node: group,
      setEntry(nextEntry) {
        activeEntry = nextEntry;
        syncUi();
      },
    };
  }

  function buildAniListAccountBar(route) {
    const bar = el('div', 'mb-6 glass-card rounded-2xl p-3.5 sm:p-4 border border-sky-500/20 flex flex-wrap items-center justify-between gap-3');

    if (anilistState.connected && anilistState.user) {
      const left = el('div', 'flex items-center gap-3 min-w-0');
      if (anilistState.user.avatar) {
        left.appendChild(el('img', 'w-9 h-9 rounded-xl object-cover border border-sky-400/40 shrink-0', {
          src: anilistState.user.avatar,
          alt: anilistState.user.name,
        }));
      } else {
        const fb = el('div', 'w-9 h-9 rounded-xl bg-sky-500/20 border border-sky-400/40 flex items-center justify-center text-xs font-black text-sky-300 shrink-0');
        fb.textContent = 'AL';
        left.appendChild(fb);
      }

      const info = el('div', 'min-w-0');
      const nameRow = el('div', 'flex items-center gap-2');
      const nameP = el('p', 'text-xs sm:text-sm font-bold text-white truncate');
      nameP.textContent = anilistState.user.name;
      const badge = el('span', 'px-1.5 py-0.5 rounded text-[9px] font-black uppercase tracking-wider bg-sky-500/20 text-sky-300 border border-sky-400/30 shrink-0');
      badge.textContent = 'AniList Linked';
      nameRow.append(nameP, badge);
      const subP = el('p', 'text-[11px] text-zinc-400 truncate');
      subP.textContent = anilistState.syncing
        ? 'Syncing your anime lists...'
        : 'Click any status below to view or manage your list';
      info.append(nameRow, subP);
      left.appendChild(info);

      const right = el('div', 'flex flex-wrap items-center gap-2');
      ANILIST_STATUS_OPTIONS.forEach((opt) => {
        const isCurrentFilter = route.subtype === 'mylist' && route.liststatus === opt.key;
        const count = anilistState.counts?.[opt.key] || 0;
        const pill = el(
          'a',
          `inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[11px] font-bold transition border ${
            isCurrentFilter
              ? opt.badgeClass
              : 'glass-pill text-zinc-300 hover:text-white border-white/10'
          }`,
          { href: `#/?type=anime&subtype=mylist&liststatus=${opt.key}` }
        );
        const dot = el('span', `w-1.5 h-1.5 rounded-full ${isCurrentFilter ? 'bg-white' : opt.dotClass}`);
        pill.append(dot, document.createTextNode(`${opt.label} (${count})`));
        right.appendChild(pill);
      });

      const acctBtn = el('button', 'px-3 py-1.5 rounded-xl glass-pill text-[11px] font-bold text-sky-300 hover:text-white border border-sky-400/30 transition', { type: 'button' });
      acctBtn.textContent = 'Account';
      acctBtn.addEventListener('click', openAniListModal);
      right.appendChild(acctBtn);

      bar.append(left, right);
    } else {
      const left = el('div', 'flex items-center gap-3 min-w-0');
      const logo = el('div', 'w-9 h-9 rounded-xl bg-sky-500/20 border border-sky-400/40 flex items-center justify-center text-xs font-black text-sky-300 shrink-0');
      logo.textContent = 'AL';
      const info = el('div', 'min-w-0');
      const t = el('p', 'text-xs sm:text-sm font-bold text-white');
      t.textContent = 'Sync your Anime with AniList';
      const s = el('p', 'text-[11px] text-zinc-400');
      s.textContent = 'Sign in to mark anime movies & TV series as Watching, Planning, or Complete.';
      info.append(t, s);
      left.append(logo, info);

      const btn = el('button', 'px-4 py-2 rounded-xl bg-gradient-to-r from-sky-500 to-blue-600 hover:from-sky-400 hover:to-blue-500 text-white font-bold text-xs shadow-sm transition active:scale-95 shrink-0', { type: 'button' });
      btn.textContent = 'Login with AniList';
      btn.addEventListener('click', openAniListModal);

      bar.append(left, btn);
    }

    return bar;
  }

  function createAnimeCardOptions(item, mediaType, extraOpts = {}) {
    const title = item.title || item.name || 'Untitled';
    const originalTitle = item.titleRomaji || item.original_title || item.original_name || '';
    const rawDate = item.release_date || item.first_air_date || '';
    const year = rawDate ? rawDate.slice(0, 4) : '';
    const anilistId = item.anilistId || item.id;
    const matched = findAniListEntry({ anilistId, title, originalTitle, year, mediaType });
    const statusMeta = matched ? ANILIST_STATUS_BY_KEY[matched.status] : null;

    const triggerWrap = el('div', 'mt-2 relative');
    const triggerBtn = el(
      'button',
      `w-full px-2.5 py-1.5 rounded-xl text-[10px] font-extrabold uppercase tracking-wider border transition flex items-center justify-center gap-1.5 ${
        statusMeta
          ? statusMeta.badgeClass
          : 'bg-zinc-900/90 hover:bg-sky-500/20 text-zinc-300 hover:text-sky-200 border-white/10 hover:border-sky-400/40'
      }`,
      { type: 'button' }
    );

    const refreshTrigger = (entry) => {
      const m = entry ? ANILIST_STATUS_BY_KEY[entry.status] : null;
      triggerBtn.className = `w-full px-2.5 py-1.5 rounded-xl text-[10px] font-extrabold uppercase tracking-wider border transition flex items-center justify-center gap-1.5 ${
        m
          ? m.badgeClass
          : 'bg-zinc-900/90 hover:bg-sky-500/20 text-zinc-300 hover:text-sky-200 border-white/10 hover:border-sky-400/40'
      }`;
      triggerBtn.replaceChildren();
      if (m) {
        triggerBtn.append(el('span', 'w-1.5 h-1.5 rounded-full bg-white'), document.createTextNode(`${m.label} ▾`));
      } else {
        triggerBtn.textContent = '+ AniList ▾';
      }
    };

    let currentEntry = matched;
    refreshTrigger(currentEntry);

    triggerBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();

      if (!anilistState.connected) {
        openAniListModal();
        return;
      }

      if (openQuickMenuEl && openQuickMenuEl.parentElement === triggerWrap) {
        closeQuickMenu();
        return;
      }
      closeQuickMenu();

      const menu = el('div', 'anilist-quick-menu absolute left-0 right-0 bottom-full mb-1.5 rounded-xl p-1.5 z-40 flex flex-col gap-1');
      ANILIST_STATUS_OPTIONS.forEach((opt) => {
        const isCurrent = Boolean(currentEntry && currentEntry.status === opt.key);
        const optBtn = el(
          'button',
          `w-full px-2.5 py-1.5 rounded-lg text-[11px] font-bold text-left flex items-center justify-between transition ${
            isCurrent ? opt.badgeClass : 'text-zinc-200 hover:bg-white/10'
          }`,
          { type: 'button' }
        );
        const leftPart = el('span', 'flex items-center gap-2');
        leftPart.append(el('span', `w-2 h-2 rounded-full ${isCurrent ? 'bg-white' : opt.dotClass}`), document.createTextNode(opt.label));
        optBtn.appendChild(leftPart);
        if (isCurrent) {
          const check = el('span', 'text-[10px]');
          check.textContent = '✓';
          optBtn.appendChild(check);
        }

        optBtn.addEventListener('click', async (ev) => {
          ev.preventDefault();
          ev.stopPropagation();
          closeQuickMenu();
          triggerBtn.textContent = 'Saving...';
          triggerBtn.disabled = true;
          try {
            currentEntry = await saveAniListStatus({
              meta: {
                tmdbId: item.id,
                mediaType,
                title,
                originalTitle,
                year,
                anilistId: currentEntry?.anilistId || anilistId,
                season: 1,
                episode: 1,
              },
              status: opt.key,
              currentEntry,
            });
          } finally {
            triggerBtn.disabled = false;
            refreshTrigger(currentEntry);
          }
        });
        menu.appendChild(optBtn);
      });

      triggerWrap.appendChild(menu);
      openQuickMenuEl = menu;
    });

    triggerWrap.appendChild(triggerBtn);

    return {
      forcedType: mediaType,
      isAnime: true,
      posterUrl: item.coverImage || undefined,
      statusBadge: statusMeta ? { label: statusMeta.label, className: statusMeta.badgeClass } : null,
      footerNode: triggerWrap,
      ...extraOpts,
    };
  }

  function renderMyAniListSection(container, route) {
    const activeStatus = ['CURRENT', 'PLANNING', 'COMPLETED'].includes(route.liststatus)
      ? route.liststatus
      : 'CURRENT';

    if (!anilistState.connected) {
      const box = el('div', 'text-center py-16 glass-card rounded-3xl border border-sky-500/20 p-8 max-w-xl mx-auto shadow-glass');
      box.innerHTML = '<div class="w-16 h-16 rounded-2xl bg-sky-500/20 border border-sky-400/40 flex items-center justify-center mx-auto mb-4 font-display font-black text-2xl text-sky-300">AL</div>';
      const h2 = el('h2', 'text-xl font-display font-bold text-white mb-2');
      h2.textContent = 'Connect Your AniList Account';
      const p = el('p', 'text-xs text-zinc-400 leading-relaxed max-w-md mx-auto mb-6');
      p.textContent = 'Sign in with AniList to view and manage your Watching, Planning, and Complete anime movies and TV series directly in StreamHUB.';
      const btn = el('button', 'px-6 py-3 rounded-2xl bg-gradient-to-r from-sky-500 to-blue-600 hover:from-sky-400 hover:to-blue-500 text-white font-bold text-xs uppercase tracking-wider shadow-lg transition', { type: 'button' });
      btn.textContent = 'Login with AniList';
      btn.addEventListener('click', openAniListModal);
      box.append(h2, p, btn);
      container.appendChild(box);
      return;
    }

    const activeMeta = ANILIST_STATUS_BY_KEY[activeStatus];
    const items = (anilistState.entries || []).filter((e) => e.status === activeStatus);

    const header = el('div', 'mb-5 flex flex-wrap items-center justify-between gap-3');
    header.appendChild(
      createSectionHeading(
        `My AniList — ${activeMeta.label}`,
        `${items.length} anime ${items.length === 1 ? 'title' : 'titles'} synced from ${anilistState.user?.name || 'your account'}.`
      )
    );
    container.appendChild(header);

    if (items.length === 0) {
      const empty = el('div', 'text-center py-14 glass-card rounded-2xl border border-white/10 p-6');
      const p = el('p', 'text-zinc-200 font-bold text-sm mb-1');
      p.textContent = `No anime in ${activeMeta.label} yet`;
      const p2 = el('p', 'text-zinc-400 text-xs max-w-sm mx-auto mb-5');
      p2.textContent = 'Browse Anime Hub and pick Watching, Planning, or Complete on any movie or TV series.';
      const back = el('a', 'inline-block px-5 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-bold transition', { href: '#/?type=anime' });
      back.textContent = 'Browse Anime Hub';
      empty.append(p, p2, back);
      container.appendChild(empty);
      return;
    }

    const grid = el('div', 'media-grid');
    items.forEach((entry) => {
      const isMovie = entry.format === 'MOVIE';
      const subtitle = isMovie
        ? `${entry.year ? `${entry.year} • ` : ''}Anime Movie`
        : `${entry.progress ? `EP ${entry.progress}${entry.episodes ? ` / ${entry.episodes}` : ''}` : (entry.episodes ? `${entry.episodes} eps` : 'Anime Series')}`;

      const selector = createAniListStatusSelector({
        initialEntry: entry,
        getMeta: () => ({
          anilistId: entry.anilistId,
          mediaType: isMovie ? 'movie' : 'tv',
          title: entry.title,
          originalTitle: entry.titleRomaji,
          year: entry.year,
          totalEpisodes: entry.episodes,
        }),
        onChanged: () => {
          if (parseRoute().subtype === 'mylist') {
            handleRouteChange();
          }
        },
      });
      selector.node.className = 'anilist-status-group w-full justify-between mt-2';
      selector.node.querySelectorAll('button').forEach((b) => {
        b.style.padding = '0.32rem 0.35rem';
        b.style.fontSize = '0.62rem';
        b.style.flex = '1';
      });

      const fakeItem = {
        id: entry.anilistId,
        title: entry.title,
        media_type: isMovie ? 'movie' : 'tv',
        vote_average: entry.averageScore,
        is_anime: true,
      };

      grid.appendChild(
        createMediaCard(fakeItem, {
          forcedType: isMovie ? 'movie' : 'tv',
          isAnime: true,
          posterUrl: entry.coverImage,
          subtitleOverride: subtitle,
          statusBadge: { label: activeMeta.label, className: activeMeta.badgeClass },
          footerNode: selector.node,
          onClick: () => {
            const episodeQuery = !isMovie && entry.progress > 0 ? `?episode=${Math.min(entry.progress, entry.episodes || entry.progress)}` : '';
            window.location.hash = `#/watch/anime/${encodeURIComponent(entry.anilistId)}${episodeQuery}`;
          },
        })
      );
    });
    container.appendChild(grid);
  }

  // --- Anime Audio Preference (SUB / DUB) ---
  function getAnimeAudio() {
    try {
      const val = localStorage.getItem('streamhub_anime_audio');
      return val === 'dub' ? 'dub' : 'sub';
    } catch {
      return 'sub';
    }
  }

  function setAnimeAudio(mode) {
    const safeMode = mode === 'dub' ? 'dub' : 'sub';
    saveAppPreferences({ animeAudio: safeMode }).catch((err) => {
      console.error('Could not save anime audio preference:', err);
    });
    return safeMode;
  }

  // --- Toast Notification Helper ---
  function hideToast() {
    const toast = document.getElementById('app-toast');
    if (toast) toast.classList.add('hidden');
    if (toastTimer) {
      clearTimeout(toastTimer);
      toastTimer = null;
    }
  }

  function showToast({ icon = '🚀', title = '', message = '', actions = [], duration = 7000 }) {
    const toast = document.getElementById('app-toast');
    const iconEl = document.getElementById('app-toast-icon');
    const titleEl = document.getElementById('app-toast-title');
    const msgEl = document.getElementById('app-toast-message');
    const actionsEl = document.getElementById('app-toast-actions');
    if (!toast || !iconEl || !titleEl || !msgEl || !actionsEl) return;

    if (toastTimer) {
      clearTimeout(toastTimer);
      toastTimer = null;
    }

    iconEl.textContent = icon;
    titleEl.textContent = title;
    msgEl.textContent = message;
    actionsEl.replaceChildren();

    if (Array.isArray(actions) && actions.length > 0) {
      actions.forEach((act) => {
        const btn = el(
          'button',
          act.primary
            ? 'px-3 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-[11px] font-bold transition'
            : 'px-3 py-1.5 rounded-lg glass-pill text-zinc-300 hover:text-white text-[11px] font-semibold transition',
          { type: 'button' }
        );
        btn.textContent = act.label;
        btn.addEventListener('click', () => {
          if (act.closeOnClick !== false) hideToast();
          if (typeof act.onClick === 'function') act.onClick();
        });
        actionsEl.appendChild(btn);
      });
      actionsEl.classList.remove('hidden');
    } else {
      actionsEl.classList.add('hidden');
    }

    toast.classList.remove('hidden');
    if (duration > 0) {
      toastTimer = setTimeout(hideToast, duration);
    }
  }

  // --- Persistent Library Storage (localStorage + Electron userData sync) ---
  function readLocalArray(key) {
    try {
      const parsed = JSON.parse(localStorage.getItem(key) || '[]');
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  function writeLocalArray(key, list) {
    localStorage.setItem(key, JSON.stringify(list));
    if (window.streamHub && typeof window.streamHub.saveLibrary === 'function') {
      const payload = key === 'streamhub_watchlist'
        ? { watchlist: list }
        : { continueWatching: list };
      window.streamHub.saveLibrary(payload);
    }
  }

  async function hydrateLibraryFromDesktop() {
    if (!window.streamHub || typeof window.streamHub.getLibrary !== 'function') return;
    try {
      const saved = await window.streamHub.getLibrary();
      if (Array.isArray(saved.watchlist) && saved.watchlist.length > 0 && readLocalArray('streamhub_watchlist').length === 0) {
        localStorage.setItem('streamhub_watchlist', JSON.stringify(saved.watchlist));
      }
      if (Array.isArray(saved.continueWatching) && saved.continueWatching.length > 0 && readLocalArray('streamhub_continue_watching').length === 0) {
        localStorage.setItem('streamhub_continue_watching', JSON.stringify(saved.continueWatching));
      }
      if (typeof window.streamHub.getPrefs === 'function') {
        const prefs = await window.streamHub.getPrefs();
        if (prefs) {
          let localPrefs = {};
          try {
            localPrefs = JSON.parse(localStorage.getItem(PREFERENCE_STORAGE_KEY) || '{}');
          } catch (err) {
            console.error('Could not read local preferences:', err);
          }
          appPreferences = normalizePreferences({ ...prefs, ...localPrefs });
          localStorage.setItem(PREFERENCE_STORAGE_KEY, JSON.stringify(appPreferences));
          localStorage.setItem('streamhub_anime_audio', appPreferences.animeAudio);
          applyAppearancePreferences();
        }
      }
    } catch (err) {
      console.error('Could not hydrate library:', err);
    }
    updateWatchlistCounter();
  }

  function updateWatchlistCounter() {
    const list = readLocalArray('streamhub_watchlist');
    const badge = document.getElementById('nav-watchlist-count');
    if (badge) {
      badge.textContent = String(list.length);
      badge.classList.toggle('hidden', list.length === 0);
    }
  }

  // --- Hash Router Parsing ---
  function parseRoute() {
    const rawHash = window.location.hash || '#/';
    const hashBody = rawHash.startsWith('#') ? rawHash.slice(1) : rawHash;
    const [rawPath, rawQuery = ''] = hashBody.split('?');
    const path = rawPath || '/';
    const params = new URLSearchParams(rawQuery);

    const animeWatchMatch = path.match(/^\/watch\/anime\/(\d+)\/?$/);
    if (animeWatchMatch) {
      return {
        name: 'watch',
        mediaType: 'anime',
        anilistId: animeWatchMatch[1],
        episode: Math.max(1, Number.parseInt(params.get('episode') || '1', 10) || 1),
      };
    }

    const watchMatch = path.match(/^\/watch\/(movie|tv)\/(\d+)\/?$/);
    if (watchMatch) {
      return {
        name: 'watch',
        mediaType: watchMatch[1],
        tmdbId: watchMatch[2],
        season: Math.max(1, Number.parseInt(params.get('season') || '1', 10) || 1),
        episode: Math.max(1, Number.parseInt(params.get('episode') || '1', 10) || 1),
      };
    }

    const actorMatch = path.match(/^\/actor\/(\d+)\/?$/);
    if (actorMatch) {
      return { name: 'actor', personId: actorMatch[1] };
    }

    if (path === '/watchlist' || path === '/watchlist/') {
      return { name: 'watchlist' };
    }

    if (path === '/calendar' || path === '/calendar/') {
      const filter = (params.get('filter') || 'all').toLowerCase();
      return {
        name: 'calendar',
        filter: ['all', 'tv', 'movie'].includes(filter) ? filter : 'all',
        mine: params.get('mine') === '1',
        day: (params.get('day') || 'all').trim(),
      };
    }

    const subtype = (params.get('subtype') || 'all').toLowerCase();
    const liststatusRaw = (params.get('liststatus') || 'CURRENT').toUpperCase();
    const validAnimeGenres = new Set(ANIME_FILTER_GENRES.map(([slug]) => slug));
    const genres = [...new Set((params.get('genres') || '')
      .split(',')
      .map((value) => value.trim().toLowerCase())
      .filter((value) => validAnimeGenres.has(value)))];
    const years = [...new Set((params.get('years') || '')
      .split(',')
      .map((value) => Number.parseInt(value, 10))
      .filter((value) => Number.isInteger(value) && value >= 1900 && value <= 2100))];
    const requestedSort = params.get('sort') || 'popularity';
    const validSort = ANIME_SORT_OPTIONS.some(([key]) => key === requestedSort);
    return {
      name: 'home',
      query: (params.get('q') || '').trim(),
      genre: (params.get('genre') || '').toLowerCase(),
      type: (params.get('type') || 'all').toLowerCase(),
      subtype: ['all', 'tv', 'movie', 'mylist'].includes(subtype) ? subtype : 'all',
      genres,
      years,
      sort: validSort ? requestedSort : 'popularity',
      sortExplicit: params.has('sort') && validSort,
      liststatus: ['CURRENT', 'PLANNING', 'COMPLETED'].includes(liststatusRaw) ? liststatusRaw : 'CURRENT',
    };
  }

  function getAnimeFilterQuery(route) {
    const params = new URLSearchParams();
    if (route.genre) params.set('genre', route.genre);
    if (route.genres?.length) params.set('genres', route.genres.join(','));
    if (route.years?.length) params.set('years', route.years.join(','));
    if (route.sortExplicit || (route.sort && route.sort !== 'popularity')) params.set('sort', route.sort);
    return params.toString();
  }

  function buildAnimeCatalogUrl(route, page = 1) {
    const params = new URLSearchParams({
      page: String(page),
      subtype: route.subtype || 'all',
    });
    const filterQuery = getAnimeFilterQuery(route);
    new URLSearchParams(filterQuery).forEach((value, key) => params.set(key, value));
    return `/api/anime/catalog?${params.toString()}`;
  }

  if ('scrollRestoration' in window.history) {
    window.history.scrollRestoration = 'manual';
  }

  document.addEventListener('click', (event) => {
    const target = event.target instanceof Element ? event.target : null;
    const watchLink = target?.closest('a[href^="#/watch/"]');
    if (!watchLink || parseRoute().name !== 'home') return;
    catalogReturnState = {
      catalogHash: window.location.hash || '#/',
      scrollY: window.scrollY,
      page: lastCatalogPage,
      watchHash: watchLink.getAttribute('href'),
    };
  }, true);

  function createAnimeMultiFilter({ label, key, options, selected, onChange }) {
    const wrapper = el('div', 'relative min-w-0');
    const fieldLabel = el('label', 'mb-1.5 block text-[10px] font-bold uppercase tracking-wider text-zinc-400');
    fieldLabel.textContent = label;

    const trigger = el(
      'button',
      'w-full flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-zinc-900/80 px-3 py-2.5 text-left text-xs font-semibold text-zinc-100 transition hover:border-violet-400/40 focus:outline-none focus:ring-2 focus:ring-violet-500/50',
      { type: 'button', 'aria-expanded': 'false' }
    );
    const triggerText = el('span', 'truncate');
    triggerText.textContent = selected.length ? `${selected.length} selected` : `Select ${label.toLowerCase()}`;
    const chevron = el('span', 'text-zinc-400');
    chevron.textContent = '⌄';
    trigger.append(triggerText, chevron);

    const panel = el(
      'div',
      `absolute left-0 top-full z-50 mt-2 w-full min-w-[230px] rounded-xl border border-white/10 bg-zinc-950 p-2 shadow-2xl ${animeFilterOpenMenu === key ? '' : 'hidden'}`,
      { id: `anime-filter-${key}-menu` }
    );
    trigger.setAttribute('aria-controls', panel.id);
    trigger.setAttribute('aria-expanded', animeFilterOpenMenu === key ? 'true' : 'false');

    const search = el('input', 'mb-2 w-full rounded-lg border border-white/10 bg-zinc-900 px-3 py-2 text-xs text-white placeholder-zinc-500 focus:outline-none focus:ring-2 focus:ring-violet-500/50', {
      type: 'search',
      placeholder: `Search ${label.toLowerCase()}`,
      'aria-label': `Search ${label.toLowerCase()}`,
    });
    search.value = animeFilterSearchValues[key] || '';
    const list = el('div', 'max-h-56 overflow-y-auto');
    list.setAttribute('role', 'group');
    list.setAttribute('aria-label', label);

    options.forEach(([value, optionLabel]) => {
      const row = el('label', 'flex cursor-pointer items-center justify-between gap-3 rounded-lg px-2.5 py-2 text-xs text-zinc-200 transition hover:bg-white/5');
      const name = el('span', 'truncate');
      name.textContent = optionLabel;
      const checkbox = el('input', 'h-4 w-4 shrink-0 accent-violet-500', {
        type: 'checkbox',
        value,
        checked: selected.includes(String(value)) ? 'checked' : undefined,
      });
      checkbox.addEventListener('change', () => {
        const nextSelected = [...list.querySelectorAll('input:checked')].map((input) => input.value);
        onChange(nextSelected);
      });
      row.append(name, checkbox);
      const searchText = `${optionLabel} ${value}`.toLowerCase();
      row.dataset.searchText = searchText;
      list.appendChild(row);
    });

    search.addEventListener('input', () => {
      animeFilterSearchValues[key] = search.value;
      const query = search.value.trim().toLowerCase();
      list.querySelectorAll('label').forEach((row) => {
        row.classList.toggle('hidden', !row.dataset.searchText.includes(query));
      });
    });
    search.dispatchEvent(new Event('input'));

    const clearButton = el('button', 'mt-2 w-full rounded-lg border border-white/10 px-2.5 py-2 text-left text-[11px] font-semibold text-zinc-400 transition hover:bg-white/5 hover:text-white', {
      type: 'button',
    });
    clearButton.textContent = `Clear ${label.toLowerCase()}`;
    clearButton.addEventListener('click', () => onChange([]));
    panel.append(search, list, clearButton);

    trigger.addEventListener('click', () => {
      animeFilterOpenMenu = animeFilterOpenMenu === key ? null : key;
      const isOpen = animeFilterOpenMenu === key;
      document.querySelectorAll('[id^="anime-filter-"][id$="-menu"]').forEach((menu) => {
        const open = isOpen && menu === panel;
        menu.classList.toggle('hidden', !open);
        const controlledTrigger = document.querySelector(`[aria-controls="${menu.id}"]`);
        controlledTrigger?.setAttribute('aria-expanded', String(open));
      });
    });

    wrapper.append(fieldLabel, trigger, panel);
    return wrapper;
  }

  document.addEventListener('click', (event) => {
    if (!animeFilterOpenMenu || event.target.closest('#anime-filter-panel')) return;
    animeFilterOpenMenu = null;
    document.querySelectorAll('[id^="anime-filter-"][id$="-menu"]').forEach((menu) => {
      menu.classList.add('hidden');
      document.querySelector(`[aria-controls="${menu.id}"]`)?.setAttribute('aria-expanded', 'false');
    });
  });

  function updateHeaderHighlight(route) {
    if (route.name === 'home') {
      lastCatalogType = route.type || 'all';
    }

    document.querySelectorAll('.nav-type-link').forEach((link) => {
      const navKey = link.dataset.nav;
      const isAnimeLink = navKey === 'anime';
      const isCalendarLink = navKey === 'calendar';
      const isActive = isCalendarLink
        ? route.name === 'calendar'
        : route.name === 'home' &&
          !route.query &&
          (route.type === 'all'
            ? !route.genre && navKey === 'all'
            : navKey === route.type);

      link.classList.toggle('bg-rose-500/15', isActive && !isAnimeLink && !isCalendarLink);
      link.classList.toggle('border-rose-400/30', isActive && !isAnimeLink && !isCalendarLink);
      link.classList.toggle('bg-violet-500/20', isActive && isAnimeLink);
      link.classList.toggle('border-violet-400/40', isActive && isAnimeLink);
      link.classList.toggle('bg-sky-500/20', isActive && isCalendarLink);
      link.classList.toggle('border-sky-400/40', isActive && isCalendarLink);
      link.classList.toggle('text-violet-100', isActive && isAnimeLink);
      link.classList.toggle('text-sky-100', isActive && isCalendarLink);
      link.classList.toggle('text-white', isActive && !isAnimeLink && !isCalendarLink);
      link.classList.toggle('text-violet-300', !isActive && isAnimeLink);
      link.classList.toggle('text-sky-300', !isActive && isCalendarLink);
      link.classList.toggle('text-zinc-300', !isActive && !isAnimeLink && !isCalendarLink);
      if (isActive) {
        link.setAttribute('aria-current', 'page');
      } else {
        link.removeAttribute('aria-current');
      }
    });

    const currentType = route.name === 'calendar'
      ? 'anime'
      : route.name === 'home'
        ? route.type
        : lastCatalogType || 'all';
    renderGenreBar(currentType, route.name === 'home' ? route.genre : '');

    if (searchInput && route.name === 'home') {
      searchInput.value = route.query || '';
    }
  }

  // --- Home / Search / Genre / Anime View ---
  async function renderHomeView(route, reqId, restorePageCount = 1, restoreScrollY = null) {
    lastCatalogPage = 1;
    const isAnimeTab = route.type === 'anime';
    mainEl.replaceChildren(createLoadingState(isAnimeTab ? 'Loading anime catalog...' : 'Loading catalog...'));

    const res = isAnimeTab && route.subtype === 'mylist'
      ? null
      : isAnimeTab
        ? route.query
          ? await fetch(`/api/anime/search?q=${encodeURIComponent(route.query)}&subtype=${encodeURIComponent(route.subtype || 'all')}&genre=${encodeURIComponent(route.genre)}`)
          : await fetch(buildAnimeCatalogUrl(route, 1))
        : route.query && route.type === 'all'
          ? await fetch(`/api/search?q=${encodeURIComponent(route.query)}&type=all&limit=60`)
          : await fetch(
            `/api/home?q=${encodeURIComponent(route.query)}&genre=${encodeURIComponent(route.genre)}&type=${encodeURIComponent(route.type)}&subtype=${encodeURIComponent(route.subtype || 'all')}&page=1`
          );
    if (res && !res.ok) {
      const errorData = await res.json();
      throw new Error(errorData.error || 'Could not load catalog data');
    }
    const data = res ? await res.json() : {};
    if (reqId !== routeRequestId) return;
    const animeFilteredView = isAnimeTab &&
      route.subtype !== 'mylist' &&
      !route.query &&
      Boolean(route.genre || route.genres?.length || route.years?.length || route.sortExplicit || (route.sort && route.sort !== 'popularity'));

    const container = el('div', 'animate-fade-in');

    if (data.mode === 'search') {
      const header = el('div', 'mb-6 flex items-center justify-between flex-wrap gap-3');
      const h2 = el('h2', 'text-xl sm:text-2xl font-display font-bold text-white flex items-center gap-2.5');
      h2.append(el('span', `w-1.5 h-6 ${isAnimeTab ? 'bg-violet-500' : 'bg-rose-500'} rounded-full shadow-glow-sm`), document.createTextNode(`Search Results for "${data.query}"`));
      header.appendChild(h2);
      if (isAnimeTab) {
        const catalogNotice = el('p', 'w-full text-[10px] text-zinc-500');
        catalogNotice.textContent = 'Anime catalog data: cedya77/anime-offline-database and manami-project (ODbL/DbCL). Artwork and playback require internet.';
        header.appendChild(catalogNotice);
      }

      const results = (data.searchResults || data.results || [])
        .filter((item) => item.poster_path && (!item.is_anime || shouldShowAnime(item)));
      if (results.length > 0) {
        const countBadge = el('span', 'text-xs font-semibold text-zinc-400 bg-zinc-900/80 px-3 py-1 rounded-full border border-white/5');
        countBadge.textContent = `${results.length} titles found`;
        header.appendChild(countBadge);
        container.appendChild(header);

        const grid = el('div', 'media-grid');
        results.forEach((item) => {
          if (isAnimeTab || item.is_anime) {
            const mt = item.media_type === 'movie' ? 'movie' : 'tv';
            grid.appendChild(createMediaCard(item, createAnimeCardOptions(item, mt)));
          } else {
            grid.appendChild(createMediaCard(item, { isAnime: false }));
          }
        });
        container.appendChild(grid);
      } else {
        container.appendChild(header);
        const empty = el('div', 'text-center py-16 glass-card rounded-2xl border border-white/5 p-6');
        empty.innerHTML = '<div class="text-4xl mb-3">🔍</div>';
        const p1 = el('p', 'text-zinc-200 font-semibold text-base mb-1');
        p1.textContent = 'No titles found';
        const p2 = el('p', 'text-zinc-400 text-xs max-w-sm mx-auto');
        p2.textContent = `We couldn't find any ${isAnimeTab ? 'anime' : 'movies, TV series, or anime'} matching "${data.query}".`;
        const back = el('a', 'inline-block mt-5 px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 font-bold text-xs text-white transition shadow-glow-sm', { href: isAnimeTab ? '#/?type=anime' : '#/' });
        back.textContent = isAnimeTab ? 'Back to Anime' : 'Back to Explore';
        empty.append(p1, p2, back);
        container.appendChild(empty);
      }

      mainEl.replaceChildren(container);
      return;
    }

    // Dedicated Anime Sub-navigation bar (All / Anime Series / Anime Movies / My AniList)
    if (isAnimeTab) {
      const animeHeaderBar = el('div', 'mb-4 flex flex-wrap items-center justify-between gap-3');
      const titleWrap = el('div', 'flex items-center gap-2.5');
      const accentBar = el('span', 'w-1.5 h-7 bg-violet-500 rounded-full');
      const h1 = el('h1', 'text-2xl sm:text-3xl font-display font-black text-white tracking-tight');
      h1.textContent = route.subtype === 'mylist'
        ? 'My AniList'
        : route.genre
          ? `${formatGenreLabel(route.genre)} Anime`
          : 'Anime Hub';
      const subBadge = el('span', 'px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider bg-violet-500/20 text-violet-300 border border-violet-400/35');
      subBadge.textContent = 'SUB & DUB';
      titleWrap.append(accentBar, h1, subBadge);

      const filterPills = el('div', 'flex items-center gap-1.5 bg-zinc-900/80 p-1 rounded-xl border border-white/10 overflow-x-auto no-scrollbar');
      const filterQuery = getAnimeFilterQuery(route);
      const tabs = [
        ['all', 'All Anime'],
        ['tv', 'Anime Series'],
        ['movie', 'Anime Movies'],
        ['mylist', 'My AniList'],
      ];
      tabs.forEach(([key, label]) => {
        const active = (route.subtype || 'all') === key;
        const href = key === 'mylist'
          ? `#/?type=anime&subtype=mylist&liststatus=${encodeURIComponent(route.liststatus || 'CURRENT')}`
          : `#/?type=anime${key !== 'all' ? `&subtype=${key}` : ''}${filterQuery ? `&${filterQuery}` : ''}`;
        const a = el(
          'a',
          `px-3 py-1.5 rounded-lg text-xs font-bold transition whitespace-nowrap ${
            active
              ? key === 'mylist'
                ? 'bg-gradient-to-r from-sky-500 to-blue-600 text-white shadow-sm'
                : 'bg-gradient-to-r from-violet-600 to-indigo-600 text-white shadow-sm'
              : 'text-zinc-400 hover:text-white hover:bg-white/5'
          }`,
          { href }
        );
        a.textContent = label;
        filterPills.appendChild(a);
      });

      const calLink = el(
        'a',
        'px-3 py-1.5 rounded-lg text-xs font-bold transition whitespace-nowrap text-sky-300 hover:text-white hover:bg-sky-500/20',
        { href: '#/calendar' }
      );
      calLink.textContent = 'Calendar';
      filterPills.appendChild(calLink);

      animeHeaderBar.append(titleWrap, filterPills);
      container.appendChild(animeHeaderBar);

      if (route.subtype !== 'mylist' && !route.query) {
        const selectedGenres = [...new Set([...(route.genres || []), ...(route.genre ? [route.genre] : [])])];
        const selectedYears = (route.years || []).map(String);
        const filterPanel = el('section', 'mb-5 rounded-2xl border border-violet-400/20 bg-zinc-900/45 p-3.5 sm:p-4');
        filterPanel.id = 'anime-filter-panel';
        const filterPanelHeader = el('div', 'mb-3 flex flex-wrap items-center justify-between gap-2');
        const filterPanelTitle = el('div');
        const filterTitle = el('h2', 'text-xs font-bold text-white');
        filterTitle.textContent = 'Find anime';
        const filterDescription = el('p', 'mt-0.5 text-[10px] text-zinc-500');
        filterDescription.textContent = 'Filter the catalog by genre, year, and ranking.';
        filterPanelTitle.append(filterTitle, filterDescription);
        const resetFilters = el('button', 'rounded-lg px-2.5 py-1.5 text-[11px] font-semibold text-violet-300 transition hover:bg-violet-500/10 hover:text-white', {
          type: 'button',
        });
        resetFilters.textContent = 'Reset filters';
        resetFilters.addEventListener('click', () => {
          animeFilterOpenMenu = null;
          animeFilterSearchValues.genres = '';
          animeFilterSearchValues.years = '';
          const params = new URLSearchParams({ type: 'anime' });
          if (route.subtype && route.subtype !== 'all') params.set('subtype', route.subtype);
          window.location.hash = `#/?${params.toString()}`;
        });
        filterPanelHeader.append(filterPanelTitle, resetFilters);

        const applyAnimeFilters = (next = {}) => {
          const params = new URLSearchParams({ type: 'anime' });
          if (route.subtype && route.subtype !== 'all') params.set('subtype', route.subtype);
          const genres = next.genres ?? selectedGenres;
          const years = next.years ?? selectedYears;
          const sort = next.sort ?? route.sort ?? 'popularity';
          if (genres.length) params.set('genres', [...new Set(genres)].join(','));
          if (years.length) params.set('years', [...new Set(years)].join(','));
          params.set('sort', sort);
          window.location.hash = `#/?${params.toString()}`;
        };
        const genreFilter = createAnimeMultiFilter({
          label: 'Genres',
          key: 'genres',
          options: ANIME_FILTER_GENRES,
          selected: selectedGenres,
          onChange: (genres) => applyAnimeFilters({ genres }),
        });
        const yearOptions = (data.availableYears || []).map((year) => [String(year), String(year)]);
        const yearFilter = createAnimeMultiFilter({
          label: 'Years',
          key: 'years',
          options: yearOptions,
          selected: selectedYears,
          onChange: (years) => applyAnimeFilters({ years }),
        });
        const sortWrap = el('div', 'min-w-0');
        const sortLabel = el('label', 'mb-1.5 block text-[10px] font-bold uppercase tracking-wider text-zinc-400', {
          for: 'anime-sort-select',
        });
        sortLabel.textContent = 'Sort By';
        const sortSelect = el('select', 'w-full rounded-xl border border-white/10 bg-zinc-900/80 px-3 py-2.5 text-xs font-semibold text-zinc-100 transition hover:border-violet-400/40 focus:outline-none focus:ring-2 focus:ring-violet-500/50', {
          id: 'anime-sort-select',
          'aria-label': 'Sort anime by',
        });
        ANIME_SORT_OPTIONS.forEach(([value, label]) => {
          const option = el('option', '', { value });
          option.textContent = label;
          option.selected = (route.sort || 'popularity') === value;
          sortSelect.appendChild(option);
        });
        sortSelect.addEventListener('change', () => applyAnimeFilters({ sort: sortSelect.value }));
        sortWrap.append(sortLabel, sortSelect);

        const filterGrid = el('div', 'grid grid-cols-1 gap-3 sm:grid-cols-3');
        filterGrid.append(genreFilter, yearFilter, sortWrap);
        filterPanel.append(filterPanelHeader, filterGrid);
        container.appendChild(filterPanel);
      }

      container.appendChild(buildAniListAccountBar(route));
      const catalogNotice = el('p', 'mb-5 text-[10px] text-zinc-500');
      catalogNotice.textContent = 'Anime catalog data: cedya77/anime-offline-database and manami-project (ODbL/DbCL). Artwork and playback require internet.';
      container.appendChild(catalogNotice);

      if (route.subtype === 'mylist') {
        renderMyAniListSection(container, route);
        mainEl.replaceChildren(container);
        return;
      }
    }

    // Continue Watching (filtered strictly to match active tab!)
    if ((data.mode === 'home' || data.mode === 'anime') && !animeFilteredView) {
      const cwSection = buildContinueWatchingSection(route.type, route.subtype);
      if (cwSection) container.appendChild(cwSection);
    }

    // Hero Banner (default view and anime view)
    if ((data.mode === 'home' || data.mode === 'anime') && data.heroItem && !animeFilteredView) {
      container.appendChild(buildHeroBanner(data.heroItem, data.heroType, data.mode === 'anime'));
    }

    // Genre Title (non-anime)
    if (data.mode === 'genre') {
      const prettyGenre = formatGenreLabel(data.selectedGenre);
      const label = route.type === 'movie' ? 'Movies' : route.type === 'tv' ? 'TV Series' : 'Movies & TV Series';
      const title = data.selectedGenre === 'tvmovie' ? 'TV Movies' : `${prettyGenre} ${label}`;
      container.appendChild(createSectionHeading(title));
    }

    let moviesGrid = null;
    let showsGrid = null;
    let trendingAnimeGrid = null;
    let popularAnimeGrid = null;
    let topAnimeGrid = null;
    let filteredAnimeGrid = null;
    const seenMovieIds = new Set();
    const seenShowIds = new Set();
    const appendUniqueCard = (grid, seenSet, item, cardOpts) => {
      if (!grid || !item || seenSet.has(item.id)) return;
      seenSet.add(item.id);
      grid.appendChild(createMediaCard(item, cardOpts));
    };

    if (data.mode === 'anime') {
      if (animeFilteredView) {
        const results = data.filteredAnime || [];
        const resultHeader = el('div', 'mb-4 flex flex-wrap items-center justify-between gap-2');
        const resultTitle = el('h2', 'text-lg font-display font-bold text-white');
        resultTitle.textContent = 'Filtered anime';
        resultHeader.appendChild(resultTitle);
        const resultCount = el('span', 'text-xs font-semibold text-zinc-400');
        resultCount.textContent = `${Number(data.totalResults || 0).toLocaleString()} titles`;
        resultHeader.appendChild(resultCount);
        container.appendChild(resultHeader);
        const visibleResults = results.filter(shouldShowAnime);
        if (results.length > 0) {
          filteredAnimeGrid = el('div', 'media-grid');
          const fragment = document.createDocumentFragment();
          visibleResults.forEach((anime) => {
            fragment.appendChild(createMediaCard(anime, createAnimeCardOptions(anime, anime.media_type)));
          });
          filteredAnimeGrid.appendChild(fragment);
          container.appendChild(filteredAnimeGrid);
        } else {
          const empty = el('div', 'rounded-2xl border border-white/5 bg-zinc-900/50 p-8 text-center');
          const message = el('p', 'text-sm font-semibold text-zinc-200');
          message.textContent = 'No anime matches these filters.';
          const hint = el('p', 'mt-1 text-xs text-zinc-500');
          hint.textContent = 'Try removing a genre or year, or choose a different sort.';
          empty.append(message, hint);
          container.appendChild(empty);
        }
      } else {
        const isOfflineCatalog = data.catalogSource === 'offline';
        const animeSections = [
          {
            key: 'trending',
            title: isOfflineCatalog ? 'Recently released anime' : 'Trending anime',
            description: isOfflineCatalog ? 'Recent seasons from the bundled anime catalog.' : 'Trending titles on AniList.',
            items: data.trendingAnime,
            setGrid: (grid) => { trendingAnimeGrid = grid; },
          },
          {
            key: 'popular',
            title: isOfflineCatalog ? 'Widely cross-referenced anime' : 'Popular anime',
            description: isOfflineCatalog ? 'Titles matched across the most catalog sources.' : 'Popular titles on AniList.',
            items: data.popularAnime,
            setGrid: (grid) => { popularAnimeGrid = grid; },
          },
          {
            key: 'topRated',
            title: 'Top-rated anime',
            description: isOfflineCatalog ? 'Highest-scored titles in the bundled anime catalog.' : 'Highest-scoring titles on AniList.',
            items: data.topAnime,
            setGrid: (grid) => { topAnimeGrid = grid; },
          },
        ];
        const preferredSection = animeSections.find((section) => section.key === appPreferences.defaultAnimeSection);
        const orderedSections = [preferredSection, ...animeSections.filter((section) => section !== preferredSection)];
        orderedSections.forEach((section) => {
          const visibleAnime = (section.items || []).filter(shouldShowAnime);
          if (visibleAnime.length === 0) return;
          const sectionEl = el('section', 'mb-10 sm:mb-12');
          sectionEl.appendChild(createSectionHeading(section.title, section.description));
          const grid = el('div', 'media-grid');
          const fragment = document.createDocumentFragment();
          section.setGrid(grid);
          visibleAnime.forEach((anime) => fragment.appendChild(createMediaCard(anime, createAnimeCardOptions(anime, anime.media_type))));
          grid.appendChild(fragment);
          sectionEl.appendChild(grid);
          container.appendChild(sectionEl);
        });
      }
    } else if (data.mode === 'home') {
      const wantMovies = route.type === 'all' || route.type === 'movie';
      const wantShows = route.type === 'all' || route.type === 'tv';

      const allMovies = wantMovies ? [...(data.trendingMovies || []), ...(data.popularMovies || [])] : [];
      if (allMovies.length > 0) {
        const sec = el('section', 'mb-10 sm:mb-12');
        sec.appendChild(createSectionHeading('Popular movies', 'Trending picks and popular titles.'));
        moviesGrid = el('div', 'media-grid');
        allMovies.forEach((m) => appendUniqueCard(moviesGrid, seenMovieIds, m, { forcedType: 'movie' }));
        sec.appendChild(moviesGrid);
        container.appendChild(sec);
      }

      const allShows = wantShows ? [...(data.trendingShows || []), ...(data.popularShows || [])] : [];
      if (allShows.length > 0) {
        const sec = el('section', 'mb-10 sm:mb-12');
        sec.appendChild(createSectionHeading('TV series', 'Trending and popular shows to explore.'));
        showsGrid = el('div', 'media-grid');
        allShows.forEach((s) => appendUniqueCard(showsGrid, seenShowIds, s, { forcedType: 'tv' }));
        sec.appendChild(showsGrid);
        container.appendChild(sec);
      }
    } else if (data.mode === 'genre') {
      const wantMovies = route.type === 'all' || route.type === 'movie';
      const wantShows = route.type === 'all' || route.type === 'tv';

      if (wantMovies && data.movies && data.movies.length > 0) {
        const sec = el('section', 'mb-10 sm:mb-12');
        sec.appendChild(createSectionHeading('Movies'));
        moviesGrid = el('div', 'media-grid');
        data.movies.forEach((m) => appendUniqueCard(moviesGrid, seenMovieIds, m, { forcedType: 'movie', badgeLabel: formatGenreLabel(data.selectedGenre) }));
        sec.appendChild(moviesGrid);
        container.appendChild(sec);
      }
      if (wantShows && data.shows && data.shows.length > 0) {
        const sec = el('section', 'mb-10 sm:mb-12');
        sec.appendChild(createSectionHeading('TV Shows'));
        showsGrid = el('div', 'media-grid');
        data.shows.forEach((s) => appendUniqueCard(showsGrid, seenShowIds, s, { forcedType: 'tv', badgeLabel: formatGenreLabel(data.selectedGenre) }));
        sec.appendChild(showsGrid);
        container.appendChild(sec);
      }
    }

    // Load More + Infinite Scroll
    let currentPage = 1;
    let isLoading = false;
    let hasMore = true;
    const targetPage = Math.max(1, Number.parseInt(restorePageCount, 10) || 1);
    let isRestoringPages = targetPage > 1;

    const loadWrap = el('div', 'mt-8 mb-6 text-center flex flex-col items-center justify-center gap-3');
    const loadBtn = el(
      'button',
      `px-8 py-3.5 rounded-2xl glass-card hover:bg-zinc-800 ${isAnimeTab ? 'text-violet-400 hover:border-violet-500/50' : 'text-rose-400 hover:border-rose-500/50'} font-bold text-xs border border-white/10 shadow-lg transition transform active:scale-95 flex items-center gap-2.5`,
      { type: 'button' }
    );
    const loadLabel = el('span');
    const moreLabel = isAnimeTab ? 'Show More Anime' : 'Show More Titles';
    loadLabel.textContent = moreLabel;
    const spinner = el('span', `hidden w-4 h-4 border-2 ${isAnimeTab ? 'border-violet-500' : 'border-rose-500'} border-t-transparent rounded-full animate-spin`);
    loadBtn.append(loadLabel, spinner);
    const loadStatus = el('span', 'text-xs text-amber-300');
    loadStatus.setAttribute('role', 'status');
    loadWrap.append(loadBtn, loadStatus);
    if (!animeFilteredView || data.hasMore) {
      container.appendChild(loadWrap);
    }

    const loadNextPage = async () => {
      if (isLoading || !hasMore) return;
      isLoading = true;
      spinner.classList.remove('hidden');
      loadStatus.textContent = '';
      loadLabel.textContent = moreLabel;
      const nextPage = currentPage + 1;

      try {
        const nextRes = isAnimeTab
          ? await fetch(buildAnimeCatalogUrl(route, nextPage))
          : await fetch(
              `/api/home?genre=${encodeURIComponent(route.genre)}&type=${encodeURIComponent(route.type)}&subtype=${encodeURIComponent(route.subtype || 'all')}&page=${nextPage}`
            );
        if (!nextRes.ok) {
          const errorData = await nextRes.json();
          throw new Error(errorData.error || 'Could not load the next catalog page');
        }
        const nextData = await nextRes.json();
        if (reqId !== routeRequestId) return;
        currentPage = nextPage;
        lastCatalogPage = currentPage;

        if (isAnimeTab) {
          if (animeFilteredView) {
            const fragment = document.createDocumentFragment();
            (nextData.filteredAnime || []).filter(shouldShowAnime).forEach((anime) => {
              fragment.appendChild(createMediaCard(anime, createAnimeCardOptions(anime, anime.media_type)));
            });
            filteredAnimeGrid?.appendChild(fragment);
            if (nextData.hasMore && (nextData.filteredAnime || []).length > 0) {
              return;
            }
            hasMore = false;
            loadLabel.textContent = 'No More Titles Available';
            loadBtn.classList.add('opacity-60', 'pointer-events-none');
            return;
          }

          const appendAnimePage = (grid, items) => {
            if (!grid) return;
            const fragment = document.createDocumentFragment();
            (items || []).filter(shouldShowAnime).forEach((anime) => {
              fragment.appendChild(createMediaCard(anime, createAnimeCardOptions(anime, anime.media_type)));
            });
            grid.appendChild(fragment);
          };
          const hasMoreAnime = ['trendingAnime', 'popularAnime', 'topAnime']
            .some((key) => Array.isArray(nextData[key]) && nextData[key].some(shouldShowAnime));
          if (!hasMoreAnime) {
            hasMore = false;
            loadLabel.textContent = 'No More Titles Available';
            loadBtn.classList.add('opacity-60', 'pointer-events-none');
          } else {
            appendAnimePage(trendingAnimeGrid, nextData.trendingAnime);
            appendAnimePage(popularAnimeGrid, nextData.popularAnime);
            appendAnimePage(topAnimeGrid, nextData.topAnime);
          }
          return;
        }

        let nextMovies = [];
        let nextShows = [];
        if (nextData.mode === 'home') {
          nextMovies = [...(nextData.trendingMovies || []), ...(nextData.popularMovies || [])];
          nextShows = [...(nextData.trendingShows || []), ...(nextData.popularShows || [])];
        } else {
          nextMovies = nextData.movies || [];
          nextShows = nextData.shows || [];
        }

        if (nextMovies.length === 0 && nextShows.length === 0) {
          hasMore = false;
          loadLabel.textContent = 'No More Titles Available';
          loadBtn.classList.add('opacity-60', 'pointer-events-none');
        } else {
          const badge = nextData.mode === 'genre' ? formatGenreLabel(nextData.selectedGenre) : null;
          if (moviesGrid) {
            nextMovies.forEach((m) => appendUniqueCard(moviesGrid, seenMovieIds, m, isAnimeTab ? createAnimeCardOptions(m, 'movie', { badgeLabel: badge }) : { forcedType: 'movie', isAnime: false, badgeLabel: badge }));
          }
          if (showsGrid) {
            nextShows.forEach((s) => appendUniqueCard(showsGrid, seenShowIds, s, isAnimeTab ? createAnimeCardOptions(s, 'tv', { badgeLabel: badge }) : { forcedType: 'tv', isAnime: false, badgeLabel: badge }));
          }
        }
      } catch (err) {
        console.error('Load more error:', err);
        loadStatus.textContent = err.message || 'Could not load more titles. Please try again.';
        loadLabel.textContent = isAnimeTab ? 'Retry Show More Anime' : 'Retry Show More Titles';
      } finally {
        isLoading = false;
        spinner.classList.add('hidden');
      }
    };

    loadBtn.addEventListener('click', loadNextPage);

    let loadObserver = null;
    if ('IntersectionObserver' in window) {
      loadObserver = new IntersectionObserver((entries) => {
        if (!isRestoringPages && entries.some((entry) => entry.isIntersecting)) {
          loadNextPage();
        }
      }, { rootMargin: '600px 0px' });
      loadObserver.observe(loadWrap);
      activeCleanup = () => loadObserver.disconnect();
    } else {
      const onScroll = () => {
        if (isRestoringPages) return;
        if (window.innerHeight + window.scrollY >= document.body.offsetHeight - 600) {
          loadNextPage();
        }
      };
      window.addEventListener('scroll', onScroll, { passive: true });
      activeCleanup = () => window.removeEventListener('scroll', onScroll);
    }

    mainEl.replaceChildren(container);
    if (restoreScrollY !== null) {
      window.scrollTo({ top: restoreScrollY, behavior: 'instant' });
    }
    while (currentPage < targetPage && hasMore) {
      const previousPage = currentPage;
      await loadNextPage();
      if (restoreScrollY !== null) {
        window.scrollTo({ top: restoreScrollY, behavior: 'instant' });
      }
      if (currentPage === previousPage) break;
    }
    isRestoringPages = false;
  }

  function buildHeroBanner(heroItem, heroType, isAnime = false) {
    const titleText = heroItem.title || heroItem.name || 'Featured';
    const section = el(
      'section',
      'hero-banner relative w-full rounded-2xl sm:rounded-3xl overflow-hidden mb-10 sm:mb-12 border border-white/10 shadow-xl group flex flex-col justify-end'
    );

    if (heroItem.backdrop_path) {
      const bg = el('img', 'absolute inset-0 w-full h-full object-cover group-hover:scale-105 transition-transform duration-1000 ease-out', {
        src: `${TMDB_IMG_ORIG}${heroItem.backdrop_path}`,
        alt: titleText,
      });
      section.appendChild(bg);
    }

    section.appendChild(el('div', 'absolute inset-0 bg-gradient-to-t from-[#07080c] via-[#07080c]/65 to-transparent'));
    section.appendChild(el('div', 'absolute inset-0 bg-gradient-to-r from-[#07080c]/90 via-[#07080c]/40 to-transparent'));

    const content = el('div', 'relative z-10 p-5 sm:p-8 lg:p-11 flex flex-col items-start max-w-3xl');
    const pills = el('div', 'flex flex-wrap items-center gap-2 mb-2.5');
    const featBadge = el(
      'span',
      `px-2.5 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider ${
        isAnime ? 'bg-violet-600/90' : 'bg-rose-600/90'
      } text-white border border-white/15`
    );
    featBadge.textContent = isAnime
      ? `Featured anime ${heroType === 'movie' ? 'movie' : 'series'}`
      : `Featured ${heroType === 'tv' ? 'series' : 'movie'}`;
    pills.appendChild(featBadge);

    if (isAnime) {
      const audioBadge = el('span', 'px-2.5 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider bg-black/60 backdrop-blur-md text-violet-200 border border-violet-400/30');
      audioBadge.textContent = 'SUB • DUB';
      pills.appendChild(audioBadge);
    }

    if (heroItem.vote_average) {
      const ratingBadge = el('span', 'px-2.5 py-1 rounded-full text-[11px] font-bold bg-black/60 backdrop-blur-md text-amber-300 border border-white/10');
      ratingBadge.textContent = `⭐ ${Number(heroItem.vote_average).toFixed(1)}/10`;
      pills.appendChild(ratingBadge);
    }
    content.appendChild(pills);

    const h1 = el('h1', 'text-2xl sm:text-4xl lg:text-5xl font-display font-bold mb-2.5 text-white tracking-tight leading-tight drop-shadow-md');
    h1.textContent = titleText;
    content.appendChild(h1);

    if (heroItem.overview) {
      const overview = el('p', 'text-zinc-300 text-xs sm:text-sm mb-5 line-clamp-3 leading-relaxed max-w-2xl drop-shadow');
      overview.textContent = heroItem.overview;
      content.appendChild(overview);
    }

    const cta = el(
      'a',
      `inline-flex items-center gap-2.5 bg-gradient-to-r ${
        isAnime
          ? 'from-violet-600 to-rose-600 hover:from-violet-500 hover:to-rose-500'
          : 'from-red-600 to-rose-600 hover:from-red-500 hover:to-rose-500'
      } text-white font-bold px-6 py-3 rounded-2xl transition transform active:scale-95 shadow-glow-md text-xs sm:text-sm uppercase tracking-wider`,
      { href: `#/watch/${encodeURIComponent(heroType)}/${encodeURIComponent(heroItem.id)}` }
    );
    cta.innerHTML = '<svg class="w-4 h-4 fill-current" viewBox="0 0 24 24"><path d="M8 5v14l11-7z"/></svg><span>Watch Now</span>';
    content.appendChild(cta);

    section.appendChild(content);
    return section;
  }

  function buildContinueWatchingSection(filterType = 'all', subtype = 'all') {
    if (!appPreferences.rememberContinueWatching) return null;
    const matchesFilter = (item) => {
      if (!item || (item.media_type !== 'movie' && item.media_type !== 'tv') || !item.id || !item.title) {
        return false;
      }
      if (item.is_anime && !shouldShowAnime(item)) return false;
      if (filterType === 'movie') return item.media_type === 'movie' && !item.is_anime;
      if (filterType === 'tv') return item.media_type === 'tv' && !item.is_anime;
      if (filterType === 'anime') {
        if (!item.is_anime) return false;
        if (subtype === 'movie') return item.media_type === 'movie';
        if (subtype === 'tv') return item.media_type === 'tv';
        return true;
      }
      if (filterType === 'all') return !item.is_anime;
      return true;
    };

    const items = readLocalArray('streamhub_continue_watching').filter(matchesFilter);
    if (items.length === 0) return null;

    const section = el('section', 'mb-10 sm:mb-12');
    section.appendChild(createSectionHeading('Continue watching', 'Pick up where you left off.'));
    const grid = el('div', 'media-grid');

    const renderGrid = () => {
      const current = readLocalArray('streamhub_continue_watching').filter(matchesFilter).slice(0, 8);
      grid.replaceChildren();
      if (current.length === 0) {
        section.remove();
        return;
      }
      current.forEach((item) => {
        const subtitle =
          item.media_type === 'tv' && Number.isInteger(item.season) && Number.isInteger(item.episode)
            ? `Season ${item.season} • Episode ${item.episode}`
            : item.media_type === 'tv'
              ? (item.is_anime ? 'Anime Series' : 'TV Series')
              : (item.is_anime ? 'Anime Movie' : 'Movie');

        grid.appendChild(
          createMediaCard(item, {
            forcedType: item.media_type,
            isAnime: Boolean(item.is_anime),
            season: item.season,
            episode: item.episode,
            subtitleOverride: subtitle,
            onRemove: () => {
              const updated = readLocalArray('streamhub_continue_watching').filter(
                (x) => String(x.id) !== String(item.id) || x.media_type !== item.media_type
              );
              writeLocalArray('streamhub_continue_watching', updated);
              renderGrid();
            },
          })
        );
      });
    };

    renderGrid();
    section.appendChild(grid);
    return section;
  }

  // --- Watch View ---
  async function renderWatchView(route, reqId) {
    mainEl.replaceChildren(createLoadingState('Loading stream & details...'));

    const preferredAudio = getAnimeAudio();
    const res = route.mediaType === 'anime'
      ? await fetch(`/api/anime/${encodeURIComponent(route.anilistId)}/watch?episode=${route.episode}&audio=${encodeURIComponent(preferredAudio)}`)
      : await fetch(
          `/api/watch/${encodeURIComponent(route.mediaType)}/${encodeURIComponent(route.tmdbId)}?season=${route.season}&episode=${route.episode}&audio=${encodeURIComponent(preferredAudio)}`
        );
    if (!res.ok) throw new Error('Could not load watch details');
    const data = await res.json();
    if (reqId !== routeRequestId) return;

    const details = data.details || {};
    const titleText = details.title || details.name || 'Untitled';
    const isAnime = Boolean(data.isAnime);
    let currentAudio = data.animeAudio === 'dub' ? 'dub' : 'sub';

    const currentItem = {
      id: Number(isAnime ? route.anilistId : route.tmdbId),
      ...(isAnime ? { anilistId: Number(route.anilistId) } : {}),
      title: titleText,
      poster_path: details.poster_path || null,
      poster: details.poster_path || null,
      media_type: data.mediaType,
      is_anime: isAnime,
      isAdult: Boolean(details.isAdult),
      format: details.format || '',
      vote_average: details.vote_average || null,
      season: data.season,
      episode: data.episode,
    };

    // Save Continue Watching
    if (appPreferences.rememberContinueWatching) {
      const cwList = readLocalArray('streamhub_continue_watching').filter(
        (x) => String(x.id) !== String(currentItem.id) || x.media_type !== currentItem.media_type
      );
      cwList.unshift({ ...currentItem, watched_at: Date.now() });
      writeLocalArray('streamhub_continue_watching', cwList.slice(0, 20));
    }

    const wrapper = el('div', 'max-w-[1500px] mx-auto py-1 animate-fade-in');

    // Back link
    const savedBackHref = catalogReturnState?.watchHash === window.location.hash
      ? catalogReturnState.catalogHash
      : null;
    const backHref = savedBackHref || (isAnime && lastCatalogType === 'anime' ? '#/?type=anime' : lastCatalogType && lastCatalogType !== 'all' ? `#/?type=${encodeURIComponent(lastCatalogType)}` : '#/');
    const backLabelText = isAnime && lastCatalogType === 'anime' ? 'Back to Anime' : 'Back to Catalog';
    const backLink = el('a', 'inline-flex items-center gap-2 text-zinc-400 hover:text-white transition duration-200 text-xs font-semibold mb-4 group', { href: backHref });
    backLink.innerHTML = `<svg class="w-4 h-4 transform group-hover:-translate-x-1 transition-transform duration-200" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5" d="M15 19l-7-7 7-7"/></svg><span>${backLabelText}</span>`;
    wrapper.appendChild(backLink);

    // Title & Watchlist Button
    const titleRow = el('div', 'flex flex-col md:flex-row md:items-center justify-between gap-3 mb-3');
    const titleBlock = el('div');
    const h1 = el('h1', 'text-2xl sm:text-3xl lg:text-4xl font-display font-black text-white tracking-tight');
    h1.textContent = titleText;
    titleBlock.appendChild(h1);
    if (details.tagline) {
      const tagline = el('p', 'text-zinc-400 text-xs sm:text-sm italic mt-1');
      tagline.textContent = details.tagline;
      titleBlock.appendChild(tagline);
    }

    const watchlistBtn = el('button', 'px-4 py-2.5 rounded-xl font-bold text-xs transition duration-200 flex items-center gap-2 border shadow-sm active:scale-95 shrink-0 self-start md:self-auto', { type: 'button' });
    const syncWatchlistBtn = () => {
      const exists = readLocalArray('streamhub_watchlist').some((x) => String(x.id) === String(currentItem.id));
      watchlistBtn.className = `px-4 py-2.5 rounded-xl font-bold text-xs transition duration-200 flex items-center gap-2 border shadow-sm active:scale-95 shrink-0 self-start md:self-auto ${
        exists ? 'bg-rose-600/20 border-rose-500/60 text-rose-300' : 'bg-zinc-900/90 hover:bg-zinc-800 border-white/10 text-zinc-100'
      }`;
      watchlistBtn.textContent = exists ? '❤️ In Watchlist' : '🤍 Add to Watchlist';
    };
    watchlistBtn.addEventListener('click', () => {
      let list = readLocalArray('streamhub_watchlist');
      const exists = list.some((x) => String(x.id) === String(currentItem.id));
      list = exists ? list.filter((x) => String(x.id) !== String(currentItem.id)) : [...list, currentItem];
      writeLocalArray('streamhub_watchlist', list);
      syncWatchlistBtn();
      updateWatchlistCounter();
    });
    syncWatchlistBtn();
    const actionsRow = el('div', 'flex flex-wrap items-center gap-2.5 self-start md:self-auto');
    if (isAnime) {
      const matchedEntry = findAniListEntry({
        anilistId: data.animeMeta?.anilistId || null,
        title: titleText,
        originalTitle: details.titleRomaji || details.original_title || details.original_name || '',
        year: String(details.startDate?.year || (details.release_date || details.first_air_date || '').slice(0, 4)),
        mediaType: data.mediaType,
      });

      const anilistWrap = el('div', 'flex items-center gap-2 flex-wrap');
      const alTag = el('span', 'text-[10px] font-black uppercase tracking-wider text-sky-300');
      alTag.textContent = anilistState.connected ? 'AniList:' : 'AniList';
      const selector = createAniListStatusSelector({
        initialEntry: matchedEntry,
        getMeta: () => ({
          tmdbId: isAnime ? null : Number(route.tmdbId),
          mediaType: data.mediaType,
          title: titleText,
          originalTitle: details.titleRomaji || details.original_title || details.original_name || '',
          year: details.startDate?.year || (details.release_date || details.first_air_date || '').slice(0, 4),
          anilistId: data.animeMeta?.anilistId || matchedEntry?.anilistId || null,
          season: data.season,
          episode: data.episode,
          progress: data.mediaType === 'tv' ? data.episode : 1,
          totalEpisodes: data.mediaType === 'movie' ? 1 : (details.episodes || matchedEntry?.episodes || null),
        }),
      });
      anilistWrap.append(alTag, selector.node);
      actionsRow.appendChild(anilistWrap);
    }
    actionsRow.appendChild(watchlistBtn);
    titleRow.append(titleBlock, actionsRow);
    wrapper.appendChild(titleRow);

    // Metadata Badges
    const metaRow = el('div', 'flex flex-wrap items-center gap-2 text-xs mb-5');
    if (details.vote_average) {
      const b = el('span', 'px-2.5 py-1 rounded-full font-bold bg-amber-500/15 text-amber-300 border border-amber-500/30');
      b.textContent = `⭐ ${Number(details.vote_average).toFixed(1)} / 10`;
      metaRow.appendChild(b);
    }
    const relDate = details.release_date || details.first_air_date;
    if (relDate) {
      const b = el('span', 'px-2.5 py-1 rounded-full font-medium bg-zinc-900/80 text-zinc-300 border border-white/5');
      b.textContent = `📅 ${relDate}`;
      metaRow.appendChild(b);
    }
    if (details.runtime) {
      const b = el('span', 'px-2.5 py-1 rounded-full font-medium bg-zinc-900/80 text-zinc-300 border border-white/5');
      b.textContent = `⏱️ ${details.runtime} min`;
      metaRow.appendChild(b);
    }
    if (data.mediaType === 'tv') {
      const b = el('span', 'px-2.5 py-1 rounded-full font-bold bg-rose-600/20 text-rose-400 border border-rose-500/30');
      b.textContent = isAnime ? `Episode ${data.episode}` : `Season ${data.season} • Episode ${data.episode}`;
      metaRow.appendChild(b);
    }
    if (isAnime) {
      const animePill = el('span', 'px-2.5 py-1 rounded-full font-extrabold uppercase tracking-wider bg-violet-500/20 text-violet-300 border border-violet-400/35 text-[11px]');
      animePill.textContent = data.mediaType === 'movie' ? 'Anime Movie' : 'Anime Series';
      metaRow.appendChild(animePill);
    }
    (details.genres || []).forEach((g) => {
      const b = el('span', 'hidden sm:inline-block px-2.5 py-1 rounded-full font-medium bg-white/5 text-zinc-400 border border-white/5 text-[11px]');
      b.textContent = g.name;
      metaRow.appendChild(b);
    });
    wrapper.appendChild(metaRow);

    // Server Toolbar + Anime SUB/DUB Selector + Theater Mode Toggle
    const toolbar = el('div', 'glass-card p-3 rounded-2xl mb-4 flex flex-wrap items-center justify-between gap-3 shadow-glass');
    const leftControls = el('div', 'flex flex-wrap items-center gap-3');
    const statusLabel = el('div', 'flex items-center gap-2 text-xs font-bold text-zinc-300');
    statusLabel.innerHTML = `<span class="w-2 h-2 rounded-full ${isAnime ? 'bg-violet-400' : 'bg-emerald-500'} animate-pulse"></span><span>Streaming Servers:</span>`;
    leftControls.appendChild(statusLabel);

    const serverGroup = el('div', 'flex flex-wrap items-center gap-2');
    const playerContainer = el('div', 'player-shell mx-auto relative bg-black rounded-2xl sm:rounded-3xl overflow-hidden shadow-[0_20px_60px_-15px_rgba(225,29,72,0.25)] border border-white/10 mb-4 transition-all duration-300');

    let activeServers = data.servers || [];
    let activeServerIndex = getPreferredServerIndex(activeServers);

    const iframe = el('iframe', 'absolute inset-0 w-full h-full border-0', {
      src: (activeServers[activeServerIndex] || {}).url || '',
      allowfullscreen: 'true',
      webkitallowfullscreen: 'true',
      referrerpolicy: 'origin',
      allow: 'autoplay; fullscreen; encrypted-media; picture-in-picture',
    });
    playerContainer.appendChild(iframe);

    const serverButtonsWrap = el('div', 'flex flex-wrap items-center gap-2');
    const renderServerButtons = () => {
      serverButtonsWrap.replaceChildren();
      activeServers.forEach((srv, idx) => {
        const isActive = idx === activeServerIndex;
        const btn = el(
          'button',
          `px-3.5 py-1.5 rounded-xl text-xs font-bold transition duration-200 border flex items-center gap-1.5 ${
            isActive
              ? isAnime
                ? 'bg-gradient-to-r from-violet-600 to-rose-600 text-white border-violet-400/50 shadow-glow-sm'
                : 'bg-gradient-to-r from-red-600 to-rose-600 text-white border-rose-500/50 shadow-glow-sm'
              : 'glass-pill text-zinc-300 hover:text-white'
          }`,
          { type: 'button' }
        );
        btn.textContent = `⚡ ${srv.name}`;
        btn.addEventListener('click', () => {
          activeServerIndex = idx;
          iframe.src = srv.url;
          renderServerButtons();
          const preferredServer = getServerProviderId(srv);
          if (preferredServer && appPreferences.preferredServer !== preferredServer) {
            saveAppPreferences({ preferredServer }).catch((err) => {
              console.error('Could not save preferred streaming server:', err);
            });
          }
        });
        serverButtonsWrap.appendChild(btn);
      });
    };
    renderServerButtons();
    serverGroup.appendChild(serverButtonsWrap);

    // Anime SUB / DUB toggle
    if (isAnime && data.serversByAudio) {
      const audioGroup = el('div', 'audio-toggle-group', { role: 'group', 'aria-label': 'Anime audio language' });
      const subBtn = el('button', `audio-toggle-btn ${currentAudio === 'sub' ? 'active-sub' : ''}`, {
        type: 'button',
        title: 'Japanese audio with English subtitles',
      });
      subBtn.textContent = 'SUB';
      const dubBtn = el('button', `audio-toggle-btn ${currentAudio === 'dub' ? 'active-dub' : ''}`, {
        type: 'button',
        title: 'English dubbed audio',
      });
      dubBtn.textContent = 'DUB';

      const switchAudio = (nextMode) => {
        if (currentAudio === nextMode) return;
        currentAudio = setAnimeAudio(nextMode);
        subBtn.className = `audio-toggle-btn ${currentAudio === 'sub' ? 'active-sub' : ''}`;
        dubBtn.className = `audio-toggle-btn ${currentAudio === 'dub' ? 'active-dub' : ''}`;

        activeServers = data.serversByAudio[currentAudio] || activeServers;
        activeServerIndex = getPreferredServerIndex(activeServers);
        const chosen = activeServers[activeServerIndex];
        if (chosen) {
          iframe.src = chosen.url;
        }
        renderServerButtons();
        showToast({
          icon: currentAudio === 'dub' ? '🎙️' : '💬',
          title: `Switched to ${currentAudio.toUpperCase()}`,
          message: currentAudio === 'dub'
            ? 'Loading English dubbed stream.'
            : 'Loading Japanese audio with English subtitles.',
          duration: 2800,
        });
      };

      subBtn.addEventListener('click', () => switchAudio('sub'));
      dubBtn.addEventListener('click', () => switchAudio('dub'));
      audioGroup.append(subBtn, dubBtn);
      leftControls.appendChild(audioGroup);
    }

    const theaterBtn = el('button', 'px-3 py-1.5 rounded-xl text-xs font-bold glass-pill text-zinc-300 hover:text-white transition border border-white/10', { type: 'button' });
    let isTheater = false;
    theaterBtn.textContent = '🖥️ Wide Mode';
    theaterBtn.addEventListener('click', () => {
      isTheater = !isTheater;
      playerContainer.classList.toggle('player-shell', !isTheater);
      playerContainer.classList.toggle('player-shell-theater', isTheater);
      theaterBtn.textContent = isTheater ? '🪟 Fit Screen' : '🖥️ Wide Mode';
    });
    serverGroup.appendChild(theaterBtn);

    const fsPlayerBtn = el('button', 'px-3 py-1.5 rounded-xl text-xs font-bold glass-pill text-zinc-300 hover:text-white transition border border-white/10', { type: 'button', title: 'Fullscreen Video Player' });
    fsPlayerBtn.textContent = '⛶ Fullscreen';
    fsPlayerBtn.addEventListener('click', async () => {
      try {
        if (document.fullscreenElement) {
          await document.exitFullscreen();
        } else {
          await playerContainer.requestFullscreen();
        }
      } catch (err) {
        console.error('Player fullscreen failed:', err);
      }
    });
    serverGroup.appendChild(fsPlayerBtn);

    toolbar.append(leftControls, serverGroup);
    wrapper.append(toolbar, playerContainer);

    // Pro-Tip Notice
    const tip = el('div', 'flex flex-wrap items-center gap-2 text-[11px] text-zinc-400 px-3 py-2 rounded-xl bg-zinc-900/60 border border-white/5 mb-8');
    if (isAnime) {
      tip.innerHTML = '<span class="text-violet-400 font-bold">🎌 AniList SUB / DUB Ready:</span><span>Streaming uses this title\'s AniList ID. Toggle <b>SUB</b> or <b>DUB</b> above anytime; if a dub isn\'t available on one server, try another provider.</span>';
    } else {
      tip.innerHTML = '<span class="text-emerald-400 font-bold">🛡️ Anti-Ad Active:</span><span>Pop-up windows, ad trackers, and popunder scripts are blocked automatically. If a stream buffers, switch servers above or press <b>F11</b> for Fullscreen.</span>';
    }
    wrapper.appendChild(tip);

    // TV Season & Episode Selector
    if (isAnime && data.details.relations) {
      const previousSeason = data.details.relations.find((relation) => relation.relationType === 'PREQUEL');
      const nextSeason = data.details.relations.find((relation) => relation.relationType === 'SEQUEL');
      if (previousSeason || nextSeason) {
        const seasonSection = el('section', 'mb-6');
        seasonSection.appendChild(createSectionHeading('Related Seasons', "Continue through this anime's AniList season sequence."));
        const seasonNav = el('div', 'flex flex-wrap items-stretch justify-between gap-3');
        const createSeasonLink = (relation, label, direction) => {
          if (!relation) return null;
          const link = el(
            'a',
            `inline-flex flex-col gap-1 px-4 py-2.5 rounded-xl glass-card border border-violet-400/30 text-violet-200 hover:text-white hover:bg-violet-500/20 text-xs font-bold transition ${direction === 'previous' ? 'mr-auto' : 'ml-auto'}`,
            { href: `#/watch/anime/${encodeURIComponent(relation.id)}` }
          );
          const directionLabel = el('span');
          directionLabel.textContent = label;
          const seasonTitle = el('span', 'text-[10px] text-zinc-400 font-medium');
          seasonTitle.textContent = relation.title;
          link.append(directionLabel, seasonTitle);
          return link;
        };
        const previousLink = createSeasonLink(previousSeason, 'Previous Season', 'previous');
        const nextLink = createSeasonLink(nextSeason, 'Next Season', 'next');
        if (previousLink) seasonNav.appendChild(previousLink);
        if (nextLink) seasonNav.appendChild(nextLink);
        seasonSection.appendChild(seasonNav);
        wrapper.appendChild(seasonSection);
      }
    }

    if (isAnime && data.mediaType === 'tv' && data.episodesList?.length > 0) {
      const epCard = el('div', 'glass-card p-5 sm:p-6 rounded-2xl mb-8 shadow-glass');
      const epTop = el('div', 'flex flex-wrap items-center justify-between gap-2 mb-4');
      const epHeading = el('h2', 'text-lg font-display font-bold text-white flex items-center gap-2');
      epHeading.append(el('span', 'w-1.5 h-5 bg-violet-500 rounded-full'), document.createTextNode('Episodes'));
      const currentBadge = el('span', 'text-xs text-zinc-400 font-semibold');
      currentBadge.textContent = `Episode ${data.episode} of ${data.episodesList.length}`;
      epTop.append(epHeading, currentBadge);

      const epGrid = el('div', 'episode-grid');
      data.episodesList.forEach((ep) => {
        const active = ep === data.episode;
        const link = el(
          'a',
          `py-2.5 text-center rounded-xl text-xs font-bold transition duration-200 border ${
            active ? 'bg-gradient-to-r from-violet-600 to-indigo-600 text-white border-violet-400/50 shadow-glow-sm' : 'glass-pill text-zinc-300 hover:text-white hover:bg-zinc-800'
          }`,
          { href: `#/watch/anime/${encodeURIComponent(route.anilistId)}?episode=${ep}` }
        );
        link.textContent = `EP ${ep}`;
        epGrid.appendChild(link);
      });
      epCard.append(epTop, epGrid);
      wrapper.appendChild(epCard);
    } else if (!isAnime && data.mediaType === 'tv' && details.seasons) {
      const epCard = el('div', 'glass-card p-5 sm:p-6 rounded-2xl mb-8 shadow-glass');
      const epTop = el('div', 'flex flex-wrap items-center justify-between gap-2 mb-4');
      const epHeading = el('h2', 'text-lg font-display font-bold text-white flex items-center gap-2');
      epHeading.append(el('span', 'w-1.5 h-5 bg-rose-500 rounded-full'), document.createTextNode('Select Season & Episode'));
      const currentBadge = el('span', 'text-xs text-zinc-400 font-semibold');
      currentBadge.textContent = `Season ${data.season}, Episode ${data.episode}`;
      epTop.append(epHeading, currentBadge);

      const seasonBar = el('div', 'flex items-center gap-2 mb-5 pb-3 overflow-x-auto border-b border-white/5');
      details.seasons
        .filter((s) => s.season_number > 0)
        .forEach((s) => {
          const active = s.season_number === data.season;
          const a = el(
            'a',
            `px-4 py-2 rounded-xl text-xs font-bold transition duration-200 border whitespace-nowrap ${
              active ? 'bg-gradient-to-r from-red-600 to-rose-600 text-white border-rose-500/50 shadow-glow-sm' : 'glass-pill text-zinc-300 hover:text-white'
            }`,
            { href: `#/watch/tv/${encodeURIComponent(route.tmdbId)}?season=${s.season_number}&episode=1` }
          );
          a.textContent = `Season ${s.season_number}`;
          seasonBar.appendChild(a);
        });

      const epGrid = el('div', 'episode-grid');
      (data.episodesList || []).forEach((ep) => {
        const active = ep === data.episode;
        const a = el(
          'a',
          `py-2.5 text-center rounded-xl text-xs font-bold transition duration-200 border ${
            active ? 'bg-gradient-to-r from-red-600 to-rose-600 text-white border-rose-500/50 shadow-glow-sm' : 'glass-pill text-zinc-300 hover:text-white hover:bg-zinc-800'
          }`,
          { href: `#/watch/tv/${encodeURIComponent(route.tmdbId)}?season=${data.season}&episode=${ep}` }
        );
        a.textContent = `EP ${ep}`;
        epGrid.appendChild(a);
      });

      epCard.append(epTop, seasonBar, epGrid);
      wrapper.appendChild(epCard);
    }

    // Cast & Characters
    if (data.cast && data.cast.length > 0) {
      const castSec = el('section', 'mb-8');
      castSec.appendChild(createSectionHeading('Cast & Characters'));
      const castGrid = el('div', 'cast-grid');
      data.cast.forEach((actor) => {
        const card = el(
          'a',
          'group glass-card p-3.5 rounded-2xl border border-white/5 hover:border-rose-500/50 hover:shadow-glow-sm transition duration-300 text-center flex flex-col items-center',
          { href: `#/actor/${encodeURIComponent(actor.id)}` }
        );
        if (actor.profile_path) {
          const avatarWrap = el('div', 'w-20 h-20 rounded-full overflow-hidden mb-3 border border-white/10 group-hover:scale-105 group-hover:border-rose-500/50 transition duration-300 shadow-md');
          avatarWrap.appendChild(el('img', 'w-full h-full object-cover', { src: `${TMDB_IMG_W185}${actor.profile_path}`, alt: actor.name, loading: 'lazy' }));
          card.appendChild(avatarWrap);
        } else {
          const ph = el('div', 'w-20 h-20 bg-zinc-800/90 rounded-full mb-3 flex items-center justify-center text-[10px] text-zinc-500 border border-white/10');
          ph.textContent = 'No Photo';
          card.appendChild(ph);
        }
        const nameEl = el('p', 'font-bold text-xs text-zinc-100 group-hover:text-rose-400 transition truncate w-full');
        nameEl.textContent = actor.name;
        const charEl = el('p', 'text-[10px] text-zinc-400 truncate w-full mt-0.5');
        charEl.textContent = actor.character || '';
        card.append(nameEl, charEl);
        castGrid.appendChild(card);
      });
      castSec.appendChild(castGrid);
      wrapper.appendChild(castSec);
    }

    // Story Overview
    const synopsisCard = el('div', 'glass-card p-6 sm:p-7 rounded-2xl mb-8 shadow-glass');
    const synTitle = el('h2', 'text-lg sm:text-xl font-display font-bold text-white mb-3 flex items-center gap-2');
    synTitle.append(el('span', 'w-1.5 h-5 bg-rose-500 rounded-full'), document.createTextNode('Story Overview'));
    const synText = el('p', 'text-zinc-300 text-xs sm:text-sm leading-relaxed max-w-4xl');
    synText.textContent = details.overview || 'No synopsis available for this title.';
    synopsisCard.append(synTitle, synText);
    wrapper.appendChild(synopsisCard);

    // Recommendations with infinite scroll
    const recSec = el('section', 'mb-10');
    recSec.appendChild(createSectionHeading(
      isAnime ? `More anime like ${titleText}` : `More like ${titleText}`,
      `Suggestions based on this ${data.mediaType === 'tv' ? 'series' : 'movie'}.`
    ));
    const recGrid = el('div', 'media-grid');
    const recs = (data.recommendations || []).filter((r) => r.poster_path && (!isAnime || shouldShowAnime(r)));
    if (recs.length > 0) {
      recs.forEach((item) => recGrid.appendChild(createMediaCard(item, {
        forcedType: isAnime ? item.media_type : data.mediaType,
        isAnime,
      })));
    } else {
      const emptyRec = el('p', 'col-span-full text-sm text-zinc-400');
      emptyRec.textContent = data.recommendationsError
        ? 'Suggestions could not be loaded right now.'
        : 'No related titles are available right now.';
      recGrid.appendChild(emptyRec);
    }
    recSec.appendChild(recGrid);

    let recPage = 1;
    let recLoading = false;
    let recHasMore = Boolean(data.recommendationsHasMore);
    const sentinel = el('div', 'mt-6 flex flex-col items-center gap-2 text-xs text-zinc-400');
    if (!recHasMore) sentinel.hidden = true;
    const recStatus = el('span');
    recStatus.textContent = 'Scroll for more suggestions.';
    const recRetry = el('button', 'hidden px-4 py-2 rounded-lg border border-white/10 text-zinc-300 hover:text-white hover:bg-white/5', { type: 'button' });
    recRetry.textContent = 'Try again';
    sentinel.append(recStatus, recRetry);
    recSec.appendChild(sentinel);

    const loadMoreRecs = async () => {
      if (recLoading || !recHasMore) return;
      recLoading = true;
      recRetry.classList.add('hidden');
      recStatus.textContent = 'Loading suggestions...';
      try {
        const recommendationUrl = isAnime
          ? `/api/anime/${encodeURIComponent(route.anilistId)}/recommendations?page=${recPage + 1}`
          : `/api/recommendations/${encodeURIComponent(data.mediaType)}/${encodeURIComponent(route.tmdbId)}?page=${recPage + 1}`;
        const r = await fetch(recommendationUrl);
        if (!r.ok) throw new Error('Failed');
        const nextRec = await r.json();
        if (reqId !== routeRequestId) return;
        (nextRec.results || []).filter((x) => x.poster_path && (!isAnime || shouldShowAnime(x))).forEach((item) => {
          recGrid.appendChild(createMediaCard(item, {
            forcedType: isAnime ? item.media_type : data.mediaType,
            isAnime,
          }));
        });
        recPage += 1;
        recHasMore = Boolean(nextRec.has_more);
        if (!recHasMore) {
          sentinel.hidden = true;
        } else {
          recStatus.textContent = 'Scroll for more suggestions.';
        }
      } catch {
        recStatus.textContent = 'Could not load more suggestions.';
        recRetry.classList.remove('hidden');
      } finally {
        recLoading = false;
      }
    };

    recRetry.addEventListener('click', loadMoreRecs);
    if (recHasMore && 'IntersectionObserver' in window) {
      const observer = new IntersectionObserver(
        (entries) => {
          if (entries.some((e) => e.isIntersecting)) loadMoreRecs();
        },
        { rootMargin: '300px' }
      );
      observer.observe(sentinel);
      activeCleanup = () => observer.disconnect();
    }

    wrapper.appendChild(recSec);
    mainEl.replaceChildren(wrapper);
  }

  // --- Actor View ---
  async function renderActorView(route, reqId) {
    mainEl.replaceChildren(createLoadingState('Loading actor profile...'));

    const res = await fetch(`/api/actor/${encodeURIComponent(route.personId)}?page=1`);
    const data = await res.json();
    if (reqId !== routeRequestId) return;

    const wrapper = el('div', 'max-w-[1500px] mx-auto py-1 animate-fade-in');
    const backBtn = el('button', 'inline-flex items-center gap-2 text-zinc-400 hover:text-white transition duration-200 text-xs font-semibold mb-5 group', { type: 'button' });
    backBtn.innerHTML = '<svg class="w-4 h-4 transform group-hover:-translate-x-1 transition-transform duration-200" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5" d="M15 19l-7-7 7-7"/></svg><span>Back</span>';
    backBtn.addEventListener('click', () => window.history.back());
    wrapper.appendChild(backBtn);

    const person = data.person;
    if (person) {
      const card = el('div', 'flex flex-col md:flex-row gap-7 items-center md:items-start mb-10 glass-card p-6 sm:p-9 rounded-3xl shadow-glass border border-white/10 relative overflow-hidden');
      card.appendChild(el('div', 'absolute -top-24 -left-24 w-72 h-72 bg-rose-600/10 rounded-full blur-3xl pointer-events-none'));

      if (person.profile_path) {
        const photoBox = el('div', 'relative w-44 sm:w-52 h-64 sm:h-76 rounded-2xl overflow-hidden shadow-2xl border border-white/10 shrink-0');
        photoBox.appendChild(el('img', 'w-full h-full object-cover', { src: `${TMDB_IMG_W500}${person.profile_path}`, alt: person.name }));
        card.appendChild(photoBox);
      } else {
        const noImg = el('div', 'w-44 sm:w-52 h-64 sm:h-76 bg-zinc-900/90 rounded-2xl border border-white/10 flex items-center justify-center text-zinc-500 text-xs shrink-0');
        noImg.textContent = '👤 No Image Available';
        card.appendChild(noImg);
      }

      const info = el('div', 'flex-grow flex flex-col justify-center min-w-0');
      const badges = el('div', 'flex flex-wrap items-center gap-2 mb-2');
      const dept = el('span', 'px-3 py-1 bg-rose-600/20 text-rose-400 border border-rose-500/30 rounded-full text-[11px] font-extrabold uppercase tracking-wider');
      dept.textContent = person.known_for_department || 'Acting';
      badges.appendChild(dept);

      if (person.place_of_birth) {
        const loc = el('span', 'px-3 py-1 bg-white/5 text-zinc-400 border border-white/5 rounded-full text-[11px] font-medium');
        loc.textContent = `📍 ${person.place_of_birth}`;
        badges.appendChild(loc);
      }
      if (person.birthday) {
        const bday = el('span', 'px-3 py-1 bg-white/5 text-zinc-400 border border-white/5 rounded-full text-[11px] font-medium');
        bday.textContent = `🎂 ${person.birthday}`;
        badges.appendChild(bday);
      }
      info.appendChild(badges);

      const h1 = el('h1', 'text-3xl sm:text-4xl lg:text-5xl font-display font-black text-white mb-4 tracking-tight');
      h1.textContent = person.name;
      info.appendChild(h1);

      if (person.biography) {
        const bioTitle = el('h3', 'text-xs font-bold text-zinc-400 uppercase tracking-widest mb-2 flex items-center gap-2');
        bioTitle.append(el('span', 'w-1.5 h-3.5 bg-rose-500 rounded-full'), document.createTextNode('Biography'));
        const bioBox = el('div', 'text-zinc-300 text-xs sm:text-sm leading-relaxed max-h-52 overflow-y-auto pr-3');
        const bioP = el('p', 'whitespace-pre-line');
        bioP.textContent = person.biography;
        bioBox.appendChild(bioP);
        info.append(bioTitle, bioBox);
      }

      card.appendChild(info);
      wrapper.appendChild(card);

      const gridHeader = el('div', 'mb-5 flex items-center justify-between flex-wrap gap-2');
      gridHeader.appendChild(createSectionHeading('Known Works & Filmography'));
      if (data.totalWorks) {
        const count = el('span', 'text-xs font-semibold text-zinc-400 bg-zinc-900/80 px-3 py-1 rounded-full border border-white/5');
        count.textContent = `${data.totalWorks} total titles`;
        gridHeader.appendChild(count);
      }
      wrapper.appendChild(gridHeader);

      const grid = el('div', 'media-grid');
      (data.works || []).forEach((w) => {
        grid.appendChild(
          createMediaCard(w, {
            forcedType: w.media_type,
            subtitleOverride: w.character ? `as ${w.character}` : undefined,
          })
        );
      });
      wrapper.appendChild(grid);

      let page = 1;
      let loading = false;
      let hasMore = Boolean(data.hasMore);

      const loadWrap = el('div', 'mt-10 text-center flex justify-center');
      const loadBtn = el('button', 'px-8 py-3.5 rounded-2xl glass-card hover:bg-zinc-800 text-rose-400 font-bold text-xs border border-white/10 shadow-lg hover:border-rose-500/50 transition flex items-center gap-2.5', { type: 'button' });
      const loadLabel = el('span');
      loadLabel.textContent = hasMore ? 'Show More Titles' : 'All Works Loaded';
      if (!hasMore) loadBtn.classList.add('opacity-60', 'pointer-events-none');
      const spinner = el('span', 'hidden w-4 h-4 border-2 border-rose-500 border-t-transparent rounded-full animate-spin');
      loadBtn.append(loadLabel, spinner);
      loadWrap.appendChild(loadBtn);
      wrapper.appendChild(loadWrap);

      const loadNext = async () => {
        if (loading || !hasMore) return;
        loading = true;
        spinner.classList.remove('hidden');
        page += 1;
        try {
          const r = await fetch(`/api/actor/${encodeURIComponent(route.personId)}?page=${page}`);
          const next = await r.json();
          if (reqId !== routeRequestId) return;
          (next.works || []).forEach((w) => {
            grid.appendChild(
              createMediaCard(w, {
                forcedType: w.media_type,
                subtitleOverride: w.character ? `as ${w.character}` : undefined,
              })
            );
          });
          hasMore = Boolean(next.hasMore);
          if (!hasMore) {
            loadLabel.textContent = 'All Works Loaded';
            loadBtn.classList.add('opacity-60', 'pointer-events-none');
          }
        } finally {
          loading = false;
          spinner.classList.add('hidden');
        }
      };

      loadBtn.addEventListener('click', loadNext);
      if ('IntersectionObserver' in window) {
        const observer = new IntersectionObserver((entries) => {
          if (entries.some((entry) => entry.isIntersecting)) loadNext();
        }, { rootMargin: '500px 0px' });
        observer.observe(loadWrap);
        activeCleanup = () => observer.disconnect();
      } else {
        const onScroll = () => {
          if (window.innerHeight + window.scrollY >= document.body.offsetHeight - 500) {
            loadNext();
          }
        };
        window.addEventListener('scroll', onScroll, { passive: true });
        activeCleanup = () => window.removeEventListener('scroll', onScroll);
      }
    }

    mainEl.replaceChildren(wrapper);
  }

  // --- Watchlist View ---
  function renderWatchlistView() {
    const wrapper = el('div', 'max-w-[1500px] mx-auto py-1 animate-fade-in');

    const header = el('div', 'flex flex-wrap items-center justify-between gap-4 mb-7');
    const left = el('div');
    const h1 = el('h1', 'text-2xl sm:text-3xl font-display font-black text-white flex items-center gap-2.5');
    h1.append(el('span', 'w-1.5 h-7 bg-rose-500 rounded-full shadow-glow-sm'), document.createTextNode('My Saved Watchlist ❤️'));
    const subtext = el('p', 'text-zinc-400 text-xs mt-1');
    left.append(h1, subtext);

    const clearBtn = el('button', 'px-3.5 py-1.5 rounded-xl glass-pill hover:bg-rose-600/20 hover:border-rose-500/40 text-rose-400 font-bold text-xs transition flex items-center gap-1.5 border border-white/10', { type: 'button' });
    clearBtn.textContent = '🗑️ Clear All';
    header.append(left, clearBtn);
    wrapper.appendChild(header);

    const grid = el('div', 'media-grid');
    const emptyBox = el('div', 'hidden text-center py-16 glass-card rounded-3xl border border-white/10 p-8 max-w-xl mx-auto shadow-glass');
    emptyBox.innerHTML = `
      <div class="w-20 h-20 rounded-2xl bg-zinc-900/80 border border-rose-500/30 flex items-center justify-center mx-auto mb-4 shadow-glow-sm p-3">
        <img src="/assets/icon.png" class="w-14 h-14" alt="StreamHUB" />
      </div>
      <h2 class="text-xl font-display font-bold text-white mb-2">Your Watchlist is Empty</h2>
      <p class="text-zinc-400 text-xs leading-relaxed max-w-md mx-auto mb-6">
        You haven't saved any movies or TV series yet. Browse the catalog and click <span class="text-rose-400 font-semibold">"Add to Watchlist"</span> on any title.
      </p>
      <a href="#/" class="inline-flex items-center gap-2 px-6 py-3 bg-gradient-to-r from-red-600 to-rose-600 hover:from-red-500 hover:to-rose-500 text-white font-bold rounded-2xl text-xs uppercase tracking-wider transition shadow-glow-sm">
        <span>Explore Trending Titles</span>
      </a>
    `;

    const draw = () => {
      const list = readLocalArray('streamhub_watchlist');
      grid.replaceChildren();
      if (list.length === 0) {
        subtext.textContent = '0 titles saved in your library';
        clearBtn.classList.add('hidden');
        emptyBox.classList.remove('hidden');
        return;
      }
      emptyBox.classList.add('hidden');
      clearBtn.classList.remove('hidden');
      subtext.textContent = `${list.length} title${list.length > 1 ? 's' : ''} saved in your library`;

      list.forEach((item) => {
        grid.appendChild(
          createMediaCard(item, {
            forcedType: item.media_type || 'movie',
            onRemove: () => {
              const updated = readLocalArray('streamhub_watchlist').filter((x) => String(x.id) !== String(item.id));
              writeLocalArray('streamhub_watchlist', updated);
              updateWatchlistCounter();
              draw();
            },
          })
        );
      });
    };

    clearBtn.addEventListener('click', () => {
      const modal = document.getElementById('confirm-modal');
      const okBtn = document.getElementById('confirm-ok-btn');
      const cancelBtn = document.getElementById('confirm-cancel-btn');
      modal.classList.remove('hidden');

      const closeModal = () => modal.classList.add('hidden');
      cancelBtn.onclick = closeModal;
      okBtn.onclick = () => {
        writeLocalArray('streamhub_watchlist', []);
        updateWatchlistCounter();
        draw();
        closeModal();
      };
    });

    draw();
    wrapper.append(grid, emptyBox);
    mainEl.replaceChildren(wrapper);
  }

  // --- Anime Release Calendar View ---
  function formatCalendarCountdown(airingAtSec) {
    const diffSec = Math.floor(airingAtSec - Date.now() / 1000);
    if (diffSec <= 0) {
      const agoMin = Math.max(1, Math.floor(Math.abs(diffSec) / 60));
      if (agoMin < 60) return `Aired ${agoMin}m ago`;
      const agoHr = Math.floor(agoMin / 60);
      return `Aired ${agoHr}h ago`;
    }
    const days = Math.floor(diffSec / 86400);
    const hrs = Math.floor((diffSec % 86400) / 3600);
    const mins = Math.floor((diffSec % 3600) / 60);
    if (days > 0) return `in ${days}d ${hrs}h`;
    if (hrs > 0) return `in ${hrs}h ${mins}m`;
    return `in ${Math.max(1, mins)}m`;
  }

  function formatCalendarDateKey(dateObj) {
    const y = dateObj.getFullYear();
    const m = String(dateObj.getMonth() + 1).padStart(2, '0');
    const d = String(dateObj.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function formatCalendarDayLabel(dayKey) {
    const now = new Date();
    const todayKey = formatCalendarDateKey(now);
    const tomorrow = new Date(now);
    tomorrow.setDate(now.getDate() + 1);
    const tomorrowKey = formatCalendarDateKey(tomorrow);
    if (dayKey === todayKey) return 'Today';
    if (dayKey === tomorrowKey) return 'Tomorrow';
    const [y, m, d] = dayKey.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    return dt.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
  }

  function formatStartDate(startDate, season, seasonYear) {
    if (startDate && startDate.year) {
      const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
      if (startDate.month && startDate.day) {
        return `${months[startDate.month - 1]} ${startDate.day}, ${startDate.year}`;
      }
      if (startDate.month) {
        return `${months[startDate.month - 1]} ${startDate.year}`;
      }
      if (season) {
        const s = season.charAt(0) + season.slice(1).toLowerCase();
        return `${s} ${startDate.year}`;
      }
      return String(startDate.year);
    }
    if (season && seasonYear) {
      const s = season.charAt(0) + season.slice(1).toLowerCase();
      return `${s} ${seasonYear}`;
    }
    return 'Date TBA';
  }

  function buildCalendarCard(media, { badgeOverride = null, subtitleOverride = null, episodeHint = null } = {}) {
    const isMovie = media.format === 'MOVIE';
    const mediaType = isMovie ? 'movie' : 'tv';
    const matched = findAniListEntry({
      anilistId: media.anilistId,
      title: media.title,
      originalTitle: media.titleRomaji,
      year: media.startDate?.year || media.seasonYear,
      mediaType,
    });

    const opts = createAnimeCardOptions(
      {
        id: media.anilistId,
        title: media.title,
        original_title: media.titleRomaji,
        release_date: media.startDate?.year ? `${media.startDate.year}-01-01` : '',
        vote_average: media.averageScore,
        media_type: mediaType,
        is_anime: true,
      },
      mediaType,
      {
        posterUrl: media.coverImage,
        badgeLabel: badgeOverride || (isMovie ? 'Movie' : 'TV Series'),
        subtitleOverride,
        onClick: () => {
          const episodeQuery = !isMovie && episodeHint ? `?episode=${Math.max(1, episodeHint)}` : '';
          window.location.hash = `#/watch/anime/${encodeURIComponent(media.anilistId)}${episodeQuery}`;
        },
      }
    );

    // Override the quick-save footer to use the exact AniList ID directly (even faster & 100% accurate!)
    if (opts.footerNode) {
      const btn = opts.footerNode.querySelector('button');
      if (btn) {
        let currentEntry = matched;
        const wrap = opts.footerNode;
        const cloneBtn = btn.cloneNode(true);
        btn.replaceWith(cloneBtn);

        const refreshBtn = (entry) => {
          const m = entry ? ANILIST_STATUS_BY_KEY[entry.status] : null;
          cloneBtn.className = `w-full px-2.5 py-1.5 rounded-xl text-[10px] font-extrabold uppercase tracking-wider border transition flex items-center justify-center gap-1.5 ${
            m
              ? m.badgeClass
              : 'bg-zinc-900/90 hover:bg-sky-500/20 text-zinc-300 hover:text-sky-200 border-white/10 hover:border-sky-400/40'
          }`;
          cloneBtn.replaceChildren();
          if (m) {
            cloneBtn.append(el('span', 'w-1.5 h-1.5 rounded-full bg-white'), document.createTextNode(`${m.label} ▾`));
          } else {
            cloneBtn.textContent = '+ AniList ▾';
          }
        };
        refreshBtn(currentEntry);

        cloneBtn.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          if (!anilistState.connected) {
            openAniListModal();
            return;
          }
          if (openQuickMenuEl && openQuickMenuEl.parentElement === wrap) {
            closeQuickMenu();
            return;
          }
          closeQuickMenu();
          const menu = el('div', 'anilist-quick-menu absolute left-0 right-0 bottom-full mb-1.5 rounded-xl p-1.5 z-40 flex flex-col gap-1');
          ANILIST_STATUS_OPTIONS.forEach((opt) => {
            const isCurrent = Boolean(currentEntry && currentEntry.status === opt.key);
            const optBtn = el(
              'button',
              `w-full px-2.5 py-1.5 rounded-lg text-[11px] font-bold text-left flex items-center justify-between transition ${
                isCurrent ? opt.badgeClass : 'text-zinc-200 hover:bg-white/10'
              }`,
              { type: 'button' }
            );
            const leftPart = el('span', 'flex items-center gap-2');
            leftPart.append(el('span', `w-2 h-2 rounded-full ${isCurrent ? 'bg-white' : opt.dotClass}`), document.createTextNode(opt.label));
            optBtn.appendChild(leftPart);
            if (isCurrent) {
              const check = el('span', 'text-[10px]');
              check.textContent = '✓';
              optBtn.appendChild(check);
            }
            optBtn.addEventListener('click', async (ev) => {
              ev.preventDefault();
              ev.stopPropagation();
              closeQuickMenu();
              cloneBtn.textContent = 'Saving...';
              cloneBtn.disabled = true;
              try {
                currentEntry = await saveAniListStatus({
                  meta: {
                    anilistId: media.anilistId,
                    mediaType,
                    title: media.title,
                    originalTitle: media.titleRomaji,
                    year: media.startDate?.year || media.seasonYear,
                    totalEpisodes: media.episodes || (isMovie ? 1 : null),
                  },
                  status: opt.key,
                  currentEntry,
                });
              } finally {
                cloneBtn.disabled = false;
                refreshBtn(currentEntry);
              }
            });
            menu.appendChild(optBtn);
          });
          wrap.appendChild(menu);
          openQuickMenuEl = menu;
        });
      }
    }

    return createMediaCard(
      {
        id: media.anilistId,
        title: media.title,
        media_type: mediaType,
        vote_average: media.averageScore,
        is_anime: true,
      },
      opts
    );
  }

  async function renderCalendarView(route, reqId, forceRefresh = false) {
    mainEl.replaceChildren(createLoadingState('Loading anime release calendar...'));

    const res = await fetch(`/api/anime/calendar${forceRefresh ? '?refresh=1' : ''}`);
    if (!res.ok) throw new Error('Could not load release calendar');
    const data = await res.json();
    if (reqId !== routeRequestId) return;

    const activeFilter = route.filter || 'all';
    const onlyMine = Boolean(route.mine && anilistState.connected);
    const activeDay = route.day || 'all';

    const trackedIds = new Set(
      (anilistState.entries || []).map((e) => Number(e.anilistId))
    );
    const passesMine = (media) =>
      shouldShowAnime(media) && (!onlyMine || trackedIds.has(Number(media.anilistId)));

    const container = el('div', 'animate-fade-in');

    // Header Row
    const headerBar = el('div', 'mb-5 flex flex-wrap items-center justify-between gap-3');
    const titleWrap = el('div', 'flex items-center gap-2.5 flex-wrap');
    titleWrap.append(el('span', 'w-1.5 h-7 bg-sky-500 rounded-full'));
    const h1 = el('h1', 'text-2xl sm:text-3xl font-display font-black text-white tracking-tight');
    h1.textContent = 'Release Calendar';
    const sourceBadge = el('span', 'px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider bg-sky-500/20 text-sky-300 border border-sky-400/35');
    sourceBadge.textContent = 'Powered by AniList';
    titleWrap.append(h1, sourceBadge);

    // Filter Pills: All | TV Series | Movies | My AniList Only | Refresh
    const controls = el('div', 'flex flex-wrap items-center gap-2');
    const filterPills = el('div', 'flex items-center gap-1 bg-zinc-900/80 p-1 rounded-xl border border-white/10');
    const buildCalHref = ({ filter = activeFilter, mine = onlyMine, day = activeDay }) => {
      const qs = [];
      if (filter && filter !== 'all') qs.push(`filter=${encodeURIComponent(filter)}`);
      if (mine) qs.push('mine=1');
      if (day && day !== 'all') qs.push(`day=${encodeURIComponent(day)}`);
      return `#/calendar${qs.length ? `?${qs.join('&')}` : ''}`;
    };

    [
      ['all', 'All'],
      ['tv', 'TV Series'],
      ['movie', 'Movies'],
    ].forEach(([key, label]) => {
      const active = activeFilter === key;
      const a = el(
        'a',
        `px-3 py-1.5 rounded-lg text-xs font-bold transition whitespace-nowrap ${
          active
            ? 'bg-gradient-to-r from-sky-500 to-blue-600 text-white shadow-sm'
            : 'text-zinc-400 hover:text-white hover:bg-white/5'
        }`,
        { href: buildCalHref({ filter: key }) }
      );
      a.textContent = label;
      filterPills.appendChild(a);
    });
    controls.appendChild(filterPills);

    if (anilistState.connected) {
      const mineToggle = el(
        'a',
        `px-3 py-2 rounded-xl text-xs font-bold border transition whitespace-nowrap ${
          onlyMine
            ? 'bg-violet-500/25 border-violet-400/60 text-violet-100'
            : 'glass-pill border-white/10 text-zinc-300 hover:text-white'
        }`,
        { href: buildCalHref({ mine: !onlyMine }) }
      );
      mineToggle.textContent = onlyMine ? '✓ My AniList Only' : 'My AniList Only';
      controls.appendChild(mineToggle);
    }

    const refreshBtn = el('button', 'px-3 py-2 rounded-xl glass-pill text-xs font-bold text-zinc-300 hover:text-white border border-white/10 transition', { type: 'button', title: 'Refresh release schedule' });
    refreshBtn.textContent = '↻ Refresh';
    refreshBtn.addEventListener('click', () => {
      renderCalendarView(route, ++routeRequestId, true);
    });
    controls.appendChild(refreshBtn);

    headerBar.append(titleWrap, controls);
    container.appendChild(headerBar);

    // Compact AniList banner so users know they can track upcoming titles
    container.appendChild(buildAniListAccountBar({ subtype: 'calendar', liststatus: 'PLANNING' }));

    const wantTv = activeFilter === 'all' || activeFilter === 'tv';
    const wantMovies = activeFilter === 'all' || activeFilter === 'movie';

    let renderedAnything = false;

    // 1. This Week's Airing Episodes (TV Series)
    if (wantTv) {
      const weekEntries = (data.airingWeek || []).filter((entry) => passesMine(entry.media));
      const dayGroups = new Map();
      weekEntries.forEach((entry) => {
        const dt = new Date(entry.airingAt * 1000);
        const dayKey = formatCalendarDateKey(dt);
        if (!dayGroups.has(dayKey)) dayGroups.set(dayKey, []);
        dayGroups.get(dayKey).push(entry);
      });

      const dayKeys = Array.from(dayGroups.keys()).sort();

      const airingSec = el('section', 'mb-10 sm:mb-12');
      airingSec.appendChild(
        createSectionHeading(
          'Airing This Week (TV Series)',
          'Live episode release schedule shown in your local timezone.'
        )
      );

      if (dayKeys.length > 0) {
        renderedAnything = true;
        const dayBar = el('div', 'flex items-center gap-2 mb-5 overflow-x-auto no-scrollbar pb-1');
        const allDayPill = el(
          'a',
          `px-3.5 py-1.5 rounded-full text-xs font-bold border transition whitespace-nowrap shrink-0 ${
            activeDay === 'all'
              ? 'bg-sky-500/25 border-sky-400/60 text-white'
              : 'glass-pill border-white/10 text-zinc-300 hover:text-white'
          }`,
          { href: buildCalHref({ day: 'all' }) }
        );
        allDayPill.textContent = `All 7 Days (${weekEntries.length})`;
        dayBar.appendChild(allDayPill);

        dayKeys.forEach((dk) => {
          const count = dayGroups.get(dk).length;
          const isDayActive = activeDay === dk;
          const pill = el(
            'a',
            `px-3.5 py-1.5 rounded-full text-xs font-bold border transition whitespace-nowrap shrink-0 ${
              isDayActive
                ? 'bg-sky-500/25 border-sky-400/60 text-white'
                : 'glass-pill border-white/10 text-zinc-300 hover:text-white'
            }`,
            { href: buildCalHref({ day: dk }) }
          );
          pill.textContent = `${formatCalendarDayLabel(dk)} (${count})`;
          dayBar.appendChild(pill);
        });
        airingSec.appendChild(dayBar);

        const keysToShow = activeDay !== 'all' && dayGroups.has(activeDay) ? [activeDay] : dayKeys;
        keysToShow.forEach((dk) => {
          const groupItems = dayGroups.get(dk) || [];
          const dayWrap = el('div', 'mb-8');
          const dayHeading = el('h3', 'text-sm sm:text-base font-display font-bold text-sky-300 mb-3 flex items-center gap-2');
          dayHeading.append(el('span', 'w-2 h-2 rounded-full bg-sky-400'), document.createTextNode(`${formatCalendarDayLabel(dk)} · ${groupItems.length} episode${groupItems.length === 1 ? '' : 's'}`));
          dayWrap.appendChild(dayHeading);

          const grid = el('div', 'media-grid');
          groupItems.forEach((s) => {
            const dt = new Date(s.airingAt * 1000);
            const timeStr = dt.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
            const countdown = formatCalendarCountdown(s.airingAt);
            const epText = `EP ${s.episode}`;
            grid.appendChild(
              buildCalendarCard(s.media, {
                badgeOverride: epText,
                subtitleOverride: `${timeStr} • ${countdown}`,
                episodeHint: s.episode,
              })
            );
          });
          dayWrap.appendChild(grid);
          airingSec.appendChild(dayWrap);
        });
      } else {
        const emptyMsg = el('div', 'glass-card rounded-2xl p-6 border border-white/10 text-xs text-zinc-400');
        emptyMsg.textContent = onlyMine
          ? 'None of your tracked AniList shows have new episodes airing in the next 7 days.'
          : 'No airing episodes found for this window.';
        airingSec.appendChild(emptyMsg);
      }

      container.appendChild(airingSec);
    }

    // 2. Upcoming Anime Movies
    if (wantMovies) {
      const movies = (data.upcomingMovies || []).filter(passesMine);
      const movieSec = el('section', 'mb-10 sm:mb-12');
      movieSec.appendChild(
        createSectionHeading(
          'Upcoming Anime Movies',
          'Most anticipated anime films coming soon — mark them as Planning to save them to AniList.'
        )
      );

      if (movies.length > 0) {
        renderedAnything = true;
        const grid = el('div', 'media-grid');
        movies.forEach((m) => {
          const releaseLabel = formatStartDate(m.startDate, m.season, m.seasonYear);
          grid.appendChild(
            buildCalendarCard(m, {
              badgeOverride: 'Movie',
              subtitleOverride: `Release: ${releaseLabel}`,
            })
          );
        });
        movieSec.appendChild(grid);
      } else {
        const emptyMsg = el('div', 'glass-card rounded-2xl p-6 border border-white/10 text-xs text-zinc-400');
        emptyMsg.textContent = onlyMine
          ? 'None of your tracked AniList movies are currently unreleased.'
          : 'No upcoming anime movies found right now.';
        movieSec.appendChild(emptyMsg);
      }

      container.appendChild(movieSec);
    }

    // 3. Upcoming Anime TV Series (Next Seasons / Coming Soon)
    if (wantTv) {
      const upcomingTv = (data.upcomingTv || []).filter(passesMine);
      const upSec = el('section', 'mb-10 sm:mb-12');
      upSec.appendChild(
        createSectionHeading(
          'Upcoming Anime TV Series',
          'Announced upcoming seasons and new anime series.'
        )
      );

      if (upcomingTv.length > 0) {
        renderedAnything = true;
        const grid = el('div', 'media-grid');
        upcomingTv.forEach((tv) => {
          const releaseLabel = formatStartDate(tv.startDate, tv.season, tv.seasonYear);
          grid.appendChild(
            buildCalendarCard(tv, {
              badgeOverride: tv.format === 'ONA' ? 'ONA' : 'TV Series',
              subtitleOverride: `Starts: ${releaseLabel}`,
            })
          );
        });
        upSec.appendChild(grid);
      } else {
        const emptyMsg = el('div', 'glass-card rounded-2xl p-6 border border-white/10 text-xs text-zinc-400');
        emptyMsg.textContent = onlyMine
          ? 'None of your tracked AniList series are waiting to premiere.'
          : 'No upcoming anime TV series found right now.';
        upSec.appendChild(emptyMsg);
      }

      container.appendChild(upSec);
    }

    if (!renderedAnything && onlyMine) {
      const tip = el('div', 'text-center py-6');
      const clearMine = el('a', 'inline-block px-5 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold transition', { href: buildCalHref({ mine: false }) });
      clearMine.textContent = 'Show Full Release Calendar';
      tip.appendChild(clearMine);
      container.appendChild(tip);
    }

    mainEl.replaceChildren(container);
  }

  // --- Router Dispatcher ---
  async function handleRouteChange() {
    const route = parseRoute();
    const currentHash = window.location.hash || '#/';
    const previousRouteName = lastRenderedRouteName;
    let restoreScrollY = null;
    let restorePageCount = 1;

    if (route.name === 'watch') {
      if (previousRouteName === 'home' &&
          (!catalogReturnState || catalogReturnState.catalogHash !== lastRenderedRouteHash)) {
        catalogReturnState = {
          catalogHash: lastRenderedRouteHash || '#/',
          scrollY: window.scrollY,
          page: lastCatalogPage,
          watchHash: currentHash,
        };
      } else if (previousRouteName === 'watch' && catalogReturnState) {
        catalogReturnState.watchHash = currentHash;
      }
      if (catalogReturnState) catalogReturnState.watchHash = currentHash;
    } else if (route.name === 'home' &&
               previousRouteName === 'watch' &&
               catalogReturnState?.catalogHash === currentHash) {
      restoreScrollY = catalogReturnState.scrollY;
      restorePageCount = catalogReturnState.page || 1;
      catalogReturnState = null;
    } else if (route.name !== 'watch') {
      catalogReturnState = null;
    }

    lastRenderedRouteName = route.name;
    lastRenderedRouteHash = currentHash;

    if (typeof activeCleanup === 'function') {
      activeCleanup();
      activeCleanup = null;
    }
    if (searchDropdown) searchDropdown.classList.add('hidden');
    window.scrollTo({ top: 0, behavior: 'instant' });

    const reqId = ++routeRequestId;
    updateHeaderHighlight(route);

    try {
      if (route.name === 'watch') {
        await renderWatchView(route, reqId);
      } else if (route.name === 'actor') {
        await renderActorView(route, reqId);
      } else if (route.name === 'watchlist') {
        renderWatchlistView();
      } else if (route.name === 'calendar') {
        await renderCalendarView(route, reqId);
      } else {
        await renderHomeView(route, reqId, restorePageCount, restoreScrollY);
      }
    } catch (err) {
      console.error('Route render failed:', err);
      const errBox = el('div', 'text-center py-20 glass-card rounded-2xl border border-white/10 p-6 max-w-md mx-auto');
      errBox.innerHTML = '<div class="text-3xl mb-3">⚠️</div><p class="text-sm font-bold text-white mb-2">Unable to load data</p>';
      const errorMessage = el('p', 'text-xs text-zinc-400 mb-4');
      errorMessage.textContent = err.message || 'Please check your internet connection and try again.';
      errBox.appendChild(errorMessage);
      const retry = el('button', 'px-5 py-2 rounded-xl bg-rose-600 text-xs font-bold text-white', { type: 'button' });
      retry.textContent = 'Retry';
      retry.addEventListener('click', handleRouteChange);
      errBox.appendChild(retry);
      mainEl.replaceChildren(errBox);
    } finally {
      if (restoreScrollY !== null) {
        window.requestAnimationFrame(() => {
          if (reqId === routeRequestId) {
            window.scrollTo({ top: restoreScrollY, behavior: 'instant' });
          }
        });
      }
    }
  }

  // --- Header Initialization (Genres, Search, Back/Forward) ---
  function initHeader() {
    renderGenreBar('all', '');

    document.getElementById('nav-back-btn').addEventListener('click', () => window.history.back());
    document.getElementById('nav-forward-btn').addEventListener('click', () => window.history.forward());

    const adBtn = document.getElementById('adblock-btn');
    const adCount = document.getElementById('adblock-count');
    const adController = document.getElementById('adblock-controller');
    const adPanel = document.getElementById('adblock-panel');
    const adPanelStatus = document.getElementById('adblock-panel-status');
    const adBlockedCount = document.getElementById('adblock-blocked-count');
    const adLastHost = document.getElementById('adblock-last-host');
    const adToggleBtn = document.getElementById('adblock-toggle-btn');
    const adResetBtn = document.getElementById('adblock-reset-btn');
    const setAdPanelOpen = (isOpen) => {
      if (!adPanel || !adBtn) return;
      adPanel.classList.toggle('hidden', !isOpen);
      adBtn.setAttribute('aria-expanded', String(isOpen));
    };
    const syncAdBlockUi = (stats) => {
      if (!adBtn || !adCount || !stats) return;
      const isOn = Boolean(stats.enabled);
      const blockedCount = Number(stats.blockedCount) || 0;
      adBtn.className = `flex items-center gap-1.5 px-2.5 sm:px-3 py-2 rounded-xl text-xs font-bold transition border shadow-sm active:scale-95 shrink-0 ${
        isOn
          ? 'bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25 border-emerald-500/35'
          : 'bg-zinc-900/80 text-zinc-400 hover:text-white border-white/10'
      }`;
      adCount.className = `px-1.5 py-0.2 text-[10px] font-extrabold rounded-full ${
        isOn ? 'bg-emerald-500/25 text-emerald-200' : 'bg-zinc-800 text-zinc-400'
      }`;
      adCount.textContent = isOn ? (blockedCount > 0 ? String(blockedCount) : 'ON') : 'OFF';
      adBtn.title = `Ad Blocker Controller — filters ${isOn ? 'on' : 'paused'}; ${blockedCount} blocked`;
      adBtn.setAttribute('aria-label', `Ad Blocker Controller, filters ${isOn ? 'on' : 'paused'}, ${blockedCount} blocked`);
      if (adPanelStatus) {
        adPanelStatus.textContent = isOn ? 'Filter protection is on' : 'Filter protection is paused';
        adPanelStatus.className = `mt-1 text-[11px] ${isOn ? 'text-emerald-300' : 'text-amber-300'}`;
      }
      if (adBlockedCount) adBlockedCount.textContent = blockedCount.toLocaleString();
      if (adLastHost) adLastHost.textContent = stats.lastBlockedHost || 'None yet';
      if (adToggleBtn) {
        adToggleBtn.textContent = isOn ? 'Pause Filters' : 'Resume Filters';
        adToggleBtn.setAttribute('aria-pressed', String(isOn));
      }
      if (adResetBtn) adResetBtn.disabled = blockedCount === 0;
    };

    adBtn?.addEventListener('click', () => {
      setAdPanelOpen(adPanel?.classList.contains('hidden'));
    });

    if (window.streamHub) {
      if (adBtn && window.streamHub.getAdBlockStats) {
        window.streamHub.getAdBlockStats().then(syncAdBlockUi).catch((err) => {
          console.error('Could not load ad blocker status:', err);
        });
        window.streamHub.onAdBlockStats(syncAdBlockUi);
        adToggleBtn?.addEventListener('click', async () => {
          try {
            syncAdBlockUi(await window.streamHub.toggleAdBlock());
          } catch (err) {
            console.error('Could not toggle ad blocker:', err);
          }
        });
        adResetBtn?.addEventListener('click', async () => {
          try {
            syncAdBlockUi(await window.streamHub.resetAdBlockStats());
          } catch (err) {
            console.error('Could not reset ad blocker stats:', err);
          }
        });
      }
      document.getElementById('tmdb-link-btn').addEventListener('click', () => {
        window.streamHub.openExternal('https://www.themoviedb.org/');
      });
    }
    document.addEventListener('click', (e) => {
      if (adController && !adController.contains(e.target)) setAdPanelOpen(false);
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && adPanel && !adPanel.classList.contains('hidden')) {
        setAdPanelOpen(false);
        adBtn?.focus();
      }
    });

    // Search form & live suggestions
    document.getElementById('search-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const q = (searchInput.value || '').trim();
      const route = parseRoute();
      const activeType = route.name === 'home' && route.type && route.type !== 'all' ? route.type : null;
      if (!q) {
        window.location.hash = activeType ? `#/?type=${encodeURIComponent(activeType)}` : '#/';
        return;
      }
      searchDropdown.classList.add('hidden');
      window.location.hash = activeType
        ? `#/?type=${encodeURIComponent(activeType)}&q=${encodeURIComponent(q)}`
        : `#/?q=${encodeURIComponent(q)}`;
    });

    let debounceTimer;
    let searchRequestId = 0;
    searchInput.addEventListener('input', (e) => {
      const q = e.target.value.trim();
      const requestId = ++searchRequestId;
      clearTimeout(debounceTimer);
      if (q.length < 2) {
        searchDropdown.classList.add('hidden');
        searchIcon.classList.remove('hidden');
        searchSpinner.classList.add('hidden');
        return;
      }

      searchDropdown.classList.add('hidden');
      searchIcon.classList.add('hidden');
      searchSpinner.classList.remove('hidden');

      debounceTimer = setTimeout(async () => {
        try {
          const searchRoute = parseRoute();
          const animeSearch = searchRoute.name === 'home' && searchRoute.type === 'anime';
          const r = await fetch(
            animeSearch
              ? `/api/anime/search?q=${encodeURIComponent(q)}&subtype=${encodeURIComponent(searchRoute.subtype || 'all')}&genre=${encodeURIComponent(searchRoute.genre)}`
              : `/api/search?q=${encodeURIComponent(q)}&type=${encodeURIComponent(searchRoute.name === 'home' ? searchRoute.type : 'all')}&limit=14`
          );
          if (!r.ok) throw new Error('Search request failed');
          const data = await r.json();
          if (requestId !== searchRequestId) return;
          searchDropdown.replaceChildren();
          const visibleResults = (data.results || [])
            .filter((item) => !(animeSearch || item.is_anime) || shouldShowAnime(item));

          if (visibleResults.length > 0) {
            visibleResults.slice(0, 14).forEach((item) => {
              const itemIsAnime = animeSearch || item.is_anime;
              const row = el('a', 'flex items-center gap-3 p-2.5 hover:bg-rose-600/20 transition group', {
                href: itemIsAnime
                  ? `#/watch/anime/${encodeURIComponent(item.anilistId || item.id)}`
                  : `#/watch/${encodeURIComponent(item.media_type)}/${encodeURIComponent(item.id)}`,
              });
              const thumb = el('div', 'w-10 h-14 bg-zinc-900 rounded-lg overflow-hidden shrink-0 border border-white/10');
              const poster = item.coverImage || item.poster_path;
              if (poster) {
                const posterSrc = /^https?:\/\//i.test(poster) ? poster : `${TMDB_IMG_W92}${poster}`;
                thumb.appendChild(el('img', 'w-full h-full object-cover', { src: posterSrc, alt: item.title }));
              } else {
                const ph = el('div', 'w-full h-full flex items-center justify-center text-zinc-600 text-[10px]');
                ph.textContent = 'No Pic';
                thumb.appendChild(ph);
              }
              const info = el('div', 'flex-grow min-w-0');
              const t = el('p', 'text-xs font-bold text-white group-hover:text-rose-400 truncate');
              t.textContent = item.title;
              const sub = el('div', 'flex items-center gap-2 text-[10px] text-zinc-400 mt-0.5');
              const typeSpan = el('span', `uppercase font-extrabold ${itemIsAnime ? 'text-violet-400' : 'text-rose-400'}`);
              typeSpan.textContent = itemIsAnime ? 'ANIME' : item.media_type;
              sub.appendChild(typeSpan);
              if (item.year) sub.appendChild(document.createTextNode(`• ${item.year}`));
              if (item.vote_average) {
                const star = el('span', 'text-amber-300');
                star.textContent = `⭐ ${item.vote_average}`;
                sub.appendChild(star);
              }
              info.append(t, sub);
              row.append(thumb, info);
              searchDropdown.appendChild(row);
            });
          } else {
            const noMatch = el('div', 'p-3 text-center text-xs text-zinc-400 font-medium');
            noMatch.textContent = `No matches found for "${q}"`;
            searchDropdown.appendChild(noMatch);
          }
          searchDropdown.classList.remove('hidden');
        } catch (err) {
          console.error('Search error:', err);
          if (requestId === searchRequestId) {
            const errorMessage = el('div', 'p-3 text-center text-xs text-rose-300 font-medium');
            errorMessage.textContent = 'Search is temporarily unavailable.';
            searchDropdown.replaceChildren(errorMessage);
            searchDropdown.classList.remove('hidden');
          }
        } finally {
          if (requestId === searchRequestId) {
            searchIcon.classList.remove('hidden');
            searchSpinner.classList.add('hidden');
          }
        }
      }, 300);
    });

    document.addEventListener('click', (e) => {
      if (!searchInput.contains(e.target) && !searchDropdown.contains(e.target)) {
        searchDropdown.classList.add('hidden');
      }
      if (openQuickMenuEl && !openQuickMenuEl.contains(e.target)) {
        closeQuickMenu();
      }
    });

    document.addEventListener('keydown', (e) => {
      const settingsModal = document.getElementById('settings-modal');
      if (e.key === '/'
        && (!settingsModal || settingsModal.classList.contains('hidden'))
        && document.activeElement.tagName !== 'INPUT'
        && document.activeElement.tagName !== 'TEXTAREA') {
        e.preventDefault();
        searchInput.focus();
      }
    });
  }

  function initSettings() {
    const openBtn = document.getElementById('settings-btn');
    const modal = document.getElementById('settings-modal');
    const form = document.getElementById('settings-form');
    const closeBtn = document.getElementById('settings-close-btn');
    const cancelBtn = document.getElementById('settings-cancel-btn');
    const saveBtn = document.getElementById('settings-save-btn');
    const errorEl = document.getElementById('settings-error');
    if (!openBtn || !modal || !form) return;

    const controls = {
      animeAudio: document.getElementById('settings-anime-audio'),
      preferredServer: document.getElementById('settings-preferred-server'),
      rememberContinueWatching: document.getElementById('settings-remember-progress'),
      showAdultAnime: document.getElementById('settings-show-adult'),
      includeAnimeExtras: document.getElementById('settings-include-extras'),
      defaultAnimeSection: document.getElementById('settings-anime-section'),
      cardDensity: document.getElementById('settings-card-density'),
      accentColor: document.getElementById('settings-accent-color'),
      reduceMotion: document.getElementById('settings-reduce-motion'),
      seasonalThemesEnabled: document.getElementById('settings-seasonal-themes'),
      seasonalTheme: document.getElementById('settings-seasonal-theme'),
    };

    const close = () => {
      modal.classList.add('hidden');
      openBtn.setAttribute('aria-expanded', 'false');
      openBtn.focus();
    };
    const populate = () => {
      Object.entries(controls).forEach(([key, control]) => {
        if (!control) return;
        if (control.type === 'checkbox') control.checked = Boolean(appPreferences[key]);
        else control.value = appPreferences[key];
      });
      if (controls.seasonalTheme) {
        controls.seasonalTheme.disabled = !appPreferences.seasonalThemesEnabled;
      }
    };

    controls.seasonalThemesEnabled?.addEventListener('change', () => {
      if (controls.seasonalTheme) {
        controls.seasonalTheme.disabled = !controls.seasonalThemesEnabled.checked;
      }
    });

    openBtn.setAttribute('aria-expanded', 'false');
    openBtn.setAttribute('aria-controls', 'settings-modal');
    openBtn.addEventListener('click', () => {
      populate();
      if (errorEl) {
        errorEl.textContent = '';
        errorEl.classList.add('hidden');
      }
      modal.classList.remove('hidden');
      openBtn.setAttribute('aria-expanded', 'true');
      controls.animeAudio?.focus();
    });
    closeBtn?.addEventListener('click', close);
    cancelBtn?.addEventListener('click', close);
    modal.addEventListener('click', (event) => {
      if (event.target === modal) close();
    });
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && !modal.classList.contains('hidden')) close();
    });

    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      const previous = appPreferences;
      const requested = normalizePreferences(Object.fromEntries(
        Object.entries(controls).map(([key, control]) => [
          key,
          control?.type === 'checkbox' ? control.checked : control?.value,
        ])
      ));
      if (saveBtn) saveBtn.disabled = true;
      if (errorEl) errorEl.classList.add('hidden');
      try {
        await saveAppPreferences(requested);
        close();
        const route = parseRoute();
        const animeSettingsChanged = previous.showAdultAnime !== requested.showAdultAnime
          || previous.includeAnimeExtras !== requested.includeAnimeExtras
          || previous.defaultAnimeSection !== requested.defaultAnimeSection;
        const refreshDiscovery = route.name === 'home'
          && (previous.rememberContinueWatching !== requested.rememberContinueWatching
            || (route.type === 'anime' && animeSettingsChanged)
            || (route.type === 'all' && Boolean(route.query) && animeSettingsChanged))
          || (route.name === 'calendar' && animeSettingsChanged);
        if (refreshDiscovery) await handleRouteChange();
        showToast({
          icon: '⚙️',
          title: 'Settings saved',
          message: 'Your preferences have been updated.',
          duration: 2600,
        });
      } catch (err) {
        if (errorEl) {
          errorEl.textContent = `Could not save settings: ${err.message || 'Unknown error.'}`;
          errorEl.classList.remove('hidden');
        }
      } finally {
        if (saveBtn) saveBtn.disabled = false;
      }
    });
  }

  // --- In-App Update & Patch Notes Controller ---
  function formatBytes(bytes) {
    if (!Number.isFinite(bytes) || bytes <= 0) return '';
    const mb = bytes / (1024 * 1024);
    return `${mb.toFixed(1)} MB`;
  }

  function initUpdater() {
    const toastClose = document.getElementById('app-toast-close');
    if (toastClose) toastClose.addEventListener('click', hideToast);

    const headerBtn = document.getElementById('update-available-btn');
    const headerPillLabel = document.getElementById('update-pill-label');
    const checkBtn = document.getElementById('check-updates-btn');
    const versionLabel = document.getElementById('app-version-label');

    const modal = document.getElementById('update-modal');
    const titleEl = document.getElementById('update-modal-title');
    const subtitleEl = document.getElementById('update-modal-subtitle');
    const closeBtn = document.getElementById('update-close-btn');
    const laterBtn = document.getElementById('update-later-btn');
    const versionRow = document.getElementById('update-version-row');
    const curBadge = document.getElementById('update-current-badge');
    const newBadge = document.getElementById('update-new-badge');
    const dateBadge = document.getElementById('update-date-badge');
    const statusBanner = document.getElementById('update-status-banner');
    const notesSection = document.getElementById('update-notes-section');
    const notesBody = document.getElementById('update-notes-body');
    const progressWrap = document.getElementById('update-progress-wrap');
    const progressLabel = document.getElementById('update-progress-label');
    const progressPct = document.getElementById('update-progress-pct');
    const progressBar = document.getElementById('update-progress-bar');
    const skipBtn = document.getElementById('update-skip-btn');
    const githubBtn = document.getElementById('update-github-btn');
    const folderBtn = document.getElementById('update-folder-btn');
    const primaryBtn = document.getElementById('update-primary-btn');

    if (!modal || !window.streamHub || !window.streamHub.getUpdateState) return;

    let latestState = null;

    const closeModal = () => modal.classList.add('hidden');
    const openModal = () => {
      if (latestState) renderModal(latestState);
      modal.classList.remove('hidden');
    };

    const renderModal = (state) => {
      if (!state) return;
      latestState = state;
      const info = state.updateInfo;
      const hasUpdate = Boolean(info);

      if (versionLabel && state.currentVersion) {
        versionLabel.textContent = `v${state.currentVersion}`;
      }

      // Header pulsing pill stays visible whenever a newer update exists
      if (headerBtn) {
        headerBtn.classList.toggle('hidden', !hasUpdate);
        if (hasUpdate && headerPillLabel) {
          headerPillLabel.textContent = `v${info.version}`;
        }
      }

      // Reset sections
      versionRow.classList.add('hidden');
      statusBanner.classList.add('hidden');
      notesSection.classList.add('hidden');
      progressWrap.classList.add('hidden');
      skipBtn.classList.add('hidden');
      githubBtn.classList.add('hidden');
      folderBtn.classList.add('hidden');
      primaryBtn.classList.add('hidden');
      primaryBtn.disabled = false;
      laterBtn.textContent = 'Close';

      if (state.status === 'checking') {
        titleEl.textContent = 'Checking for Updates';
        subtitleEl.textContent = `Current version: v${state.currentVersion}`;
        statusBanner.className = 'rounded-2xl p-3.5 text-xs mb-4 border flex items-center gap-2.5 bg-zinc-900/70 border-white/10 text-zinc-300';
        statusBanner.innerHTML = '<span class="w-4 h-4 border-2 border-violet-400 border-t-transparent rounded-full animate-spin shrink-0"></span><span>Contacting release server...</span>';
        statusBanner.classList.remove('hidden');
        return;
      }

      if (hasUpdate) {
        titleEl.textContent = info.title || `New Update v${info.version}`;
        subtitleEl.textContent = 'A newer version of StreamHUB is ready for you.';

        curBadge.textContent = `v${state.currentVersion}`;
        newBadge.textContent = `v${info.version}`;
        if (info.publishedAt) {
          const d = new Date(info.publishedAt);
          if (!Number.isNaN(d.getTime())) {
            dateBadge.textContent = d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
            dateBadge.classList.remove('hidden');
          } else {
            dateBadge.classList.add('hidden');
          }
        } else {
          dateBadge.classList.add('hidden');
        }
        versionRow.classList.remove('hidden');

        notesBody.replaceChildren(renderSafeMarkdown(info.notes));
        notesSection.classList.remove('hidden');
        notesSection.classList.add('flex');

        githubBtn.classList.remove('hidden');
        laterBtn.textContent = 'Later';

        if (state.status === 'downloading') {
          const pct = Math.max(0, Math.min(100, Number(state.downloadProgress) || 0));
          const sizeText = state.totalBytes
            ? `${formatBytes(state.bytesDownloaded)} / ${formatBytes(state.totalBytes)}`
            : formatBytes(state.bytesDownloaded);
          progressLabel.textContent = sizeText ? `Downloading (${sizeText})...` : 'Downloading update...';
          progressPct.textContent = `${pct}%`;
          progressBar.style.width = `${pct}%`;
          progressWrap.classList.remove('hidden');

          primaryBtn.textContent = 'Downloading...';
          primaryBtn.disabled = true;
          primaryBtn.classList.remove('hidden');
        } else if (state.status === 'downloaded') {
          statusBanner.className = 'rounded-2xl p-3.5 text-xs mb-4 border flex items-center gap-2.5 bg-emerald-500/15 border-emerald-500/35 text-emerald-200';
          statusBanner.textContent = `✅ Downloaded ${info.assetName || 'update'}. Ready to install!`;
          statusBanner.classList.remove('hidden');

          folderBtn.classList.remove('hidden');
          primaryBtn.textContent = state.isPortable ? 'Open New Version' : 'Install & Restart';
          primaryBtn.classList.remove('hidden');
        } else {
          skipBtn.classList.remove('hidden');
          primaryBtn.textContent = info.downloadUrl ? 'Download Update' : 'View Update';
          primaryBtn.classList.remove('hidden');
        }

        if (state.status === 'error' && state.error) {
          statusBanner.className = 'rounded-2xl p-3.5 text-xs mb-4 border flex items-center gap-2.5 bg-rose-500/15 border-rose-500/35 text-rose-200';
          statusBanner.textContent = `⚠️ ${state.error}`;
          statusBanner.classList.remove('hidden');
        }
        return;
      }

      if (state.status === 'up-to-date') {
        titleEl.textContent = "You're Up to Date!";
        subtitleEl.textContent = `StreamHUB v${state.currentVersion} is the latest version.`;
        statusBanner.className = 'rounded-2xl p-3.5 text-xs mb-4 border flex items-center gap-2.5 bg-emerald-500/15 border-emerald-500/35 text-emerald-200';
        statusBanner.textContent = '✅ No new updates are available right now.';
        statusBanner.classList.remove('hidden');
        return;
      }

      if (state.status === 'error') {
        titleEl.textContent = 'Update Check Failed';
        subtitleEl.textContent = `Current version: v${state.currentVersion}`;
        statusBanner.className = 'rounded-2xl p-3.5 text-xs mb-4 border flex items-center gap-2.5 bg-rose-500/15 border-rose-500/35 text-rose-200';
        statusBanner.textContent = `⚠️ ${state.error || 'Could not check for updates right now.'}`;
        statusBanner.classList.remove('hidden');
        primaryBtn.textContent = 'Try Again';
        primaryBtn.classList.remove('hidden');
      }
    };

    closeBtn.addEventListener('click', closeModal);
    laterBtn.addEventListener('click', closeModal);
    modal.addEventListener('click', (e) => {
      if (e.target === modal) closeModal();
    });

    headerBtn.addEventListener('click', openModal);

    if (checkBtn) {
      checkBtn.addEventListener('click', async () => {
        openModal();
        renderModal({ ...(latestState || { currentVersion: '1.0.0' }), status: 'checking', error: null });
        const next = await window.streamHub.checkForUpdates({ manual: true });
        renderModal(next);
      });
    }

    skipBtn.addEventListener('click', async () => {
      if (latestState && latestState.updateInfo) {
        await window.streamHub.dismissUpdate(latestState.updateInfo.version);
      }
      closeModal();
    });

    githubBtn.addEventListener('click', () => {
      window.streamHub.openUpdateRelease();
    });

    folderBtn.addEventListener('click', () => {
      window.streamHub.showUpdateInFolder();
    });

    primaryBtn.addEventListener('click', async () => {
      if (!latestState) return;
      if (latestState.status === 'downloaded') {
        const res = await window.streamHub.installUpdate();
        if (!res || !res.ok) {
          showToast({
            icon: '⚠️',
            title: 'Could not launch installer',
            message: (res && res.error) || 'Please try "Show in Folder".',
          });
        }
        return;
      }
      if (latestState.status === 'error' && !latestState.updateInfo) {
        const next = await window.streamHub.checkForUpdates({ manual: true });
        renderModal(next);
        return;
      }
      if (latestState.updateInfo) {
        await window.streamHub.downloadUpdate();
      }
    });

    window.streamHub.getVersion().then((v) => {
      if (versionLabel && v) versionLabel.textContent = `v${v}`;
    });
    window.streamHub.getUpdateState().then((state) => {
      if (state) renderModal(state);
    });
    window.streamHub.onUpdateState((state) => {
      renderModal(state);
    });
    window.streamHub.onUpdateAvailable(({ state, manual }) => {
      renderModal(state);
      const route = parseRoute();
      if (manual || route.name !== 'watch') {
        modal.classList.remove('hidden');
      } else if (state && state.updateInfo) {
        showToast({
          icon: '🚀',
          title: `StreamHUB v${state.updateInfo.version} Available!`,
          message: 'A new update with patch notes is ready whenever you finish watching.',
          duration: 12000,
          actions: [
            { label: 'View Patch Notes', primary: true, onClick: openModal },
            { label: 'Later', onClick: () => {} },
          ],
        });
      }
    });
  }

  function initAniList() {
    if (!window.streamHub || !window.streamHub.anilistGetState) return;

    const modal = document.getElementById('anilist-modal');
    const closeBtn = document.getElementById('anilist-close-btn');
    const devBtn = document.getElementById('anilist-open-dev-btn');
    const clientIdInput = document.getElementById('anilist-client-id-input');
    const oauthBtn = document.getElementById('anilist-oauth-login-btn');
    const tokenInput = document.getElementById('anilist-token-input');
    const tokenBtn = document.getElementById('anilist-token-login-btn');
    const profileBtn = document.getElementById('anilist-profile-btn');
    const syncBtn = document.getElementById('anilist-sync-btn');
    const logoutBtn = document.getElementById('anilist-logout-btn');
    const errBanner = document.getElementById('anilist-error-banner');

    if (!modal) return;

    const showErr = (msg) => {
      if (!errBanner) return;
      if (msg) {
        errBanner.textContent = `⚠️ ${msg}`;
        errBanner.classList.remove('hidden');
      } else {
        errBanner.classList.add('hidden');
      }
    };

    closeBtn.addEventListener('click', closeAniListModal);
    modal.addEventListener('click', (e) => {
      if (e.target === modal) closeAniListModal();
    });

    ['anilist-stat-watching-link', 'anilist-stat-planning-link', 'anilist-stat-completed-link'].forEach((id) => {
      const link = document.getElementById(id);
      if (link) link.addEventListener('click', closeAniListModal);
    });

    devBtn.addEventListener('click', () => {
      window.streamHub.anilistOpenDevSettings();
    });

    oauthBtn.addEventListener('click', async () => {
      showErr('');
      const clientId = (clientIdInput.value || '').trim();
      oauthBtn.disabled = true;
      oauthBtn.textContent = 'Opening AniList Sign In...';
      try {
        const res = await window.streamHub.anilistLoginPopup({ clientId });
        if (res && res.ok) {
          anilistState = res.state;
          renderAniListModal(anilistState);
          closeAniListModal();
          showToast({
            icon: '✅',
            title: 'Connected to AniList!',
            message: `Welcome, ${anilistState.user?.name || 'user'}! Your lists are synced.`,
            duration: 4000,
          });
          if (parseRoute().type === 'anime' || parseRoute().name === 'watch') {
            handleRouteChange();
          }
        } else if (res && res.error) {
          showErr(res.error);
        }
      } finally {
        oauthBtn.disabled = false;
        oauthBtn.textContent = 'Sign in with AniList';
      }
    });

    tokenBtn.addEventListener('click', async () => {
      showErr('');
      const token = (tokenInput.value || '').trim();
      if (!token) {
        showErr('Please paste an AniList access token first.');
        return;
      }
      tokenBtn.disabled = true;
      tokenBtn.textContent = 'Verifying...';
      try {
        const res = await window.streamHub.anilistLoginToken(token);
        if (res && res.ok) {
          tokenInput.value = '';
          anilistState = res.state;
          renderAniListModal(anilistState);
          closeAniListModal();
          showToast({
            icon: '✅',
            title: 'Connected to AniList!',
            message: `Welcome, ${anilistState.user?.name || 'user'}! Your lists are synced.`,
            duration: 4000,
          });
          if (parseRoute().type === 'anime' || parseRoute().name === 'watch') {
            handleRouteChange();
          }
        } else {
          showErr((res && res.error) || 'Invalid token.');
        }
      } finally {
        tokenBtn.disabled = false;
        tokenBtn.textContent = 'Connect with Token';
      }
    });

    profileBtn.addEventListener('click', () => {
      const url = anilistState.user?.siteUrl;
      if (url) window.streamHub.openExternal(url);
    });

    syncBtn.addEventListener('click', async () => {
      const next = await window.streamHub.anilistSync();
      if (next) {
        anilistState = next;
        renderAniListModal(anilistState);
        showToast({
          icon: '↻',
          title: 'AniList Synced',
          message: `${next.counts?.CURRENT || 0} Watching · ${next.counts?.PLANNING || 0} Planning · ${next.counts?.COMPLETED || 0} Complete`,
          duration: 3200,
        });
        if (parseRoute().type === 'anime') handleRouteChange();
      }
    });

    logoutBtn.addEventListener('click', async () => {
      const next = await window.streamHub.anilistLogout();
      if (next) {
        anilistState = next;
        renderAniListModal(anilistState);
        showToast({
          icon: '👋',
          title: 'Signed out of AniList',
          message: 'Your local StreamHUB library is untouched.',
          duration: 3200,
        });
        if (parseRoute().type === 'anime' || parseRoute().name === 'watch') handleRouteChange();
      }
    });

    window.streamHub.anilistGetState().then((state) => {
      if (state) {
        anilistState = state;
        renderAniListModal(state);
      }
    });

    window.streamHub.onAniListState((state) => {
      if (!state) return;
      anilistState = state;
      renderAniListModal(state);
    });
  }

  window.addEventListener('hashchange', handleRouteChange);
  window.addEventListener('storage', updateWatchlistCounter);

  window.addEventListener('DOMContentLoaded', async () => {
    loadLocalPreferences();
    initHeader();
    initSettings();
    initUpdater();
    initAniList();
    await hydrateLibraryFromDesktop();
    if (!window.location.hash) {
      window.location.hash = '#/';
    }
    handleRouteChange();
  });
})();

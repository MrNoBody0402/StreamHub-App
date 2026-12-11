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
  } = window.StreamComponents;

  const GENRE_LIST = [
    ['action', 'Action'],
    ['adventure', 'Adventure'],
    ['animation', 'Animation'],
    ['comedy', 'Comedy'],
    ['crime', 'Crime'],
    ['drama', 'Drama'],
    ['fantasy', 'Fantasy'],
    ['horror', 'Horror'],
    ['mystery', 'Mystery'],
    ['romance', 'Romance'],
    ['scifi', 'Sci-Fi'],
    ['thriller', 'Thriller'],
  ];

  const mainEl = document.getElementById('app-main');
  const searchInput = document.getElementById('search-input');
  const searchDropdown = document.getElementById('search-dropdown');
  const searchIcon = document.getElementById('search-icon');
  const searchSpinner = document.getElementById('search-spinner');

  let activeCleanup = null;
  let routeRequestId = 0;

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

    return {
      name: 'home',
      query: (params.get('q') || '').trim(),
      genre: (params.get('genre') || '').toLowerCase(),
      type: (params.get('type') || 'all').toLowerCase(),
    };
  }

  function updateHeaderHighlight(route) {
    document.querySelectorAll('.nav-type-link').forEach((link) => {
      const isActive = route.name === 'home' && !route.genre && !route.query && link.dataset.nav === route.type;
      link.classList.toggle('bg-white/10', isActive);
      link.classList.toggle('text-white', isActive);
      link.classList.toggle('text-zinc-300', !isActive);
    });

    document.querySelectorAll('.genre-pill-link').forEach((pill) => {
      const isActive = route.name === 'home' && route.genre === pill.dataset.genre;
      pill.classList.toggle('bg-rose-600/25', isActive);
      pill.classList.toggle('border-rose-500/60', isActive);
      pill.classList.toggle('text-white', isActive);
    });

    if (searchInput && route.name === 'home') {
      searchInput.value = route.query || '';
    }
  }

  // --- Home / Search / Genre View ---
  async function renderHomeView(route, reqId) {
    mainEl.replaceChildren(createLoadingState('Loading catalog...'));

    const res = await fetch(
      `/api/home?q=${encodeURIComponent(route.query)}&genre=${encodeURIComponent(route.genre)}&type=${encodeURIComponent(route.type)}&page=1`
    );
    const data = await res.json();
    if (reqId !== routeRequestId) return;

    const container = el('div', 'animate-fade-in');

    if (data.mode === 'search') {
      const header = el('div', 'mb-6 flex items-center justify-between flex-wrap gap-3');
      const h2 = el('h2', 'text-xl sm:text-2xl font-display font-bold text-white flex items-center gap-2.5');
      h2.append(el('span', 'w-1.5 h-6 bg-rose-500 rounded-full shadow-glow-sm'), document.createTextNode(`Search Results for "${data.query}"`));
      header.appendChild(h2);

      const results = (data.searchResults || []).filter((item) => item.poster_path);
      if (results.length > 0) {
        const countBadge = el('span', 'text-xs font-semibold text-zinc-400 bg-zinc-900/80 px-3 py-1 rounded-full border border-white/5');
        countBadge.textContent = `${results.length} titles found`;
        header.appendChild(countBadge);
        container.appendChild(header);

        const grid = el('div', 'media-grid');
        results.forEach((item) => grid.appendChild(createMediaCard(item)));
        container.appendChild(grid);
      } else {
        container.appendChild(header);
        const empty = el('div', 'text-center py-16 glass-card rounded-2xl border border-white/5 p-6');
        empty.innerHTML = '<div class="text-4xl mb-3">🔍</div>';
        const p1 = el('p', 'text-zinc-200 font-semibold text-base mb-1');
        p1.textContent = 'No titles found';
        const p2 = el('p', 'text-zinc-400 text-xs max-w-sm mx-auto');
        p2.textContent = `We couldn't find any movies or TV series matching "${data.query}".`;
        const back = el('a', 'inline-block mt-5 px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 font-bold text-xs text-white transition shadow-glow-sm', { href: '#/' });
        back.textContent = 'Back to Explore';
        empty.append(p1, p2, back);
        container.appendChild(empty);
      }

      mainEl.replaceChildren(container);
      return;
    }

    // Continue Watching (default view only)
    if (data.mode === 'home') {
      const cwSection = buildContinueWatchingSection();
      if (cwSection) container.appendChild(cwSection);
    }

    // Hero Banner (default view only)
    if (data.mode === 'home' && data.heroItem) {
      container.appendChild(buildHeroBanner(data.heroItem, data.heroType));
    }

    // Genre Title
    if (data.mode === 'genre') {
      const label = route.type === 'movie' ? 'Movies' : route.type === 'tv' ? 'TV Shows' : 'Movies & TV Shows';
      const title = `${data.selectedGenre.charAt(0).toUpperCase() + data.selectedGenre.slice(1)} ${label}`;
      container.appendChild(createSectionHeading(title));
    }

    let moviesGrid = null;
    let showsGrid = null;

    if (data.mode === 'home') {
      const allMovies = [...(data.trendingMovies || []), ...(data.popularMovies || [])];
      if (allMovies.length > 0) {
        const sec = el('section', 'mb-10 sm:mb-12');
        sec.appendChild(createSectionHeading('Popular movies', 'Trending picks and popular titles.'));
        moviesGrid = el('div', 'media-grid');
        allMovies.forEach((m) => moviesGrid.appendChild(createMediaCard(m, { forcedType: 'movie' })));
        sec.appendChild(moviesGrid);
        container.appendChild(sec);
      }

      const allShows = [...(data.trendingShows || []), ...(data.popularShows || [])];
      if (allShows.length > 0) {
        const sec = el('section', 'mb-10 sm:mb-12');
        sec.appendChild(createSectionHeading('TV series', 'Trending and popular shows to explore.'));
        showsGrid = el('div', 'media-grid');
        allShows.forEach((s) => showsGrid.appendChild(createMediaCard(s, { forcedType: 'tv' })));
        sec.appendChild(showsGrid);
        container.appendChild(sec);
      }
    } else if (data.mode === 'genre') {
      if (data.movies && data.movies.length > 0) {
        const sec = el('section', 'mb-10 sm:mb-12');
        sec.appendChild(createSectionHeading('Movies'));
        moviesGrid = el('div', 'media-grid');
        data.movies.forEach((m) => moviesGrid.appendChild(createMediaCard(m, { forcedType: 'movie', badgeLabel: data.selectedGenre })));
        sec.appendChild(moviesGrid);
        container.appendChild(sec);
      }
      if (data.shows && data.shows.length > 0) {
        const sec = el('section', 'mb-10 sm:mb-12');
        sec.appendChild(createSectionHeading('TV Shows'));
        showsGrid = el('div', 'media-grid');
        data.shows.forEach((s) => showsGrid.appendChild(createMediaCard(s, { forcedType: 'tv', badgeLabel: data.selectedGenre })));
        sec.appendChild(showsGrid);
        container.appendChild(sec);
      }
    }

    // Load More + Infinite Scroll
    let currentPage = 1;
    let isLoading = false;
    let hasMore = true;

    const loadWrap = el('div', 'mt-8 mb-6 text-center flex flex-col items-center justify-center gap-3');
    const loadBtn = el(
      'button',
      'px-8 py-3.5 rounded-2xl glass-card hover:bg-zinc-800 text-rose-400 font-bold text-xs border border-white/10 shadow-lg hover:border-rose-500/50 transition transform active:scale-95 flex items-center gap-2.5',
      { type: 'button' }
    );
    const loadLabel = el('span');
    loadLabel.textContent = 'Show More Titles';
    const spinner = el('span', 'hidden w-4 h-4 border-2 border-rose-500 border-t-transparent rounded-full animate-spin');
    loadBtn.append(loadLabel, spinner);
    loadWrap.appendChild(loadBtn);
    container.appendChild(loadWrap);

    const loadNextPage = async () => {
      if (isLoading || !hasMore) return;
      isLoading = true;
      spinner.classList.remove('hidden');
      currentPage += 1;

      try {
        const nextRes = await fetch(
          `/api/home?genre=${encodeURIComponent(route.genre)}&type=${encodeURIComponent(route.type)}&page=${currentPage}`
        );
        const nextData = await nextRes.json();
        if (reqId !== routeRequestId) return;

        const nextMovies = nextData.mode === 'home'
          ? [...(nextData.trendingMovies || []), ...(nextData.popularMovies || [])]
          : (nextData.movies || []);
        const nextShows = nextData.mode === 'home'
          ? [...(nextData.trendingShows || []), ...(nextData.popularShows || [])]
          : (nextData.shows || []);

        if (nextMovies.length === 0 && nextShows.length === 0) {
          hasMore = false;
          loadLabel.textContent = 'No More Titles Available';
          loadBtn.classList.add('opacity-60', 'pointer-events-none');
        } else {
          const badge = nextData.mode === 'genre' ? nextData.selectedGenre : null;
          if (moviesGrid) {
            nextMovies.forEach((m) => moviesGrid.appendChild(createMediaCard(m, { forcedType: 'movie', badgeLabel: badge })));
          }
          if (showsGrid) {
            nextShows.forEach((s) => showsGrid.appendChild(createMediaCard(s, { forcedType: 'tv', badgeLabel: badge })));
          }
        }
      } catch (err) {
        console.error('Load more error:', err);
      } finally {
        isLoading = false;
        spinner.classList.add('hidden');
      }
    };

    loadBtn.addEventListener('click', loadNextPage);

    const onScroll = () => {
      if (window.innerHeight + window.scrollY >= document.body.offsetHeight - 600) {
        loadNextPage();
      }
    };
    window.addEventListener('scroll', onScroll);
    activeCleanup = () => window.removeEventListener('scroll', onScroll);

    mainEl.replaceChildren(container);
  }

  function buildHeroBanner(heroItem, heroType) {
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
    const featBadge = el('span', 'px-2.5 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider bg-rose-600/90 text-white border border-white/15');
    featBadge.textContent = `Featured ${heroType === 'tv' ? 'series' : 'movie'}`;
    pills.appendChild(featBadge);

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
      'inline-flex items-center gap-2.5 bg-gradient-to-r from-red-600 to-rose-600 hover:from-red-500 hover:to-rose-500 text-white font-bold px-6 py-3 rounded-2xl transition transform active:scale-95 shadow-glow-md text-xs sm:text-sm uppercase tracking-wider',
      { href: `#/watch/${encodeURIComponent(heroType)}/${encodeURIComponent(heroItem.id)}` }
    );
    cta.innerHTML = '<svg class="w-4 h-4 fill-current" viewBox="0 0 24 24"><path d="M8 5v14l11-7z"/></svg><span>Watch Now</span>';
    content.appendChild(cta);

    section.appendChild(content);
    return section;
  }

  function buildContinueWatchingSection() {
    const items = readLocalArray('streamhub_continue_watching').filter(
      (item) => item && (item.media_type === 'movie' || item.media_type === 'tv') && item.id && item.title
    );
    if (items.length === 0) return null;

    const section = el('section', 'mb-10 sm:mb-12');
    section.appendChild(createSectionHeading('Continue watching', 'Pick up where you left off.'));
    const grid = el('div', 'media-grid');

    const renderGrid = () => {
      const current = readLocalArray('streamhub_continue_watching').slice(0, 8);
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
              ? 'TV Series'
              : 'Movie';

        grid.appendChild(
          createMediaCard(item, {
            forcedType: item.media_type,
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

    const res = await fetch(
      `/api/watch/${encodeURIComponent(route.mediaType)}/${encodeURIComponent(route.tmdbId)}?season=${route.season}&episode=${route.episode}`
    );
    const data = await res.json();
    if (reqId !== routeRequestId) return;

    const details = data.details || {};
    const titleText = details.title || details.name || 'Untitled';
    const currentItem = {
      id: Number(route.tmdbId),
      title: titleText,
      poster_path: details.poster_path || null,
      poster: details.poster_path || null,
      media_type: data.mediaType,
      vote_average: details.vote_average || null,
      season: data.season,
      episode: data.episode,
    };

    // Save Continue Watching
    const cwList = readLocalArray('streamhub_continue_watching').filter(
      (x) => String(x.id) !== String(currentItem.id) || x.media_type !== currentItem.media_type
    );
    cwList.unshift({ ...currentItem, watched_at: Date.now() });
    writeLocalArray('streamhub_continue_watching', cwList.slice(0, 20));

    const wrapper = el('div', 'max-w-[1500px] mx-auto py-1 animate-fade-in');

    // Back link
    const backLink = el('a', 'inline-flex items-center gap-2 text-zinc-400 hover:text-white transition duration-200 text-xs font-semibold mb-4 group', { href: '#/' });
    backLink.innerHTML = '<svg class="w-4 h-4 transform group-hover:-translate-x-1 transition-transform duration-200" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5" d="M15 19l-7-7 7-7"/></svg><span>Back to Catalog</span>';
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
    titleRow.append(titleBlock, watchlistBtn);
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
      b.textContent = `Season ${data.season} • Episode ${data.episode}`;
      metaRow.appendChild(b);
    }
    (details.genres || []).forEach((g) => {
      const b = el('span', 'hidden sm:inline-block px-2.5 py-1 rounded-full font-medium bg-white/5 text-zinc-400 border border-white/5 text-[11px]');
      b.textContent = g.name;
      metaRow.appendChild(b);
    });
    wrapper.appendChild(metaRow);

    // Server Toolbar + Theater Mode Toggle
    const toolbar = el('div', 'glass-card p-3 rounded-2xl mb-4 flex flex-wrap items-center justify-between gap-3 shadow-glass');
    const statusLabel = el('div', 'flex items-center gap-2 text-xs font-bold text-zinc-300');
    statusLabel.innerHTML = '<span class="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span><span>Streaming Servers:</span>';

    const serverGroup = el('div', 'flex flex-wrap items-center gap-2');
    const playerContainer = el('div', 'player-shell mx-auto relative bg-black rounded-2xl sm:rounded-3xl overflow-hidden shadow-[0_20px_60px_-15px_rgba(225,29,72,0.25)] border border-white/10 mb-4 transition-all duration-300');
    const iframe = el('iframe', 'absolute inset-0 w-full h-full border-0', {
      src: (data.servers[0] || {}).url || '',
      allowfullscreen: 'true',
      webkitallowfullscreen: 'true',
      referrerpolicy: 'origin',
      allow: 'autoplay; fullscreen; encrypted-media; picture-in-picture',
    });
    playerContainer.appendChild(iframe);

    const serverButtons = [];
    (data.servers || []).forEach((srv, idx) => {
      const btn = el(
        'button',
        `px-3.5 py-1.5 rounded-xl text-xs font-bold transition duration-200 border flex items-center gap-1.5 ${
          idx === 0 ? 'bg-gradient-to-r from-red-600 to-rose-600 text-white border-rose-500/50 shadow-glow-sm' : 'glass-pill text-zinc-300 hover:text-white'
        }`,
        { type: 'button' }
      );
      btn.textContent = `⚡ ${srv.name}`;
      btn.addEventListener('click', () => {
        iframe.src = srv.url;
        serverButtons.forEach((b) => {
          b.className = 'px-3.5 py-1.5 rounded-xl text-xs font-bold transition duration-200 border flex items-center gap-1.5 glass-pill text-zinc-300 hover:text-white';
        });
        btn.className = 'px-3.5 py-1.5 rounded-xl text-xs font-bold transition duration-200 border flex items-center gap-1.5 bg-gradient-to-r from-red-600 to-rose-600 text-white border-rose-500/50 shadow-glow-sm';
      });
      serverButtons.push(btn);
      serverGroup.appendChild(btn);
    });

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

    toolbar.append(statusLabel, serverGroup);
    wrapper.append(toolbar, playerContainer);

    // Pro-Tip Notice
    const tip = el('div', 'flex items-center gap-2 text-[11px] text-zinc-400 px-3 py-2 rounded-xl bg-zinc-900/60 border border-white/5 mb-8');
    tip.innerHTML = '<span class="text-emerald-400 font-bold">🛡️ Anti-Ad Active:</span><span>Pop-up windows, ad trackers, and popunder scripts are blocked automatically. If a stream buffers, switch servers above or press <b>F11</b> for Fullscreen.</span>';
    wrapper.appendChild(tip);

    // TV Season & Episode Selector
    if (data.mediaType === 'tv' && details.seasons) {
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
    recSec.appendChild(createSectionHeading(`More like ${titleText}`, `Suggestions based on this ${data.mediaType === 'tv' ? 'series' : 'movie'}.`));
    const recGrid = el('div', 'media-grid');
    const recs = (data.recommendations || []).filter((r) => r.poster_path);
    if (recs.length > 0) {
      recs.forEach((item) => recGrid.appendChild(createMediaCard(item, { forcedType: data.mediaType })));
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
        const r = await fetch(`/api/recommendations/${encodeURIComponent(data.mediaType)}/${encodeURIComponent(route.tmdbId)}?page=${recPage + 1}`);
        if (!r.ok) throw new Error('Failed');
        const nextRec = await r.json();
        if (reqId !== routeRequestId) return;
        (nextRec.results || []).filter((x) => x.poster_path).forEach((item) => {
          recGrid.appendChild(createMediaCard(item, { forcedType: data.mediaType }));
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
      const onScroll = () => {
        if (window.innerHeight + window.scrollY >= document.body.offsetHeight - 500) {
          loadNext();
        }
      };
      window.addEventListener('scroll', onScroll);
      activeCleanup = () => window.removeEventListener('scroll', onScroll);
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
        <img src="/assets/logo-icon.svg" class="w-14 h-14" alt="StreamHUB" />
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

  // --- Router Dispatcher ---
  async function handleRouteChange() {
    if (typeof activeCleanup === 'function') {
      activeCleanup();
      activeCleanup = null;
    }
    if (searchDropdown) searchDropdown.classList.add('hidden');
    window.scrollTo({ top: 0, behavior: 'instant' });

    const reqId = ++routeRequestId;
    const route = parseRoute();
    updateHeaderHighlight(route);

    try {
      if (route.name === 'watch') {
        await renderWatchView(route, reqId);
      } else if (route.name === 'actor') {
        await renderActorView(route, reqId);
      } else if (route.name === 'watchlist') {
        renderWatchlistView();
      } else {
        await renderHomeView(route, reqId);
      }
    } catch (err) {
      console.error('Route render failed:', err);
      const errBox = el('div', 'text-center py-20 glass-card rounded-2xl border border-white/10 p-6 max-w-md mx-auto');
      errBox.innerHTML = '<div class="text-3xl mb-3">⚠️</div><p class="text-sm font-bold text-white mb-2">Unable to load data</p><p class="text-xs text-zinc-400 mb-4">Please check your internet connection and try again.</p>';
      const retry = el('button', 'px-5 py-2 rounded-xl bg-rose-600 text-xs font-bold text-white', { type: 'button' });
      retry.textContent = 'Retry';
      retry.addEventListener('click', handleRouteChange);
      errBox.appendChild(retry);
      mainEl.replaceChildren(errBox);
    }
  }

  // --- Header Initialization (Genres, Search, Fullscreen, Back/Forward) ---
  function initHeader() {
    const genreBar = document.getElementById('genre-bar');
    GENRE_LIST.forEach(([slug, label]) => {
      const a = el(
        'a',
        'genre-pill-link glass-pill px-3 py-1 rounded-full text-zinc-300 hover:text-white transition whitespace-nowrap shrink-0',
        { href: `#/?genre=${slug}`, 'data-genre': slug }
      );
      a.textContent = label;
      genreBar.appendChild(a);
    });

    document.getElementById('nav-back-btn').addEventListener('click', () => window.history.back());
    document.getElementById('nav-forward-btn').addEventListener('click', () => window.history.forward());

    const fsBtn = document.getElementById('fullscreen-btn');
    const fsEnter = document.getElementById('fullscreen-enter-icon');
    const fsExit = document.getElementById('fullscreen-exit-icon');
    const syncFsIcon = (isFull) => {
      fsEnter.classList.toggle('hidden', isFull);
      fsExit.classList.toggle('hidden', !isFull);
    };

    const adBtn = document.getElementById('adblock-btn');
    const adCount = document.getElementById('adblock-count');
    const syncAdBlockUi = (stats) => {
      if (!adBtn || !adCount || !stats) return;
      const isOn = Boolean(stats.enabled);
      adBtn.className = `flex items-center gap-1.5 px-2.5 sm:px-3 py-2 rounded-xl text-xs font-bold transition border shadow-sm active:scale-95 shrink-0 ${
        isOn
          ? 'bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25 border-emerald-500/35'
          : 'bg-zinc-900/80 text-zinc-400 hover:text-white border-white/10'
      }`;
      adCount.className = `px-1.5 py-0.2 text-[10px] font-extrabold rounded-full ${
        isOn ? 'bg-emerald-500/25 text-emerald-200' : 'bg-zinc-800 text-zinc-400'
      }`;
      adCount.textContent = isOn ? (stats.blockedCount > 0 ? String(stats.blockedCount) : 'ON') : 'OFF';
      adBtn.title = isOn
        ? `Anti-Ad Shield ON (${stats.blockedCount} blocked) — click to pause`
        : 'Anti-Ad Shield OFF — click to enable';
    };

    if (window.streamHub) {
      if (adBtn && window.streamHub.getAdBlockStats) {
        window.streamHub.getAdBlockStats().then(syncAdBlockUi);
        window.streamHub.onAdBlockStats(syncAdBlockUi);
        adBtn.addEventListener('click', async () => {
          const next = await window.streamHub.toggleAdBlock();
          syncAdBlockUi(next);
        });
      }
      fsBtn.addEventListener('click', async () => {
        const next = await window.streamHub.toggleFullscreen();
        syncFsIcon(next);
      });
      window.streamHub.onFullscreenChanged(syncFsIcon);
      document.getElementById('tmdb-link-btn').addEventListener('click', () => {
        window.streamHub.openExternal('https://www.themoviedb.org/');
      });
    }

    // Search form & live suggestions
    document.getElementById('search-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const q = (searchInput.value || '').trim();
      if (!q) {
        window.location.hash = '#/';
        return;
      }
      searchDropdown.classList.add('hidden');
      window.location.hash = `#/?q=${encodeURIComponent(q)}`;
    });

    let debounceTimer;
    searchInput.addEventListener('input', (e) => {
      const q = e.target.value.trim();
      clearTimeout(debounceTimer);
      if (q.length < 2) {
        searchDropdown.classList.add('hidden');
        searchIcon.classList.remove('hidden');
        searchSpinner.classList.add('hidden');
        return;
      }

      searchIcon.classList.add('hidden');
      searchSpinner.classList.remove('hidden');

      debounceTimer = setTimeout(async () => {
        try {
          const r = await fetch(`/api/search?q=${encodeURIComponent(q)}`);
          const data = await r.json();
          searchDropdown.replaceChildren();

          if (data.results && data.results.length > 0) {
            data.results.forEach((item) => {
              const row = el('a', 'flex items-center gap-3 p-2.5 hover:bg-rose-600/20 transition group', {
                href: `#/watch/${encodeURIComponent(item.media_type)}/${encodeURIComponent(item.id)}`,
              });
              const thumb = el('div', 'w-10 h-14 bg-zinc-900 rounded-lg overflow-hidden shrink-0 border border-white/10');
              if (item.poster_path) {
                thumb.appendChild(el('img', 'w-full h-full object-cover', { src: `${TMDB_IMG_W92}${item.poster_path}`, alt: item.title }));
              } else {
                const ph = el('div', 'w-full h-full flex items-center justify-center text-zinc-600 text-[10px]');
                ph.textContent = 'No Pic';
                thumb.appendChild(ph);
              }
              const info = el('div', 'flex-grow min-w-0');
              const t = el('p', 'text-xs font-bold text-white group-hover:text-rose-400 truncate');
              t.textContent = item.title;
              const sub = el('div', 'flex items-center gap-2 text-[10px] text-zinc-400 mt-0.5');
              const typeSpan = el('span', 'uppercase font-extrabold text-rose-400');
              typeSpan.textContent = item.media_type;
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
            noMatch.textContent = `No live matches found for "${q}"`;
            searchDropdown.appendChild(noMatch);
          }
          searchDropdown.classList.remove('hidden');
        } catch (err) {
          console.error('Search error:', err);
        } finally {
          searchIcon.classList.remove('hidden');
          searchSpinner.classList.add('hidden');
        }
      }, 300);
    });

    document.addEventListener('click', (e) => {
      if (!searchInput.contains(e.target) && !searchDropdown.contains(e.target)) {
        searchDropdown.classList.add('hidden');
      }
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === '/' && document.activeElement.tagName !== 'INPUT' && document.activeElement.tagName !== 'TEXTAREA') {
        e.preventDefault();
        searchInput.focus();
      }
    });
  }

  window.addEventListener('hashchange', handleRouteChange);
  window.addEventListener('storage', updateWatchlistCounter);

  window.addEventListener('DOMContentLoaded', async () => {
    initHeader();
    await hydrateLibraryFromDesktop();
    if (!window.location.hash) {
      window.location.hash = '#/';
    }
    handleRouteChange();
  });
})();

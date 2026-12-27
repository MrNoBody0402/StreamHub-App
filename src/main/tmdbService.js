const { isAnimeMedia, resolveAnimeMapping, buildAnimeServers } = require('./animeService');

const TMDB_READ_TOKEN =
  'eyJhbGciOiJIUzI1NiJ9.eyJhdWQiOiI0OTliNDA0N2ZmMWQwNDViOTIyM2I5Y2U3MGUzODU0OSIsIm5iZiI6MTc5MjE2NTA2NC42OTkwMDAxLCJzdWIiOiI2YWQyNDRjODFhMWI1OTlmOWNjNjMwYWIiLCJzY29wZXMiOlsiYXBpX3JlYWQiXSwidmVyc2lvbiI6MX0.vh43kyFptJyGO88URqMRSiiL7QsDiIc6EqE1QfSY4UY';
const BASE_URL = 'https://api.themoviedb.org/3';

const HEADERS = {
  accept: 'application/json',
  Authorization: `Bearer ${TMDB_READ_TOKEN}`,
};

const GENRES = {
  action: 28,
  adventure: 12,
  animation: 16,
  comedy: 35,
  crime: 80,
  documentary: 99,
  drama: 18,
  family: 10751,
  fantasy: 14,
  history: 36,
  horror: 27,
  music: 10402,
  mystery: 9648,
  romance: 10749,
  scifi: 878,
  thriller: 53,
  tvmovie: 10770,
  war: 10752,
  western: 37,
};

// TMDB uses different genre IDs for TV series on several categories
const TV_GENRES = {
  action: 10759,           // Action & Adventure
  adventure: 10759,        // Action & Adventure
  action_adventure: 10759, // Action & Adventure
  animation: 16,
  comedy: 35,
  crime: 80,
  documentary: 99,
  drama: 18,
  family: 10751,
  fantasy: 10765,          // Sci-Fi & Fantasy
  horror: 9648,            // Mystery fallback
  kids: 10762,
  mystery: 9648,
  news: 10763,
  reality: 10764,
  scifi: 10765,            // Sci-Fi & Fantasy
  scifi_fantasy: 10765,    // Sci-Fi & Fantasy
  soap: 10766,
  talk: 10767,
  thriller: 80,            // Crime fallback
  war: 10768,              // War & Politics
  war_politics: 10768,     // War & Politics
  western: 37,
};

// Verified TMDB keyword IDs for popular TV & Anime categories missing native TMDB genre IDs
const KEYWORDS = {
  romance: 9840,       // Fixes Romance on TV Series & Anime Series (7,600+ TV / 800+ Anime)
  isekai: 237451,      // 190+ Anime
  mecha: 10046,        // 339+ Anime
  sliceoflife: 9914,   // 769+ Anime
  sports: 6075,        // 148+ Anime
  supernatural: 6152,  // 458+ Anime
};

function isAnimeResult(item) {
  return (
    Array.isArray(item?.genre_ids) &&
    item.genre_ids.includes(GENRES.animation) &&
    item.original_language === 'ja'
  );
}

async function tmdbFetch(path) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);
  try {
    const res = await fetch(`${BASE_URL}${path}`, {
      headers: HEADERS,
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`TMDB HTTP ${res.status} for ${path}`);
    }
    return await res.json();
  } finally {
    clearTimeout(timeout);
  }
}

async function getMediaList({ mediaType = 'movie', category = 'popular', page = 1, genreId = null, keywordId = null }) {
  let path;
  if (genreId || keywordId) {
    const params = [`page=${page}`, 'sort_by=popularity.desc'];
    if (genreId) params.push(`with_genres=${genreId}`);
    if (keywordId) params.push(`with_keywords=${keywordId}`);
    path = `/discover/${mediaType}?${params.join('&')}`;
  } else if (category === 'trending') {
    path = `/trending/${mediaType}/week?page=${page}`;
  } else {
    path = `/${mediaType}/${category}?page=${page}`;
  }

  try {
    const data = await tmdbFetch(path);
    return data.results || [];
  } catch (err) {
    console.error(`Error fetching ${category} ${mediaType}:`, err.message);
    return [];
  }
}

async function getAnimeList({
  mediaType = 'tv',
  page = 1,
  genreId = null,
  keywordId = null,
  sortBy = 'popularity.desc',
  minVotes = null,
}) {
  const genresParam = genreId && genreId !== GENRES.animation ? `${GENRES.animation},${genreId}` : `${GENRES.animation}`;
  let path = `/discover/${mediaType}?with_genres=${genresParam}&with_original_language=ja&sort_by=${sortBy}&page=${page}`;
  if (keywordId) {
    path += `&with_keywords=${keywordId}`;
  }
  if (minVotes) {
    path += `&vote_count.gte=${minVotes}`;
  }
  try {
    const data = await tmdbFetch(path);
    return (data.results || []).map((item) => ({
      ...item,
      media_type: mediaType,
      is_anime: true,
    }));
  } catch (err) {
    console.error(`Error fetching anime ${mediaType}:`, err.message);
    return [];
  }
}

async function getHomeData({ query = '', genre = '', typeFilter = 'all', subtype = 'all', page = 1 }) {
  const cleanQuery = (query || '').trim();
  const cleanGenre = (genre || '').toLowerCase();
  const cleanType = ['all', 'movie', 'tv', 'anime'].includes((typeFilter || '').toLowerCase())
    ? typeFilter.toLowerCase()
    : 'all';
  const cleanSubtype = ['all', 'movie', 'tv'].includes((subtype || '').toLowerCase())
    ? subtype.toLowerCase()
    : 'all';
  const pageNum = Math.max(1, Number.parseInt(page, 10) || 1);
  const genreId = GENRES[cleanGenre] || null;
  const tvGenreId = TV_GENRES[cleanGenre] || null;
  const keywordId = KEYWORDS[cleanGenre] || null;
  const hasFilter = Boolean(cleanGenre && (genreId || tvGenreId || keywordId));

  if (cleanQuery) {
    let results = await searchMedia(cleanQuery);
    if (cleanType === 'anime') {
      results = results.filter(isAnimeResult);
      if (cleanSubtype !== 'all') {
        results = results.filter((item) => item.media_type === cleanSubtype);
      }
      results = results.map((item) => ({ ...item, is_anime: true }));
    } else if (cleanType === 'movie') {
      results = results.filter((item) => item.media_type === 'movie' && !isAnimeResult(item));
    } else if (cleanType === 'tv') {
      results = results.filter((item) => item.media_type === 'tv' && !isAnimeResult(item));
    }
    return { mode: 'search', query: cleanQuery, typeFilter: cleanType, subtype: cleanSubtype, searchResults: results };
  }

  // Dedicated Anime section
  if (cleanType === 'anime') {
    const wantShows = cleanSubtype === 'all' || cleanSubtype === 'tv';
    const wantMovies = cleanSubtype === 'all' || cleanSubtype === 'movie';

    if (hasFilter) {
      // On TV anime, prefer keywordId for romance/isekai/mecha/sliceoflife/sports/supernatural
      const showGenre = keywordId ? null : tvGenreId;
      const movieGenre = genreId || null;
      const movieKeyword = movieGenre ? null : keywordId;

      const [animeShows, animeMovies] = await Promise.all([
        wantShows
          ? getAnimeList({ mediaType: 'tv', page: pageNum, genreId: showGenre, keywordId })
          : Promise.resolve([]),
        wantMovies
          ? getAnimeList({ mediaType: 'movie', page: pageNum, genreId: movieGenre, keywordId: movieKeyword })
          : Promise.resolve([]),
      ]);
      return {
        mode: 'anime-genre',
        selectedGenre: cleanGenre,
        typeFilter: 'anime',
        subtype: cleanSubtype,
        animeShows,
        animeMovies,
        page: pageNum,
      };
    }

    const [popularAnimeShows, topAnimeShows, popularAnimeMovies] = await Promise.all([
      wantShows
        ? getAnimeList({ mediaType: 'tv', page: pageNum, sortBy: 'popularity.desc' })
        : Promise.resolve([]),
      wantShows
        ? getAnimeList({ mediaType: 'tv', page: pageNum, sortBy: 'vote_average.desc', minVotes: 250 })
        : Promise.resolve([]),
      wantMovies
        ? getAnimeList({ mediaType: 'movie', page: pageNum, sortBy: 'popularity.desc' })
        : Promise.resolve([]),
    ]);

    let heroItem = null;
    let heroType = 'tv';
    if (pageNum === 1) {
      const heroPool = wantShows
        ? [...topAnimeShows.slice(0, 6), ...popularAnimeShows]
        : popularAnimeMovies;
      const withBackdrop =
        heroPool.find((item) => item.backdrop_path && (item.vote_average || 0) >= 8.0) ||
        heroPool.find((item) => item.backdrop_path) ||
        heroPool[0];
      if (withBackdrop) {
        heroItem = withBackdrop;
        heroType = withBackdrop.media_type || (wantShows ? 'tv' : 'movie');
      }
    }

    const seenShowIds = new Set();
    const dedupTopShows = topAnimeShows.filter((s) => {
      if (heroItem && heroType === 'tv' && s.id === heroItem.id) return false;
      if (seenShowIds.has(s.id)) return false;
      seenShowIds.add(s.id);
      return true;
    });

    return {
      mode: 'anime',
      typeFilter: 'anime',
      subtype: cleanSubtype,
      heroItem,
      heroType,
      popularAnimeShows: heroItem && heroType === 'tv'
        ? popularAnimeShows.filter((s) => s.id !== heroItem.id)
        : popularAnimeShows,
      topAnimeShows: dedupTopShows,
      popularAnimeMovies: heroItem && heroType === 'movie'
        ? popularAnimeMovies.filter((m) => m.id !== heroItem.id)
        : popularAnimeMovies,
      page: pageNum,
    };
  }

  if (hasFilter) {
    const tvUseKeyword = cleanGenre === 'romance' || (!tvGenreId && Boolean(keywordId));
    const [rawMovies, rawShows] = await Promise.all([
      (cleanType === 'all' || cleanType === 'movie') && (genreId || keywordId)
        ? getMediaList({
            mediaType: 'movie',
            page: pageNum,
            genreId: genreId || null,
            keywordId: genreId ? null : keywordId,
          })
        : Promise.resolve([]),
      (cleanType === 'all' || cleanType === 'tv') && (tvGenreId || tvUseKeyword)
        ? getMediaList({
            mediaType: 'tv',
            page: pageNum,
            genreId: tvUseKeyword ? null : tvGenreId,
            keywordId: tvUseKeyword ? keywordId : null,
          })
        : Promise.resolve([]),
    ]);
    const movies = cleanType === 'movie' ? rawMovies.filter((m) => !isAnimeResult(m)) : rawMovies;
    const shows = cleanType === 'tv' ? rawShows.filter((s) => !isAnimeResult(s)) : rawShows;
    return {
      mode: 'genre',
      selectedGenre: cleanGenre,
      typeFilter: cleanType,
      movies,
      shows,
      page: pageNum,
    };
  }

  const [rawTrendingMovies, rawPopularMovies, rawTrendingShows, rawPopularShows] = await Promise.all([
    cleanType === 'all' || cleanType === 'movie'
      ? getMediaList({ mediaType: 'movie', category: 'trending', page: pageNum })
      : Promise.resolve([]),
    cleanType === 'all' || cleanType === 'movie'
      ? getMediaList({ mediaType: 'movie', category: 'popular', page: pageNum })
      : Promise.resolve([]),
    cleanType === 'all' || cleanType === 'tv'
      ? getMediaList({ mediaType: 'tv', category: 'trending', page: pageNum })
      : Promise.resolve([]),
    cleanType === 'all' || cleanType === 'tv'
      ? getMediaList({ mediaType: 'tv', category: 'popular', page: pageNum })
      : Promise.resolve([]),
  ]);

  // Keep Movies tab strictly non-anime movies and TV Series tab strictly non-anime TV series
  const trendingMovies = cleanType === 'movie' ? rawTrendingMovies.filter((m) => !isAnimeResult(m)) : rawTrendingMovies;
  const popularMovies = cleanType === 'movie' ? rawPopularMovies.filter((m) => !isAnimeResult(m)) : rawPopularMovies;
  const trendingShows = cleanType === 'tv' ? rawTrendingShows.filter((s) => !isAnimeResult(s)) : rawTrendingShows;
  const popularShows = cleanType === 'tv' ? rawPopularShows.filter((s) => !isAnimeResult(s)) : rawPopularShows;

  let heroItem = null;
  let heroType = 'movie';
  if (pageNum === 1) {
    if (trendingMovies.length > 0) {
      heroItem = trendingMovies[0];
      heroType = 'movie';
    } else if (trendingShows.length > 0) {
      heroItem = trendingShows[0];
      heroType = 'tv';
    }
  }

  return {
    mode: 'home',
    typeFilter: cleanType,
    heroItem,
    heroType,
    trendingMovies: heroItem && heroType === 'movie' ? trendingMovies.slice(1) : trendingMovies,
    popularMovies,
    trendingShows: heroItem && heroType === 'tv' ? trendingShows.slice(1) : trendingShows,
    popularShows,
    page: pageNum,
  };
}

function getServers(mediaType, tmdbId, season = 1, episode = 1) {
  if (mediaType === 'movie') {
    return [
      { name: 'Server 1 (VidSrc.me)', url: `https://vidsrc.me/embed/movie/${tmdbId}` },
      { name: 'Server 2 (2Embed)', url: `https://www.2embed.cc/embed/${tmdbId}` },
      { name: 'Server 3 (VidLink)', url: `https://vidlink.pro/movie/${tmdbId}` },
    ];
  }
  return [
    { name: 'Server 1 (VidSrc.me)', url: `https://vidsrc.me/embed/tv/${tmdbId}/${season}/${episode}` },
    { name: 'Server 2 (2Embed)', url: `https://www.2embed.cc/embedtv/${tmdbId}&s=${season}&e=${episode}` },
    { name: 'Server 3 (VidLink)', url: `https://vidlink.pro/tv/${tmdbId}/${season}/${episode}` },
  ];
}

async function getWatchData(mediaType, tmdbId, season = 1, episode = 1, audio = 'sub') {
  const safeType = mediaType === 'tv' ? 'tv' : 'movie';
  const safeSeason = Math.max(1, Number.parseInt(season, 10) || 1);
  const safeEpisode = Math.max(1, Number.parseInt(episode, 10) || 1);
  const safeAudio = audio === 'dub' ? 'dub' : 'sub';

  const [details, cast, recData] = await Promise.all([
    tmdbFetch(`/${safeType}/${tmdbId}`).catch(() => null),
    tmdbFetch(`/${safeType}/${tmdbId}/credits`).then((d) => (d.cast || []).slice(0, 12)).catch(() => []),
    getMediaRecommendations(safeType, tmdbId, 1),
  ]);

  let episodesList = [];
  if (safeType === 'tv' && details) {
    const seasons = details.seasons || [];
    const currentSeason = seasons.find((s) => s.season_number === safeSeason);
    const epCount = currentSeason && currentSeason.episode_count ? currentSeason.episode_count : 10;
    episodesList = Array.from({ length: epCount }, (_, i) => i + 1);
  }

  const isAnime = isAnimeMedia(details);
  let animeMeta = null;
  let serversByAudio = null;
  let servers = getServers(safeType, tmdbId, safeSeason, safeEpisode);

  if (isAnime && details) {
    animeMeta = await resolveAnimeMapping(details, safeType, safeSeason, safeEpisode);
    serversByAudio = {
      sub: buildAnimeServers({
        animeMeta,
        audio: 'sub',
        mediaType: safeType,
        tmdbId,
        season: safeSeason,
        episode: safeEpisode,
      }),
      dub: buildAnimeServers({
        animeMeta,
        audio: 'dub',
        mediaType: safeType,
        tmdbId,
        season: safeSeason,
        episode: safeEpisode,
      }),
    };
    servers = serversByAudio[safeAudio];
  }

  return {
    details,
    cast,
    recommendations: recData ? recData.results : [],
    recommendationsHasMore: recData ? recData.total_pages > 1 : false,
    recommendationsError: recData === null,
    servers,
    serversByAudio,
    isAnime,
    animeAudio: safeAudio,
    animeMeta,
    mediaType: safeType,
    tmdbId,
    season: safeSeason,
    episode: safeEpisode,
    episodesList,
  };
}

async function getMediaRecommendations(mediaType, tmdbId, page = 1) {
  const safeType = mediaType === 'tv' ? 'tv' : 'movie';
  try {
    const data = await tmdbFetch(`/${safeType}/${tmdbId}/recommendations?page=${page}`);
    return {
      results: (data.results || []).map((item) => ({
        id: item.id,
        title: item.title || item.name || 'Untitled',
        media_type: safeType,
        poster_path: item.poster_path,
        vote_average: item.vote_average,
        release_date: item.release_date || item.first_air_date || '',
      })),
      total_pages: data.total_pages || 0,
      has_more: page < (data.total_pages || 0),
    };
  } catch (err) {
    console.error(`Error fetching recommendations for ${safeType} ${tmdbId}:`, err.message);
    return null;
  }
}

async function getPersonDetails(personId, page = 1) {
  try {
    const [person, credits] = await Promise.all([
      tmdbFetch(`/person/${personId}`),
      tmdbFetch(`/person/${personId}/combined_credits`),
    ]);

    const sorted = (credits.cast || []).slice().sort((a, b) => (b.popularity || 0) - (a.popularity || 0));
    const processed = sorted.map((item) => {
      const mType = item.media_type || (item.first_air_date || item.name ? 'tv' : 'movie');
      return {
        id: item.id,
        title: item.title || item.name || 'Untitled',
        media_type: mType,
        poster_path: item.poster_path,
        vote_average: item.vote_average ? Number(item.vote_average.toFixed(1)) : null,
        character: item.character || '',
      };
    });

    const pageSize = 12;
    const startIdx = (page - 1) * pageSize;
    const endIdx = startIdx + pageSize;

    return {
      person,
      works: processed.slice(startIdx, endIdx),
      totalWorks: processed.length,
      hasMore: endIdx < processed.length,
    };
  } catch (err) {
    console.error(`Error fetching person ${personId}:`, err.message);
    return { person: null, works: [], totalWorks: 0, hasMore: false };
  }
}

async function searchMedia(query) {
  try {
    const data = await tmdbFetch(`/search/multi?query=${encodeURIComponent(query)}`);
    return (data.results || []).filter((item) => item.media_type === 'movie' || item.media_type === 'tv');
  } catch (err) {
    console.error('Error searching media:', err.message);
    return [];
  }
}

module.exports = {
  GENRES,
  getHomeData,
  getWatchData,
  getMediaRecommendations,
  getPersonDetails,
  searchMedia,
};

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
  drama: 18,
  fantasy: 14,
  horror: 27,
  mystery: 9648,
  romance: 10749,
  scifi: 878,
  thriller: 53,
};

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

async function getMediaList({ mediaType = 'movie', category = 'popular', page = 1, genreId = null }) {
  let path;
  if (genreId) {
    path = `/discover/${mediaType}?with_genres=${genreId}&page=${page}&sort_by=popularity.desc`;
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

async function getHomeData({ query = '', genre = '', typeFilter = 'all', page = 1 }) {
  const cleanQuery = (query || '').trim();
  const cleanGenre = (genre || '').toLowerCase();
  const cleanType = ['all', 'movie', 'tv'].includes((typeFilter || '').toLowerCase())
    ? typeFilter.toLowerCase()
    : 'all';
  const pageNum = Math.max(1, Number.parseInt(page, 10) || 1);
  const genreId = GENRES[cleanGenre] || null;

  if (cleanQuery) {
    let results = await searchMedia(cleanQuery);
    if (cleanType !== 'all') {
      results = results.filter((item) => item.media_type === cleanType);
    }
    return { mode: 'search', query: cleanQuery, typeFilter: cleanType, searchResults: results };
  }

  if (cleanGenre && genreId) {
    const [movies, shows] = await Promise.all([
      cleanType === 'all' || cleanType === 'movie'
        ? getMediaList({ mediaType: 'movie', page: pageNum, genreId })
        : Promise.resolve([]),
      cleanType === 'all' || cleanType === 'tv'
        ? getMediaList({ mediaType: 'tv', page: pageNum, genreId })
        : Promise.resolve([]),
    ]);
    return {
      mode: 'genre',
      selectedGenre: cleanGenre,
      typeFilter: cleanType,
      movies,
      shows,
      page: pageNum,
    };
  }

  const [trendingMovies, popularMovies, trendingShows, popularShows] = await Promise.all([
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
      { name: 'Server 1 (VidLink)', url: `https://vidlink.pro/movie/${tmdbId}` },
      { name: 'Server 2 (2Embed)', url: `https://www.2embed.cc/embed/${tmdbId}` },
      { name: 'Server 3 (VidSrc.me)', url: `https://vidsrc.me/embed/movie/${tmdbId}` },
    ];
  }
  return [
    { name: 'Server 1 (VidLink)', url: `https://vidlink.pro/tv/${tmdbId}/${season}/${episode}` },
    { name: 'Server 2 (2Embed)', url: `https://www.2embed.cc/embedtv/${tmdbId}&s=${season}&e=${episode}` },
    { name: 'Server 3 (VidSrc.me)', url: `https://vidsrc.me/embed/tv/${tmdbId}/${season}/${episode}` },
  ];
}

async function getWatchData(mediaType, tmdbId, season = 1, episode = 1) {
  const safeType = mediaType === 'tv' ? 'tv' : 'movie';
  const safeSeason = Math.max(1, Number.parseInt(season, 10) || 1);
  const safeEpisode = Math.max(1, Number.parseInt(episode, 10) || 1);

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

  return {
    details,
    cast,
    recommendations: recData ? recData.results : [],
    recommendationsHasMore: recData ? recData.total_pages > 1 : false,
    recommendationsError: recData === null,
    servers: getServers(safeType, tmdbId, safeSeason, safeEpisode),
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

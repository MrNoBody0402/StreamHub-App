const fs = require('node:fs');
const path = require('node:path');
const readline = require('node:readline');

const ANILIST_URL = 'https://graphql.anilist.co';
const ANIME_FORMATS = new Set(['TV', 'TV_SHORT', 'MOVIE', 'SPECIAL', 'OVA', 'ONA']);
const OFFLINE_ANIME_DATABASE_PATH = path.join(__dirname, '..', '..', 'assets', 'anime-offline-database.jsonl');
const OFFLINE_ANIME_PAGE_SIZE = 12;
const animeCatalogCache = new Map();
const animeCatalogRequests = new Map();
const ANIME_CATALOG_CACHE_TTL_MS = 10 * 60 * 1000;
let offlineAnimeCatalogPromise = null;
const ANIME_FILTERS = {
  action: { genres: ['Action'] },
  adventure: { genres: ['Adventure'] },
  comedy: { genres: ['Comedy'] },
  crime: { tags: ['Crime'] },
  drama: { genres: ['Drama'] },
  ecchi: { genres: ['Ecchi'] },
  fantasy: { genres: ['Fantasy'] },
  hentai: { genres: ['Hentai'] },
  horror: { genres: ['Horror'] },
  isekai: { tags: ['Isekai'] },
  mahou_shoujo: { genres: ['Mahou Shoujo'] },
  mecha: { genres: ['Mecha'] },
  music: { genres: ['Music'] },
  mystery: { genres: ['Mystery'] },
  psychological: { genres: ['Psychological'] },
  romance: { genres: ['Romance'] },
  scifi: { genres: ['Sci-Fi'] },
  sliceoflife: { genres: ['Slice of Life'] },
  sports: { genres: ['Sports'] },
  supernatural: { genres: ['Supernatural'] },
  thriller: { genres: ['Thriller'] },
};
const ANIME_CATALOG_SORTS = new Set([
  'popularity',
  'leastPopular',
  'scoreDesc',
  'scoreAsc',
  'titleAsc',
  'titleDesc',
  'newest',
  'oldest',
  'episodesDesc',
  'episodesAsc',
]);

function isAnimeMedia(media) {
  return Boolean(
    media?.id &&
    (!media.type || media.type === 'ANIME') &&
    (!media.format || ANIME_FORMATS.has(media.format))
  );
}

function getAniListId(sources = []) {
  for (const source of sources) {
    const match = String(source).match(/^https?:\/\/(?:www\.)?anilist\.co\/anime\/(\d+)/i);
    if (match) return Number.parseInt(match[1], 10);
  }
  return null;
}

function mapOfflineAnime(record, anilistId) {
  const score = Number(record.score?.arithmeticMean) || 0;
  const year = Number(record.animeSeason?.year) || null;
  const tags = Array.isArray(record.tags) ? record.tags : [];
  const normalizedTags = new Set(tags.map((tag) => String(tag).toLowerCase()));
  const myAnimeListSource = (record.sources || []).find((source) => /myanimelist\.net\/anime\/\d+/i.test(source));
  const myAnimeListId = myAnimeListSource?.match(/myanimelist\.net\/anime\/(\d+)/i)?.[1];
  return {
    id: anilistId,
    anilistId,
    idMal: myAnimeListId ? Number.parseInt(myAnimeListId, 10) : null,
    isAdult: normalizedTags.has('hentai') || normalizedTags.has('adult audience only'),
    title: record.title || record.synonyms?.[0] || 'Untitled',
    titleRomaji: '',
    titleNative: '',
    format: record.type,
    media_type: record.type === 'MOVIE' ? 'movie' : 'tv',
    is_anime: true,
    episodes: record.episodes || null,
    popularity: 0,
    sourceCount: (record.sources || []).length,
    averageScore: score ? score * 10 : 0,
    vote_average: score ? Number(score.toFixed(1)) : null,
    release_date: year ? String(year) : '',
    year,
    season: record.animeSeason?.season || null,
    coverImage: record.picture || record.thumbnail || null,
    bannerImage: null,
    poster_path: record.picture || record.thumbnail || null,
    tags,
    synonyms: Array.isArray(record.synonyms) ? record.synonyms : [],
  };
}

async function loadOfflineAnimeCatalog() {
  const anime = [];
  const lines = readline.createInterface({
    input: fs.createReadStream(OFFLINE_ANIME_DATABASE_PATH, { encoding: 'utf8' }),
    crlfDelay: Infinity,
  });
  let lineNumber = 0;
  for await (const line of lines) {
    lineNumber += 1;
    if (!line.trim()) continue;
    let record;
    try {
      record = JSON.parse(line);
    } catch (error) {
      throw new Error(`Invalid offline anime database record on line ${lineNumber}: ${error.message}`);
    }
    const anilistId = getAniListId(record.sources);
    if (!anilistId || !ANIME_FORMATS.has(record.type)) continue;
    anime.push(mapOfflineAnime(record, anilistId));
  }
  if (anime.length === 0) {
    throw new Error('The offline anime database contains no AniList-linked TV series or movies.');
  }
  return anime;
}

function getOfflineAnimeCatalog() {
  if (!offlineAnimeCatalogPromise) {
    offlineAnimeCatalogPromise = loadOfflineAnimeCatalog().catch((error) => {
      offlineAnimeCatalogPromise = null;
      throw error;
    });
  }
  return offlineAnimeCatalogPromise;
}

function normalizeAnimeTag(tag) {
  return String(tag).toLowerCase().replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim();
}

function filterOfflineAnimeCatalog(anime, subtype, genre, genres = [], years = []) {
  const formatMap = {
    all: ['TV', 'TV_SHORT', 'MOVIE', 'SPECIAL', 'OVA', 'ONA'],
    movie: ['MOVIE'],
    tv: ['TV', 'TV_SHORT', 'OVA', 'ONA', 'SPECIAL'],
  };
  const formats = formatMap[subtype] || formatMap.all;
  const filters = ANIME_FILTERS[String(genre).toLowerCase()] || {};
  const requestedTags = new Set([
    ...(filters.genres || []),
    ...(filters.tags || []),
    ...genres.flatMap((key) => {
      const genreFilters = ANIME_FILTERS[String(key).toLowerCase()];
      return genreFilters ? [...(genreFilters.genres || []), ...(genreFilters.tags || [])] : [key];
    }),
  ].map(normalizeAnimeTag));
  const requestedYears = new Set(years);
  return anime.filter((item) =>
    formats.includes(item.format) &&
    (requestedTags.size === 0 || item.tags.some((tag) => requestedTags.has(normalizeAnimeTag(tag)))) &&
    (requestedYears.size === 0 || requestedYears.has(Number(item.year)))
  );
}

async function requestAniList(query, variables = {}) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);
  try {
    const res = await fetch(ANILIST_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({ query, variables }),
      signal: controller.signal,
    });
    if (!res.ok) {
      const error = new Error(`AniList HTTP ${res.status}`);
      error.statusCode = res.status;
      throw error;
    }
    const json = await res.json();
    if (Array.isArray(json.errors) && json.errors.length > 0) {
      throw new Error(`AniList GraphQL error: ${json.errors.map((error) => error.message).join('; ')}`);
    }
    if (!json.data) {
      throw new Error('AniList response did not include data.');
    }
    return json.data;
  } finally {
    clearTimeout(timeout);
  }
}

function mapAnimeMedia(media) {
  if (!isAnimeMedia(media)) return null;
  const title = media.title?.english || media.title?.romaji || media.title?.native || 'Untitled';
  const mediaType = media.format === 'MOVIE' ? 'movie' : 'tv';
  const startDate = media.startDate?.year
    ? `${media.startDate.year}-${String(media.startDate.month || 1).padStart(2, '0')}-${String(media.startDate.day || 1).padStart(2, '0')}`
    : '';
  return {
    id: media.id,
    anilistId: media.id,
    isAdult: Boolean(media.isAdult),
    title,
    titleRomaji: media.title?.romaji || '',
    titleNative: media.title?.native || '',
    format: media.format || 'TV',
    media_type: mediaType,
    is_anime: true,
    episodes: media.episodes || null,
    popularity: media.popularity || 0,
    vote_average: media.averageScore ? Number((media.averageScore / 10).toFixed(1)) : null,
    release_date: startDate,
    year: media.startDate?.year || null,
    coverImage: media.coverImage?.large || media.coverImage?.medium || null,
    bannerImage: media.bannerImage || null,
    poster_path: media.coverImage?.large || media.coverImage?.medium || null,
  };
}

function mergeAdultMedia(regularMedia = [], adultMedia = [], sortBy = '') {
  const regular = Array.isArray(regularMedia) ? regularMedia : [];
  const adult = Array.isArray(adultMedia) ? adultMedia : [];
  const merged = [];
  for (let index = 0; index < Math.max(regular.length, adult.length); index += 1) {
    if (regular[index]) merged.push(regular[index]);
    if (adult[index]) merged.push(adult[index]);
  }
  if (sortBy === 'popularity') {
    merged.sort((a, b) => (b.popularity || 0) - (a.popularity || 0));
  } else if (sortBy === 'score') {
    merged.sort((a, b) => (b.averageScore || 0) - (a.averageScore || 0));
  }
  return merged;
}

async function getAnimeCatalog({ page = 1, subtype = 'all', genre = '', genres = [], years = [], sort = 'popularity' } = {}) {
  const safePage = Math.max(1, Number.parseInt(page, 10) || 1);
  const genreKey = String(genre).toLowerCase();
  const subtypeKey = ['all', 'movie', 'tv'].includes(subtype) ? subtype : 'all';
  const genreKeys = [...new Set((Array.isArray(genres) ? genres : String(genres).split(','))
    .map((value) => String(value).trim().toLowerCase())
    .filter((value) => value && value.length <= 40))].slice(0, 50);
  const yearValues = [...new Set((Array.isArray(years) ? years : String(years).split(','))
    .map((value) => Number.parseInt(String(value), 10))
    .filter((value) => Number.isInteger(value) && value >= 1900 && value <= 2100))].slice(0, 150);
  const sortKey = ANIME_CATALOG_SORTS.has(sort) ? sort : 'popularity';
  const getCacheKey = (pageNumber) =>
    `${pageNumber}:${subtypeKey}:${genreKey}:${genreKeys.join(',')}:${yearValues.join(',')}:${sortKey}`;
  const cacheKey = getCacheKey(safePage);
  const cached = animeCatalogCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) return cached.data;
  if (cached) animeCatalogCache.delete(cacheKey);
  const pendingRequest = animeCatalogRequests.get(cacheKey);
  if (pendingRequest) return pendingRequest;

  const request = getOfflineAnimeCatalog().then((catalog) => {
    const items = filterOfflineAnimeCatalog(catalog, subtypeKey, genreKey, genreKeys, yearValues);
    const start = (safePage - 1) * OFFLINE_ANIME_PAGE_SIZE;
    const end = start + OFFLINE_ANIME_PAGE_SIZE;
    const popularity = (item) => item.sourceCount || item.popularity || 0;
    const byScore = (a, b) => (b.vote_average || 0) - (a.vote_average || 0);
    const byTitle = (a, b) => a.title.localeCompare(b.title);
    const compareSort = {
      popularity: (a, b) => popularity(b) - popularity(a) || byScore(a, b) || byTitle(a, b),
      leastPopular: (a, b) => popularity(a) - popularity(b) || byScore(a, b) || byTitle(a, b),
      scoreDesc: (a, b) => byScore(a, b) || popularity(b) - popularity(a) || byTitle(a, b),
      scoreAsc: (a, b) => (a.vote_average || 0) - (b.vote_average || 0) || byTitle(a, b),
      titleAsc: byTitle,
      titleDesc: (a, b) => byTitle(b, a),
      newest: (a, b) => (b.year || 0) - (a.year || 0) || byTitle(a, b),
      oldest: (a, b) => (a.year || 0) - (b.year || 0) || byTitle(a, b),
      episodesDesc: (a, b) => (b.episodes || 0) - (a.episodes || 0) || byTitle(a, b),
      episodesAsc: (a, b) => (a.episodes || 0) - (b.episodes || 0) || byTitle(a, b),
    };
    const sortedItems = [...items].sort(compareSort[sortKey]);
    const pageByRanking = (compare) => {
      const regular = items.filter((item) => !item.isAdult).sort(compare).slice(start, end);
      const adult = items.filter((item) => item.isAdult).sort(compare).slice(start, end);
      return mergeAdultMedia(regular, adult);
    };
    const compareRecent = (a, b) =>
      (b.year || 0) - (a.year || 0) ||
      (b.vote_average || 0) - (a.vote_average || 0) ||
      a.title.localeCompare(b.title);
    const compareCrossListed = (a, b) =>
      b.sourceCount - a.sourceCount ||
      (b.vote_average || 0) - (a.vote_average || 0) ||
      a.title.localeCompare(b.title);
    const compareScore = (a, b) =>
      (b.vote_average || 0) - (a.vote_average || 0) ||
      b.sourceCount - a.sourceCount ||
      a.title.localeCompare(b.title);
    const result = {
      mode: 'anime',
      typeFilter: 'anime',
      subtype: subtypeKey,
      catalogSource: 'offline',
      filteredAnime: sortedItems.slice(start, end),
      totalResults: sortedItems.length,
      hasMore: end < sortedItems.length,
      availableYears: [...new Set(catalog.map((item) => item.year).filter(Number.isInteger))]
        .sort((a, b) => b - a),
      trendingAnime: pageByRanking(compareRecent),
      popularAnime: pageByRanking(compareCrossListed),
      topAnime: pageByRanking(compareScore),
      page: safePage,
    };
    animeCatalogCache.set(cacheKey, {
      data: result,
      expiresAt: Date.now() + ANIME_CATALOG_CACHE_TTL_MS,
    });
    return result;
  });
  animeCatalogRequests.set(cacheKey, request);
  try {
    return await request;
  } finally {
    animeCatalogRequests.delete(cacheKey);
  }
}

async function searchAnime(search, { page = 1, subtype = 'all', genre = '' } = {}) {
  const cleanSearch = String(search || '').trim();
  if (cleanSearch.length < 2) return [];
  const safePage = Math.max(1, Number.parseInt(page, 10) || 1);
  const items = filterOfflineAnimeCatalog(
    await getOfflineAnimeCatalog(),
    subtype,
    genre
  );
  const query = cleanSearch.toLowerCase();
  const matches = items.filter((item) =>
    item.title.toLowerCase().includes(query) ||
    item.synonyms.some((synonym) => synonym.toLowerCase().includes(query))
  );
  matches.sort((a, b) => {
    const rank = (item) => {
      const title = item.title.toLowerCase();
      return title === query ? 0 : title.startsWith(query) ? 1 : 2;
    };
    return rank(a) - rank(b) ||
      (b.vote_average || 0) - (a.vote_average || 0) ||
      a.title.localeCompare(b.title);
  });
  const start = (safePage - 1) * 15;
  return mergeAdultMedia(
    matches.filter((item) => !item.isAdult).slice(start, start + 15),
    matches.filter((item) => item.isAdult).slice(start, start + 15)
  );
}

async function getAnimeDetails(anilistId) {
  const id = Number.parseInt(anilistId, 10);
  if (!Number.isSafeInteger(id) || id <= 0) return null;
  const query = `
    query ($id: Int) {
      Media(id: $id, type: ANIME) {
        id
        idMal
        format
        episodes
        duration
        averageScore
        status
        description(asHtml: false)
        genres
        startDate { year month day }
        title { romaji english native }
        coverImage { large medium }
        bannerImage
        relations {
          edges {
            relationType
            node {
              id
              type
              title { romaji english native }
              format
              coverImage { large medium }
            }
          }
        }
        recommendations(page: 1, perPage: 24, sort: [RATING_DESC]) {
          nodes {
            mediaRecommendation {
              id
              type
              isAdult
              format
              episodes
              popularity
              averageScore
              startDate { year }
              title { romaji english native }
              coverImage { large medium }
              bannerImage
            }
          }
          pageInfo { hasNextPage }
        }
      }
    }
  `;
  const data = await requestAniList(query, { id });
  const media = data?.Media;
  if (!isAnimeMedia(media)) return null;
  const relations = (media.relations?.edges || [])
    .filter((edge) => ['SEQUEL', 'PREQUEL'].includes(edge.relationType) && isAnimeMedia(edge.node))
    .map((edge) => ({
      relationType: edge.relationType,
      id: edge.node.id,
      title: edge.node.title?.english || edge.node.title?.romaji || edge.node.title?.native || 'Untitled',
      format: edge.node.format || '',
      coverImage: edge.node.coverImage?.large || edge.node.coverImage?.medium || null,
    }));
  const recommendations = (media.recommendations?.nodes || [])
    .map((node) => node.mediaRecommendation)
    .filter((recommended) => isAnimeMedia(recommended) && recommended.id !== media.id)
    .map(mapAnimeMedia)
    .filter(Boolean);
  const relatedSeasons = relations.map((relation) => ({
    id: relation.id,
    anilistId: relation.id,
    title: relation.title,
    format: relation.format,
    media_type: relation.format === 'MOVIE' ? 'movie' : 'tv',
    is_anime: true,
    coverImage: relation.coverImage,
    poster_path: relation.coverImage,
  }));
  return {
    ...mapAnimeMedia(media),
    idMal: media.idMal || null,
    duration: media.duration || null,
    status: media.status || '',
    description: media.description || '',
    genres: (media.genres || []).map((name) => ({ name })),
    startDate: media.startDate || null,
    runtime: media.duration || null,
    relations,
    recommendations: recommendations.length > 0 ? recommendations : relatedSeasons,
    recommendationsHasMore: Boolean(media.recommendations?.pageInfo?.hasNextPage),
  };
}

async function getAnimeRecommendations(anilistId, page = 1) {
  const id = Number.parseInt(anilistId, 10);
  if (!Number.isSafeInteger(id) || id <= 0) return null;
  const safePage = Math.max(1, Number.parseInt(page, 10) || 1);
  const query = `
    query ($id: Int, $page: Int) {
      Media(id: $id, type: ANIME) {
        recommendations(page: $page, perPage: 24, sort: [RATING_DESC]) {
          nodes {
            mediaRecommendation {
              id
              type
              isAdult
              format
              episodes
              popularity
              averageScore
              startDate { year }
              title { romaji english native }
              coverImage { large medium }
              bannerImage
            }
          }
          pageInfo { hasNextPage }
        }
      }
    }
  `;
  const data = await requestAniList(query, { id, page: safePage });
  if (!data?.Media) return null;
  const results = (data.Media.recommendations?.nodes || [])
    .map((node) => node.mediaRecommendation)
    .filter((recommended) => isAnimeMedia(recommended) && recommended.id !== id)
    .map(mapAnimeMedia)
    .filter(Boolean);
  return {
    results,
    has_more: Boolean(data.Media.recommendations?.pageInfo?.hasNextPage),
  };
}

async function getAnimeWatchData(anilistId, episode = 1, audio = 'sub') {
  const details = await getAnimeDetails(anilistId);
  if (!details) return null;
  const safeEpisode = details.media_type === 'movie'
    ? 1
    : Math.max(1, Number.parseInt(episode, 10) || 1);
  const animeMeta = {
    anilistId: details.id,
    episodes: details.episodes,
    episodeNumber: safeEpisode,
  };
  const safeAudio = audio === 'dub' ? 'dub' : 'sub';
  const serversByAudio = {
    sub: buildAnimeServers({ animeMeta, audio: 'sub', episode: safeEpisode }),
    dub: buildAnimeServers({ animeMeta, audio: 'dub', episode: safeEpisode }),
  };
  return {
    details: {
      ...details,
      title: details.title,
      name: details.title,
      overview: details.description,
      vote_average: details.vote_average,
      poster_path: details.coverImage,
      release_date: details.release_date,
    },
    mediaType: details.media_type,
    isAnime: true,
    animeAudio: safeAudio,
    animeMeta,
    serversByAudio,
    servers: serversByAudio[safeAudio],
    episode: safeEpisode,
    episodesList: details.media_type === 'movie' || !details.episodes
      ? []
      : Array.from({ length: details.episodes }, (_, index) => index + 1),
    recommendations: details.recommendations,
    recommendationsHasMore: details.recommendationsHasMore,
  };
}

// Clean, single-list anime embed server templates (AniList IDs only).
// Easy to add, reorder, or remove providers anytime in one place.
const ANIME_SERVER_TEMPLATES = [
  {
    label: 'MegaPlay',
    idType: 'anilist',
    buildUrl: ({ id, ep, mode }) => `https://megaplay.buzz/stream/ani/${id}/${ep}/${mode}`,
  },
    {
    label: 'BeamCube',
    idType: 'anilist',
    buildUrl: ({ id, ep }) => `https://embed.beamcube.top/embed/anime/${id}/${ep}`,
  },
  {
    label: 'AniPM',
    idType: 'anilist',
    buildUrl: ({ id, ep, mode }) => `https://ani.pm/embed/ani/${id}/${ep}/${mode}`,
  },
  {
    label: 'Zokoanime',
    idType: 'anilist',
    buildUrl: ({ id, ep, mode }) => `https://zokoanime.video/stream/ani/${id}/${ep}/${mode}`,
  },
  {
    label: 'VidNest',
    idType: 'anilist',
    buildUrl: ({ id, ep, mode }) => `https://vidnest.fun/anime/${id}/${ep}/${mode}`,
  },
  {
    label: 'StrmCX',
    idType: 'anilist',
    buildUrl: ({ id, ep, mode }) => `https://strm.cx/stream/anilist/${id}/${ep}/${mode}?autoplay=1&color=7c3aed`,
  },
  {
    label: 'AnimePahe',
    idType: 'anilist',
    buildUrl: ({ id, ep, mode }) => `https://vidnest.fun/animepahe/${id}/${ep}/${mode}`,
  },
  {
    label: 'AniSrc',
    idType: 'anilist',
    buildUrl: ({ id, ep, mode }) => `https://anisrc.ru/embed/${id}/${ep}/${mode}`,
  },
  {
    label: 'Anixo',
    idType: 'anilist',
    buildUrl: ({ id, ep, mode }) => `https://anixo.buzz/embed/ani/${id}/${ep}?track=${mode}`,
  },
    {
    label: 'VidPlus',
    idType: 'anilist',
    buildUrl: ({ id, ep, mode }) => `https://player.vidplus.to/embed/anime/${id}/${ep}?dub=${mode === 'dub'}`,
  },
];

function buildAnimeServers({ animeMeta, audio = 'sub', episode = 1 }) {
  const mode = audio === 'dub' ? 'dub' : 'sub';
  const ep = Math.max(1, Number(episode) || 1);
  const servers = [];

  for (const tpl of ANIME_SERVER_TEMPLATES) {
    const id = animeMeta?.anilistId;
    if (!id) continue;
    servers.push({
      name: `Server ${servers.length + 1} (${tpl.label} · ${mode.toUpperCase()})`,
      url: tpl.buildUrl({ id, ep, mode }),
      provider: tpl.label,
      idType: tpl.idType,
      supportsAudio: true,
    });
  }

  return servers;
}

const calendarCache = { data: null, timestamp: 0 };
const CALENDAR_CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes

function mapCalendarMedia(m) {
  if (!isAnimeMedia(m)) return null;
  return {
    anilistId: m.id,
    malId: m.idMal || null,
    title: m.title?.english || m.title?.romaji || m.title?.native || 'Untitled',
    titleRomaji: m.title?.romaji || '',
    format: m.format || 'TV',
    isAdult: Boolean(m.isAdult),
    status: m.status || '',
    episodes: m.episodes || null,
    season: m.season || null,
    seasonYear: m.seasonYear || null,
    startDate: m.startDate || null,
    coverImage: m.coverImage?.large || m.coverImage?.medium || null,
    averageScore: m.averageScore ? Number((m.averageScore / 10).toFixed(1)) : null,
    popularity: m.popularity || 0,
    siteUrl: m.siteUrl || `https://anilist.co/anime/${m.id}`,
    genres: Array.isArray(m.genres) ? m.genres.slice(0, 3) : [],
  };
}

async function getAnimeReleaseCalendar({ force = false } = {}) {
  if (!force && calendarCache.data && Date.now() - calendarCache.timestamp < CALENDAR_CACHE_TTL_MS) {
    return calendarCache.data;
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const startSec = nowSec - 2 * 3600; // Include recently aired within last 2 hours
  const endSec = nowSec + 7 * 86400; // Next 7 days

  const query = `
    fragment AnimeCalendarMediaFields on Media {
      id
      idMal
      format
      status
      episodes
      isAdult
      averageScore
      popularity
      genres
      siteUrl
      season
      seasonYear
      startDate { year month day }
      title { english romaji native }
      coverImage { medium large }
    }
    query ($start: Int, $end: Int) {
      airing1: Page(page: 1, perPage: 50) {
        airingSchedules(airingAt_greater: $start, airingAt_lesser: $end, sort: TIME) {
          id
          episode
          airingAt
          media {
            id
            idMal
            format
            status
            episodes
            isAdult
            averageScore
            popularity
            genres
            siteUrl
            season
            seasonYear
            startDate { year month day }
            title { english romaji native }
            coverImage { medium large }
          }
        }
      }
      airing2: Page(page: 2, perPage: 50) {
        airingSchedules(airingAt_greater: $start, airingAt_lesser: $end, sort: TIME) {
          id
          episode
          airingAt
          media {
            id
            idMal
            format
            status
            episodes
            isAdult
            averageScore
            popularity
            genres
            siteUrl
            season
            seasonYear
            startDate { year month day }
            title { english romaji native }
            coverImage { medium large }
          }
        }
      }
      upcomingMovies: Page(page: 1, perPage: 24) {
        media(type: ANIME, format: MOVIE, status: NOT_YET_RELEASED, isAdult: false, sort: POPULARITY_DESC) {
          ...AnimeCalendarMediaFields
        }
      }
      upcomingMoviesAdult: Page(page: 1, perPage: 24) {
        media(type: ANIME, format: MOVIE, status: NOT_YET_RELEASED, isAdult: true, sort: POPULARITY_DESC) {
          ...AnimeCalendarMediaFields
        }
      }
      upcomingTv: Page(page: 1, perPage: 24) {
        media(type: ANIME, format_in: [TV, TV_SHORT, ONA], status: NOT_YET_RELEASED, isAdult: false, sort: POPULARITY_DESC) {
          ...AnimeCalendarMediaFields
        }
      }
      upcomingTvAdult: Page(page: 1, perPage: 24) {
        media(type: ANIME, format_in: [TV, TV_SHORT, ONA], status: NOT_YET_RELEASED, isAdult: true, sort: POPULARITY_DESC) {
          ...AnimeCalendarMediaFields
        }
      }
    }
  `;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);
  try {
    const res = await fetch(ANILIST_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'User-Agent': 'StreamHUB-Desktop/1.1',
      },
      body: JSON.stringify({ query, variables: { start: startSec, end: endSec } }),
      signal: controller.signal,
    });

    if (!res.ok) {
      throw new Error(`AniList HTTP ${res.status}`);
    }
    const json = await res.json();
    const rawSchedules = [
      ...(json?.data?.airing1?.airingSchedules || []),
      ...(json?.data?.airing2?.airingSchedules || []),
    ];

    const airingWeek = [];
    for (const s of rawSchedules) {
      const m = mapCalendarMedia(s?.media);
      if (!m) continue;
      if (m.format === 'MUSIC') continue;
      airingWeek.push({
        scheduleId: s.id,
        episode: s.episode,
        airingAt: s.airingAt,
        media: m,
      });
    }

    const upcomingMovies = mergeAdultMedia(
      json?.data?.upcomingMovies?.media,
      json?.data?.upcomingMoviesAdult?.media,
      'popularity'
    )
      .map(mapCalendarMedia)
      .filter(Boolean);

    const upcomingTv = mergeAdultMedia(
      json?.data?.upcomingTv?.media,
      json?.data?.upcomingTvAdult?.media,
      'popularity'
    )
      .map(mapCalendarMedia)
      .filter(Boolean);

    const result = {
      generatedAt: new Date().toISOString(),
      airingWeek,
      upcomingMovies,
      upcomingTv,
    };

    calendarCache.data = result;
    calendarCache.timestamp = Date.now();
    return result;
  } finally {
    clearTimeout(timeout);
  }
}

module.exports = {
  ANIME_SERVER_TEMPLATES,
  getAnimeCatalog,
  searchAnime,
  getAnimeDetails,
  getAnimeWatchData,
  getAnimeRecommendations,
  buildAnimeServers,
  getAnimeReleaseCalendar,
};

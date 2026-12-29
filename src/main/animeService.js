const ANILIST_URL = 'https://graphql.anilist.co';
const CACHE_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours
const MAX_CACHE_ENTRIES = 250;

const mappingCache = new Map();

function normalizeTitle(str) {
  return String(str || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function isAnimeMedia(details) {
  if (!details || typeof details !== 'object') return false;
  const genres = Array.isArray(details.genres) ? details.genres : [];
  const hasAnimationGenre = genres.some((g) => Number(g.id) === 16 || String(g.name || '').toLowerCase() === 'animation');
  if (!hasAnimationGenre) return false;

  const lang = String(details.original_language || '').toLowerCase();
  if (lang === 'ja') return true;

  const originCountries = Array.isArray(details.origin_country) ? details.origin_country : [];
  if (originCountries.some((c) => String(c).toUpperCase() === 'JP')) return true;

  const prodCountries = Array.isArray(details.production_countries) ? details.production_countries : [];
  if (prodCountries.some((c) => String(c.iso_3166_1 || '').toUpperCase() === 'JP')) return true;

  return false;
}

function getCache(key) {
  const entry = mappingCache.get(key);
  if (!entry) return null;
  if (Date.now() - entry.timestamp > CACHE_TTL_MS) {
    mappingCache.delete(key);
    return null;
  }
  return entry.value;
}

function setCache(key, value) {
  if (mappingCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = mappingCache.keys().next().value;
    if (oldestKey) mappingCache.delete(oldestKey);
  }
  mappingCache.set(key, { value, timestamp: Date.now() });
}

async function queryAniList(search, formats = null) {
  const query = `
    query ($search: String, $formats: [MediaFormat]) {
      Page(page: 1, perPage: 10) {
        media(search: $search, type: ANIME, format_in: $formats, sort: [SEARCH_MATCH, POPULARITY_DESC]) {
          id
          idMal
          format
          episodes
          popularity
          startDate {
            year
          }
          title {
            romaji
            english
            native
          }
        }
      }
    }
  `;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 9000);
  try {
    const variables = { search };
    if (Array.isArray(formats) && formats.length > 0) {
      variables.formats = formats;
    }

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
      throw new Error(`AniList HTTP ${res.status}`);
    }
    const json = await res.json();
    return json?.data?.Page?.media || [];
  } finally {
    clearTimeout(timeout);
  }
}

function scoreCandidate(item, { targetTitles, targetYear, season, isMovie }) {
  const candidates = [
    item?.title?.english,
    item?.title?.romaji,
    item?.title?.native,
  ]
    .filter(Boolean)
    .map(normalizeTitle);

  let score = 0;

  // Format alignment
  if (isMovie && item.format === 'MOVIE') score += 45;
  if (!isMovie && (item.format === 'TV' || item.format === 'TV_SHORT' || item.format === 'ONA')) score += 35;

  // Title similarity
  for (const target of targetTitles) {
    if (!target) continue;
    for (const c of candidates) {
      if (c === target) {
        score += 120;
      } else if (c.startsWith(target) || target.startsWith(c)) {
        score += 65;
      } else if (c.includes(target) || target.includes(c)) {
        score += 40;
      }
    }
  }

  // Year match
  const itemYear = item?.startDate?.year;
  if (targetYear && itemYear) {
    const diff = Math.abs(itemYear - targetYear);
    if (diff === 0) score += 70;
    else if (diff === 1) score += 35;
    else if (diff <= 2) score += 10;
    else score -= Math.min(40, diff * 4);
  }

  // Season indicator bonus for season > 1
  if (!isMovie && season > 1) {
    const combined = candidates.join(' ');
    const seasonPatterns = [
      `season ${season}`,
      `${season}nd season`,
      `${season}rd season`,
      `${season}th season`,
      `part ${season}`,
      ` s${season} `,
      `${season}`,
    ];
    if (seasonPatterns.some((p) => combined.includes(p.trim()))) {
      score += 45;
    }
  }

  // Popularity tiebreaker
  if (Number.isFinite(item.popularity)) {
    score += Math.min(20, item.popularity / 20000);
  }

  return score;
}

function getAbsoluteEpisodeNumber(details, season, episode) {
  const seasons = Array.isArray(details?.seasons) ? details.seasons : [];
  let priorEpisodes = 0;
  for (const s of seasons) {
    if (s.season_number > 0 && s.season_number < season) {
      priorEpisodes += Number(s.episode_count || 0);
    }
  }
  return priorEpisodes + episode;
}

async function resolveAnimeMapping(details, mediaType, season = 1, episode = 1) {
  const isMovie = mediaType === 'movie';
  const showTitle = String(details?.title || details?.name || '').trim();
  const originalTitle = String(details?.original_title || details?.original_name || '').trim();
  if (!showTitle && !originalTitle) return null;

  const safeSeason = isMovie ? 1 : Math.max(1, Number(season) || 1);
  const safeEpisode = isMovie ? 1 : Math.max(1, Number(episode) || 1);
  const cacheKey = `${mediaType}:${details.id}:s${safeSeason}`;

  const cached = getCache(cacheKey);
  if (cached) {
    const mappedEpisode = isMovie
      ? 1
      : cached.useAbsoluteEpisode
        ? getAbsoluteEpisodeNumber(details, safeSeason, safeEpisode)
        : safeEpisode;
    return { ...cached, episodeNumber: mappedEpisode };
  }

  const formats = isMovie ? ['MOVIE'] : ['TV', 'TV_SHORT', 'ONA', 'OVA'];
  const seasons = Array.isArray(details?.seasons) ? details.seasons : [];
  const currentSeasonObj = !isMovie ? seasons.find((s) => s.season_number === safeSeason) : null;

  const baseRelease = isMovie ? details.release_date : details.first_air_date;
  const seasonRelease = currentSeasonObj?.air_date || baseRelease || '';
  const targetYear = seasonRelease ? Number.parseInt(seasonRelease.slice(0, 4), 10) : null;
  const baseYear = baseRelease ? Number.parseInt(baseRelease.slice(0, 4), 10) : null;

  const seasonName = currentSeasonObj?.name ? String(currentSeasonObj.name).trim() : '';
  const hasDescriptiveSeasonName =
    seasonName &&
    !/^season\s*\d+$/i.test(seasonName) &&
    !/^specials$/i.test(seasonName) &&
    seasonName.toLowerCase() !== showTitle.toLowerCase();

  try {
    let bestSeasonMatch = null;

    if (!isMovie && safeSeason > 1) {
      const queries = [];
      if (hasDescriptiveSeasonName) {
        queries.push(`${showTitle} ${seasonName}`);
      }
      queries.push(`${showTitle} Season ${safeSeason}`);

      const targetTitles = queries.map(normalizeTitle);
      let candidates = [];
      for (const q of queries) {
        const res = await queryAniList(q, formats).catch(() => []);
        candidates = candidates.concat(res);
        if (candidates.length >= 6) break;
      }

      const unique = new Map();
      for (const item of candidates) {
        if (item?.id) unique.set(item.id, item);
      }

      let topScore = -Infinity;
      for (const item of unique.values()) {
        const s = scoreCandidate(item, {
          targetTitles: [...targetTitles, normalizeTitle(showTitle)],
          targetYear,
          season: safeSeason,
          isMovie: false,
        });
        if (s > topScore) {
          topScore = s;
          bestSeasonMatch = item;
        }
      }

      // Check if match is actually a separate season entry or the base long-running show
      if (bestSeasonMatch && topScore >= 90) {
        const totalAniListEps = Number(bestSeasonMatch.episodes || 0);
        const useAbsoluteEpisode =
          (totalAniListEps === 0 && bestSeasonMatch.startDate?.year && baseYear && bestSeasonMatch.startDate.year === baseYear) ||
          (totalAniListEps > 0 && getAbsoluteEpisodeNumber(details, safeSeason, 1) > 1 && totalAniListEps > (currentSeasonObj?.episode_count || 0) * 1.6);

        const mapped = {
          anilistId: bestSeasonMatch.id,
          malId: bestSeasonMatch.idMal || null,
          title: bestSeasonMatch.title?.english || bestSeasonMatch.title?.romaji || showTitle,
          format: bestSeasonMatch.format,
          useAbsoluteEpisode,
        };
        setCache(cacheKey, mapped);
        return {
          ...mapped,
          episodeNumber: useAbsoluteEpisode
            ? getAbsoluteEpisodeNumber(details, safeSeason, safeEpisode)
            : safeEpisode,
        };
      }
    }

    // Primary lookup (Movies, Season 1, or fallback for long-running shows like One Piece)
    let results = await queryAniList(showTitle || originalTitle, formats).catch(() => []);
    if (results.length === 0 && originalTitle && originalTitle !== showTitle) {
      results = await queryAniList(originalTitle, formats).catch(() => []);
    }

    if (results.length === 0) {
      return null;
    }

    const targetTitles = [normalizeTitle(showTitle), normalizeTitle(originalTitle)].filter(Boolean);
    let best = null;
    let bestScore = -Infinity;
    for (const item of results) {
      const s = scoreCandidate(item, {
        targetTitles,
        targetYear: isMovie || safeSeason === 1 ? targetYear : baseYear,
        season: 1,
        isMovie,
      });
      if (s > bestScore) {
        bestScore = s;
        best = item;
      }
    }

    if (!best) return null;

    const useAbsoluteEpisode = !isMovie && safeSeason > 1;
    const mapped = {
      anilistId: best.id,
      malId: best.idMal || null,
      title: best.title?.english || best.title?.romaji || showTitle,
      format: best.format,
      useAbsoluteEpisode,
    };

    setCache(cacheKey, mapped);
    return {
      ...mapped,
      episodeNumber: isMovie
        ? 1
        : useAbsoluteEpisode
          ? getAbsoluteEpisodeNumber(details, safeSeason, safeEpisode)
          : safeEpisode,
    };
  } catch (err) {
    console.error('Anime mapping lookup failed:', err.message);
    return null;
  }
}

// Clean, single-list anime embed server templates (easy to add/reorder providers anytime).
// `idType`: 'anilist' (preferred, clean AniList IDs) or 'mal' (auto-resolved silently behind the scenes).
const ANIME_SERVER_TEMPLATES = [
  {
    label: 'MegaPlay',
    idType: 'anilist',
    buildUrl: ({ id, ep, mode }) => `https://megaplay.buzz/stream/ani/${id}/${ep}/${mode}`,
  },
  {
    label: 'VidNest',
    idType: 'anilist',
    buildUrl: ({ id, ep, mode }) => `https://vidnest.fun/anime/${id}/${ep}/${mode}`,
  },
  {
    label: 'AnimePahe',
    idType: 'anilist',
    buildUrl: ({ id, ep, mode }) => `https://vidnest.fun/animepahe/${id}/${ep}/${mode}`,
  },
  {
    label: 'VidPlus',
    idType: 'anilist',
    buildUrl: ({ id, ep, mode }) => `https://player.vidplus.to/embed/anime/${id}/${ep}?dub=${mode === 'dub' ? 'true' : 'false'}`,
  },
  {
    label: 'VidLink',
    idType: 'mal',
    buildUrl: ({ id, ep, mode }) => `https://vidlink.pro/anime/${id}/${ep}/${mode}?fallback=true`,
  },
];

function buildAnimeServers({ animeMeta, audio = 'sub', mediaType = 'tv', tmdbId, season = 1, episode = 1 }) {
  const mode = audio === 'dub' ? 'dub' : 'sub';
  const ep = Math.max(1, Number(animeMeta?.episodeNumber || (mediaType === 'movie' ? 1 : episode)) || 1);
  const servers = [];

  for (const tpl of ANIME_SERVER_TEMPLATES) {
    const id = tpl.idType === 'anilist' ? animeMeta?.anilistId : animeMeta?.malId;
    if (!id) continue;
    servers.push({
      name: `Server ${servers.length + 1} (${tpl.label} · ${mode.toUpperCase()})`,
      url: tpl.buildUrl({ id, ep, mode }),
      provider: tpl.label,
      idType: tpl.idType,
      supportsAudio: true,
    });
  }

  // Fallback TMDB server in case an anime entry is missing from AniList
  if (mediaType === 'movie') {
    servers.push({
      name: servers.length === 0 ? 'Server 1 (VidLink)' : 'Fallback (VidLink)',
      url: `https://vidlink.pro/movie/${tmdbId}`,
      supportsAudio: false,
    });
    if (servers.length < 3) {
      servers.push({
        name: 'Fallback (2Embed)',
        url: `https://www.2embed.cc/embed/${tmdbId}`,
        supportsAudio: false,
      });
    }
  } else {
    servers.push({
      name: servers.length === 0 ? 'Server 1 (VidLink)' : 'Fallback (VidLink)',
      url: `https://vidlink.pro/tv/${tmdbId}/${season}/${episode}`,
      supportsAudio: false,
    });
    if (servers.length < 3) {
      servers.push({
        name: 'Fallback (2Embed)',
        url: `https://www.2embed.cc/embedtv/${tmdbId}&s=${season}&e=${episode}`,
        supportsAudio: false,
      });
    }
  }

  return servers;
}

const calendarCache = { data: null, timestamp: 0 };
const CALENDAR_CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes

function mapCalendarMedia(m) {
  if (!m || !m.id || m.isAdult) return null;
  return {
    anilistId: m.id,
    malId: m.idMal || null,
    title: m.title?.english || m.title?.romaji || m.title?.native || 'Untitled',
    titleRomaji: m.title?.romaji || '',
    format: m.format || 'TV',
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
      upcomingTv: Page(page: 1, perPage: 24) {
        media(type: ANIME, format_in: [TV, TV_SHORT, ONA], status: NOT_YET_RELEASED, isAdult: false, sort: POPULARITY_DESC) {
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

    const upcomingMovies = (json?.data?.upcomingMovies?.media || [])
      .map(mapCalendarMedia)
      .filter(Boolean);

    const upcomingTv = (json?.data?.upcomingTv?.media || [])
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
  isAnimeMedia,
  resolveAnimeMapping,
  buildAnimeServers,
  getAnimeReleaseCalendar,
};

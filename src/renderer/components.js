// Reusable DOM builders (safe textContent escaping, zero duplicate card templates)

const TMDB_IMG_W500 = 'https://image.tmdb.org/t/p/w500';
const TMDB_IMG_W185 = 'https://image.tmdb.org/t/p/w185';
const TMDB_IMG_W92 = 'https://image.tmdb.org/t/p/w92';
const TMDB_IMG_ORIG = 'https://image.tmdb.org/t/p/original';

function el(tag, className = '', attrs = {}) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  for (const [k, v] of Object.entries(attrs)) {
    if (v !== undefined && v !== null) node.setAttribute(k, String(v));
  }
  return node;
}

function createPlayOverlay() {
  const overlay = el(
    'div',
    'absolute inset-0 pointer-events-none bg-gradient-to-t from-black/85 via-black/30 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300 flex items-center justify-center'
  );
  const circle = el(
    'div',
    'w-12 h-12 rounded-full bg-rose-600/90 text-white flex items-center justify-center shadow-glow-md transform scale-75 group-hover:scale-100 transition duration-300'
  );
  circle.innerHTML = '<svg class="w-5 h-5 ml-0.5 fill-current" viewBox="0 0 24 24"><path d="M8 5v14l11-7z"/></svg>';
  overlay.appendChild(circle);
  return overlay;
}

function createMediaCard(item, options = {}) {
  const {
    forcedType = null,
    badgeLabel = null,
    subtitleOverride = null,
    season = null,
    episode = null,
    isAnime = false,
    posterUrl = null,
    onClick = null,
    onRemove = null,
    footerNode = null,
    statusBadge = null,
  } = options;

  const mediaType = forcedType || item.media_type || (item.first_air_date || item.name ? 'tv' : 'movie');
  const itemIsAnime = Boolean(isAnime || item.is_anime);
  const titleText = item.title || item.name || 'Untitled';
  const posterPath = item.poster_path || item.poster;
  const rating = item.vote_average ? Number(item.vote_average).toFixed(1) : null;
  const rawDate = item.release_date || item.first_air_date || '';
  const year = rawDate ? rawDate.slice(0, 4) : '';

  const wrapper = el('div', 'group relative flex flex-col transition duration-300 transform hover:-translate-y-1.5');
  const queryParts = [];
  if (itemIsAnime && Number.isInteger(episode)) {
    queryParts.push(`episode=${episode}`);
  } else if (mediaType === 'tv' && Number.isInteger(season) && Number.isInteger(episode)) {
    queryParts.push(`season=${season}`, `episode=${episode}`);
  }
  const query = queryParts.length > 0 ? `?${queryParts.join('&')}` : '';
  const targetHref = itemIsAnime
    ? `#/watch/anime/${encodeURIComponent(item.anilistId || item.id)}${query}`
    : `#/watch/${encodeURIComponent(mediaType)}/${encodeURIComponent(item.id)}${query}`;

  const link = el('a', 'block', { href: onClick ? '#/' : targetHref });
  if (typeof onClick === 'function') {
    link.addEventListener('click', (e) => {
      e.preventDefault();
      onClick(e);
    });
  }

  const posterBox = el(
    'div',
    `relative aspect-[2/3] w-full rounded-2xl overflow-hidden glass-card border border-white/10 ${itemIsAnime ? 'group-hover:border-sky-400/60 group-hover:shadow-[0_12px_30px_-5px_rgba(14,165,233,0.3)]' : 'group-hover:border-rose-500/60 group-hover:shadow-[0_12px_30px_-5px_rgba(225,29,72,0.35)]'} transition-all duration-300`
  );

  const resolvedPosterSrc =
    posterUrl ||
    (typeof posterPath === 'string' && posterPath.startsWith('/')
      ? `${TMDB_IMG_W500}${posterPath}`
      : typeof posterPath === 'string' && /^https?:\/\//i.test(posterPath)
        ? posterPath
        : '');
  if (resolvedPosterSrc) {
    const img = el('img', 'w-full h-full object-cover group-hover:scale-105 transition-transform duration-500', {
      src: resolvedPosterSrc,
      alt: titleText,
      loading: 'lazy',
      decoding: 'async',
      fetchpriority: 'low',
    });
    posterBox.appendChild(img);
  } else {
    const noPoster = el('div', 'w-full h-full bg-zinc-900 flex items-center justify-center p-2 text-center text-zinc-500 text-xs');
    noPoster.textContent = 'No Poster';
    posterBox.appendChild(noPoster);
  }

  const badges = el('div', 'absolute top-2.5 left-2.5 right-2.5 flex items-center justify-between pointer-events-none gap-1');
  if (rating && Number(rating) > 0) {
    const starBadge = el(
      'span',
      'px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-black/65 backdrop-blur-md text-amber-300 border border-white/10 flex items-center gap-1 shadow-sm'
    );
    starBadge.textContent = `⭐ ${rating}`;
    badges.appendChild(starBadge);
  }

  const pillText = badgeLabel || (itemIsAnime ? (mediaType === 'movie' ? 'Anime Film' : 'Anime') : mediaType === 'tv' ? 'TV Series' : 'Movie');
  const pillColorClass = itemIsAnime
    ? 'text-violet-300 border-violet-400/30'
    : 'text-rose-300 border-white/10';
  const typeBadge = el(
    'span',
    `px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider bg-black/65 backdrop-blur-md border shadow-sm ml-auto capitalize ${pillColorClass}`
  );
  typeBadge.textContent = pillText;
  badges.appendChild(typeBadge);
  posterBox.appendChild(badges);

  if (statusBadge && statusBadge.label) {
    const statusPill = el(
      'span',
      `absolute bottom-2.5 left-2.5 z-10 px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider backdrop-blur-md border shadow-sm pointer-events-none ${statusBadge.className || 'bg-sky-500/85 text-white border-sky-300/40'}`
    );
    statusPill.textContent = statusBadge.label;
    posterBox.appendChild(statusPill);
  }

  posterBox.appendChild(createPlayOverlay());
  link.appendChild(posterBox);

  const meta = el('div', 'mt-2.5');
  const titleEl = el('p', `media-card-title whitespace-normal break-words leading-snug font-bold text-xs sm:text-sm text-zinc-100 ${itemIsAnime ? 'group-hover:text-violet-400' : 'group-hover:text-rose-400'} transition`);
  titleEl.textContent = titleText;
  meta.appendChild(titleEl);

  const subEl = el('span', 'text-[10px] text-zinc-400 mt-0.5 block truncate');
  if (subtitleOverride) {
    subEl.textContent = subtitleOverride;
  } else {
    const label = itemIsAnime
      ? (mediaType === 'movie' ? 'Anime Movie' : 'Anime Series')
      : (mediaType === 'tv' ? 'TV Series' : 'Movie');
    subEl.textContent = year ? `${year} • ${label}` : label;
  }
  meta.appendChild(subEl);
  link.appendChild(meta);

  wrapper.appendChild(link);

  if (footerNode) {
    wrapper.appendChild(footerNode);
  }

  if (typeof onRemove === 'function') {
    const removeBtn = el(
      'button',
      'absolute top-2.5 right-2.5 z-20 w-7 h-7 rounded-full bg-black/80 hover:bg-rose-600 border border-white/15 text-white flex items-center justify-center text-xs transition duration-200 shadow-md hover:scale-110 active:scale-95',
      { type: 'button', title: `Remove ${titleText}`, 'aria-label': `Remove ${titleText}` }
    );
    removeBtn.textContent = '✕';
    removeBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      onRemove();
    });
    wrapper.appendChild(removeBtn);
  }

  return wrapper;
}

function createSectionHeading(title, subtitle = '') {
  const wrap = el('div', 'mb-5');
  const h2 = el('h2', 'text-lg sm:text-2xl font-display font-bold text-white flex items-center gap-2.5');
  const bar = el('span', 'w-1.5 h-6 bg-rose-500 rounded-full shadow-glow-sm shrink-0');
  h2.append(bar, document.createTextNode(title));
  wrap.appendChild(h2);

  if (subtitle) {
    const p = el('p', 'mt-1 ml-4 text-xs text-zinc-400');
    p.textContent = subtitle;
    wrap.appendChild(p);
  }
  return wrap;
}

function createLoadingState(message = 'Loading StreamHUB...') {
  const box = el('div', 'flex flex-col items-center justify-center py-24 gap-4');
  const spinner = el('div', 'w-10 h-10 border-4 border-rose-500/30 border-t-rose-500 rounded-full animate-spin');
  const text = el('p', 'text-xs font-semibold text-zinc-400');
  text.textContent = message;
  box.append(spinner, text);
  return box;
}

function appendInlineMarkdown(parent, rawText) {
  const tokenRegex = /(\*\*[^*]+\*\*|`[^`]+`)/g;
  const parts = String(rawText || '').split(tokenRegex);
  for (const part of parts) {
    if (!part) continue;
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      const strong = el('strong', 'font-bold text-white');
      strong.textContent = part.slice(2, -2);
      parent.appendChild(strong);
    } else if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      const code = el('code', 'px-1.5 py-0.5 rounded bg-zinc-800/90 text-violet-300 font-mono text-[11px]');
      code.textContent = part.slice(1, -1);
      parent.appendChild(code);
    } else {
      parent.appendChild(document.createTextNode(part));
    }
  }
}

function renderSafeMarkdown(rawText) {
  const frag = document.createDocumentFragment();
  const lines = String(rawText || '').replace(/\r\n/g, '\n').split('\n');
  let activeList = null;

  const flushList = () => {
    if (activeList) {
      frag.appendChild(activeList);
      activeList = null;
    }
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      flushList();
      continue;
    }

    const headingMatch = line.match(/^(#{1,3})\s+(.*)$/);
    if (headingMatch) {
      flushList();
      const level = headingMatch[1].length;
      const cls =
        level === 1
          ? 'text-sm font-display font-bold text-white mt-3 first:mt-0 mb-1.5'
          : level === 2
            ? 'text-xs font-display font-bold text-violet-300 uppercase tracking-wider mt-3 first:mt-0 mb-1'
            : 'text-xs font-bold text-zinc-100 mt-2.5 first:mt-0 mb-1';
      const h = el(level === 1 ? 'h4' : 'h5', cls);
      appendInlineMarkdown(h, headingMatch[2]);
      frag.appendChild(h);
      continue;
    }

    const bulletMatch = line.match(/^[-*•]\s+(.*)$/);
    if (bulletMatch) {
      if (!activeList || activeList.tagName !== 'UL') {
        flushList();
        activeList = el('ul', 'list-disc pl-5 space-y-1 my-1.5 text-zinc-300');
      }
      const li = el('li');
      appendInlineMarkdown(li, bulletMatch[1]);
      activeList.appendChild(li);
      continue;
    }

    const numberedMatch = line.match(/^\d+\.\s+(.*)$/);
    if (numberedMatch) {
      if (!activeList || activeList.tagName !== 'OL') {
        flushList();
        activeList = el('ol', 'list-decimal pl-5 space-y-1 my-1.5 text-zinc-300');
      }
      const li = el('li');
      appendInlineMarkdown(li, numberedMatch[1]);
      activeList.appendChild(li);
      continue;
    }

    flushList();
    const p = el('p', 'my-1.5 text-zinc-300');
    appendInlineMarkdown(p, line);
    frag.appendChild(p);
  }

  flushList();
  return frag;
}

window.StreamComponents = {
  TMDB_IMG_W500,
  TMDB_IMG_W185,
  TMDB_IMG_W92,
  TMDB_IMG_ORIG,
  el,
  createMediaCard,
  createSectionHeading,
  createLoadingState,
  renderSafeMarkdown,
};

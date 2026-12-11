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
    onRemove = null,
  } = options;

  const mediaType = forcedType || item.media_type || (item.first_air_date || item.name ? 'tv' : 'movie');
  const titleText = item.title || item.name || 'Untitled';
  const posterPath = item.poster_path || item.poster;
  const rating = item.vote_average ? Number(item.vote_average).toFixed(1) : null;
  const rawDate = item.release_date || item.first_air_date || '';
  const year = rawDate ? rawDate.slice(0, 4) : '';

  const wrapper = el('div', 'group relative flex flex-col transition duration-300 transform hover:-translate-y-1.5');
  const query = mediaType === 'tv' && Number.isInteger(season) && Number.isInteger(episode)
    ? `?season=${season}&episode=${episode}`
    : '';
  const targetHref = `#/watch/${encodeURIComponent(mediaType)}/${encodeURIComponent(item.id)}${query}`;

  const link = el('a', 'block', { href: targetHref });

  const posterBox = el(
    'div',
    'relative aspect-[2/3] w-full rounded-2xl overflow-hidden glass-card border border-white/10 group-hover:border-rose-500/60 group-hover:shadow-[0_12px_30px_-5px_rgba(225,29,72,0.35)] transition-all duration-300'
  );

  if (typeof posterPath === 'string' && posterPath.startsWith('/')) {
    const img = el('img', 'w-full h-full object-cover group-hover:scale-105 transition-transform duration-500', {
      src: `${TMDB_IMG_W500}${posterPath}`,
      alt: titleText,
      loading: 'lazy',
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

  const pillText = badgeLabel || (mediaType === 'tv' ? 'TV Series' : 'Movie');
  const typeBadge = el(
    'span',
    'px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider bg-black/65 backdrop-blur-md text-rose-300 border border-white/10 shadow-sm ml-auto capitalize'
  );
  typeBadge.textContent = pillText;
  badges.appendChild(typeBadge);
  posterBox.appendChild(badges);

  posterBox.appendChild(createPlayOverlay());
  link.appendChild(posterBox);

  const meta = el('div', 'mt-2.5');
  const titleEl = el('p', 'font-bold text-xs sm:text-sm text-zinc-100 group-hover:text-rose-400 truncate transition');
  titleEl.textContent = titleText;
  meta.appendChild(titleEl);

  const subEl = el('span', 'text-[10px] text-zinc-400 mt-0.5 block truncate');
  if (subtitleOverride) {
    subEl.textContent = subtitleOverride;
  } else {
    const label = mediaType === 'tv' ? 'TV Series' : 'Movie';
    subEl.textContent = year ? `${year} • ${label}` : label;
  }
  meta.appendChild(subEl);
  link.appendChild(meta);

  wrapper.appendChild(link);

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

window.StreamComponents = {
  TMDB_IMG_W500,
  TMDB_IMG_W185,
  TMDB_IMG_W92,
  TMDB_IMG_ORIG,
  el,
  createMediaCard,
  createSectionHeading,
  createLoadingState,
};

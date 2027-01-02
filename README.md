# StreamHUB Desktop App

Standalone Electron desktop application for **StreamHUB** — browse live-action movies and TV series, discover anime from a bundled offline catalog, use AniList for anime details, and manage your local watchlist in a dedicated app window.

## Highlights

- **Double-Click Windows App:** Built with Electron and packaged into a standalone `.exe` (no Python, Django, or browser required).
- **Fits Any Monitor Resolution:** Automatically adapts initial window bounds to your display's `workArea` (from 1366×768 laptops to 1440p, 4K, and ultrawide monitors), remembers your window size/maximized state safely across display changes, and uses fluid CSS grids + viewport-scaled player framing (`Wide Mode` & `F11` Fullscreen).
- **Built-In Anti-Ad Shield:** Combines EasyList/uBlock network + cosmetic + scriptlet filtering (`@ghostery/adblocker-electron`), supplemental ad-network/popunder host rules, and Electron popup/redirect blocking (`setWindowOpenHandler` + `will-frame-navigate`). The header controller shows filter status, blocked count, last blocked host, and controls to pause/resume filters or reset the count.
- **Persistent Library:** Your **Watchlist** and **Continue Watching** history are persisted locally in your Windows user app-data folder (`streamhub-state.json`).
- **Offline Anime Catalog:** Anime discovery and title search use the bundled cross-referenced database; artwork, details, and playback still need internet access.

## Anime Catalog Data

The Windows installer bundles `assets/anime-offline-database.jsonl` (about 59 MiB in the supplied snapshot). Anime listings and title search work from this local snapshot without AniList catalog requests. Poster images are remote URLs, and anime details and streaming still require an internet connection.

The dataset is attributed to [cedya77/anime-offline-database](https://github.com/cedya77/anime-offline-database) and [manami-project/anime-offline-database](https://github.com/manami-project/anime-offline-database). It is distributed under the [Open Database License (ODbL) 1.0](https://opendatacommons.org/licenses/odbl/1.0/) with contents under the [Database Contents License (DbCL) 1.0](https://opendatacommons.org/licenses/dbcl/1.0/). See [assets/ANIME-DATABASE-NOTICE.txt](./assets/ANIME-DATABASE-NOTICE.txt) for the bundled attribution notice.

## Output Executables (`dist/`)

After building, you'll find:
- `dist/StreamHUB-1.3.1-Setup.exe` — Windows installer (adds Desktop & Start Menu shortcuts).

## Download

[Download StreamHUB v1.3.1 for Windows](https://github.com/MrNoBody0402/StreamHub-App/releases/download/v1.3.1/StreamHUB-1.3.1-Setup.exe) · [Release notes and all downloads](https://github.com/MrNoBody0402/StreamHub-App/releases/tag/v1.3.1)

The release includes the Setup installer only (no portable executable). Existing installed versions can use the in-app updater to download and launch the v1.3.1 Setup installer.

## Patch Notes

### StreamHUB v1.3.1

- Added advanced anime filters for genres and release years, plus multiple sorting options.
- Added FrameXTV as a movie and TV streaming provider.
- Improved catalog navigation, scroll restoration, filtering, and pagination.
- Improved app responsiveness with batched rendering, lazy poster decoding, off-screen rendering optimization, and lower-cost infinite loading.

### StreamHUB v1.3.0

- Redesigned the app interface with a floating command-deck header, streamlined navigation, and updated genre shortcuts.
- Refreshed the catalog layout and media cards to make better use of the app window.
- Published the Windows Setup installer only; existing installed versions can update through the in-app updater.

### StreamHUB v1.2.8

- **Windows installer-only distribution:** Only the Setup.exe is built and released. Existing portable copies need to migrate to the installed version.

### StreamHUB v1.2.7

- Added 2 server providers for movies and TV series.
- **Anime catalog filtering:** Manga is excluded from anime discovery, search, recommendations, and release calendar entries; adult anime remains available.

### StreamHUB v1.2.6

- **Seasonal holiday themes:** Enable or disable Valentine’s, Halloween, and Christmas month-long wallpaper themes; choose automatic calendar switching or select a theme manually, with a live date and time badge.
- **Appearance settings:** Added seasonal theme controls to the Settings panel and persisted the selection across desktop app restarts.

### StreamHUB v1.2.5

- **AniList-powered anime:** Anime discovery, search, details, and watch pages use AniList data directly, while TMDB remains focused on live-action movies and TV.
- **Season-aware playback:** Anime seasons link through AniList relations, with season episode lists starting at Episode 1 and previous/next season navigation.
- **Improved anime discovery:** Adult anime and specials/OVAs are included by default, with settings to filter them; anime results are also available in global search suggestions and results.
- **Expanded discovery:** Anime recommendations, seasonal fallback titles, and adult-aware release calendar entries make more related anime easier to find.
- **Ad Shield controls:** Expanded ad/pop-under filtering and a header controller for pausing/resuming filters and resetting block statistics.
- **New Settings panel:** Configure default anime audio and server, Continue Watching history, anime content visibility, default anime section, card density, accent color, and reduced motion.
- **UI refinements:** Updated discovery cards and navigation, with preference-driven appearance options while retaining local watchlist and playback-history syncing.

### StreamHUB v1.2.2

- **Updated anime streaming servers:** Added 2 new servers and removed 2 outdated servers, leaving 5 AniList-based servers active.

### StreamHUB v1.2.1

- **Separated anime catalogs:** Anime movies and series are separated from Explore, Movies, and TV Series, including catalog search and genre results.
- **Separated watch progress:** Anime progress appears in the Anime tab's Continue Watching section; regular movie and TV progress stays in the matching catalog tabs.

### StreamHUB v1.2.0

- **AniList account login and list sync:** Sign in with an AniList account using the OAuth popup or a manual access token. Tokens are encrypted with Windows `safeStorage`.
- **AniList status controls:** Mark anime as Watching, Planning, or Complete from Anime cards, the Release Calendar, or the Watch page; episode progress syncs to AniList.
- **My AniList sub-tab:** Browse and manage synced Watching, Planning, and Complete lists inside the Anime tab, with one-click playback.
- **Anime Release Calendar:** Added an AniList-powered calendar for weekly airing series, upcoming movies, and upcoming TV series, with type, weekday, and My AniList filters.
- **Updater reliability:** Refreshes the latest release asset URL if a download link returns 404.

### StreamHUB v1.1.1

- Refined category tabs with larger labels and a clearer selected state.
- Added visible selected highlights for regular and anime genres.
- Removed the fullscreen toolbar button; the F11 shortcut remains available.

## Development Commands

```bash
# Run in development
npm start

# Rebuild CSS only
npm run build:css

# Build Windows setup installer
npm run build:win
```

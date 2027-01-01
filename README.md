# StreamHUB Desktop App

Standalone Electron desktop application for **StreamHUB** — browse live-action movies and TV series, discover and stream anime from AniList, explore actor filmographies, and manage your local watchlist in a dedicated app window.

## Highlights

- **Double-Click Windows App:** Built with Electron and packaged into a standalone `.exe` (no Python, Django, or browser required).
- **Fits Any Monitor Resolution:** Automatically adapts initial window bounds to your display's `workArea` (from 1366×768 laptops to 1440p, 4K, and ultrawide monitors), remembers your window size/maximized state safely across display changes, and uses fluid CSS grids + viewport-scaled player framing (`Wide Mode` & `F11` Fullscreen).
- **Built-In Anti-Ad Shield:** Combines EasyList/uBlock network + cosmetic + scriptlet filtering (`@ghostery/adblocker-electron`), supplemental ad-network/popunder host rules, and Electron popup/redirect blocking (`setWindowOpenHandler` + `will-frame-navigate`). The header controller shows filter status, blocked count, last blocked host, and controls to pause/resume filters or reset the count.
- **Persistent Library:** Your **Watchlist** and **Continue Watching** history are persisted locally in your Windows user app-data folder (`streamhub-state.json`).

## Output Executables (`dist/`)

After building, you'll find:
- `dist/StreamHUB-1.2.8-Setup.exe` — Windows installer (adds Desktop & Start Menu shortcuts).

## Patch Notes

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

## Development Commands

```bash
# Run in development
npm start

# Rebuild CSS only
npm run build:css

# Build Windows setup installer
npm run build:win
```

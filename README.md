# StreamHUB Desktop App

Standalone Electron desktop application for **StreamHUB** — browse trending movies, popular TV series, actor filmographies, manage your local watchlist, and stream directly in a dedicated app window without opening a browser.

## Highlights

- **Double-Click Windows App:** Built with Electron and packaged into a standalone `.exe` (no Python, Django, or browser required).
- **Fits Any Monitor Resolution:** Automatically adapts initial window bounds to your display's `workArea` (from 1366×768 laptops to 1440p, 4K, and ultrawide monitors), remembers your window size/maximized state safely across display changes, and uses fluid CSS grids + viewport-scaled player framing (`Wide Mode` & `F11` Fullscreen).
- **Built-In Anti-Ad Shield:** Combines EasyList/uBlock network + cosmetic + scriptlet filtering (`@ghostery/adblocker-electron`), streaming popunder domain blocking, and Electron popup/redirect blocking (`setWindowOpenHandler` + `will-frame-navigate`), with a live `🛡️ Anti-Ad` status & blocked-count toggle in the header.
- **Persistent Library:** Your **Watchlist** and **Continue Watching** history are persisted locally in your Windows user app-data folder (`streamhub-state.json`).

## Output Executables (`dist/`)

After building, you'll find:
- `dist/StreamHUB-1.0.0-Portable.exe` — Double-click to run directly with zero installation.
- `dist/StreamHUB-1.0.0-Setup.exe` — Windows installer (adds Desktop & Start Menu shortcuts).

## Development Commands

```bash
# Run in development
npm start

# Rebuild CSS only
npm run build:css

# Build Windows portable .exe & installer
npm run build:win
```
# StreamHub-App

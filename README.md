# Knightmare Globe

A live world-news globe in Knightmare black and red. Sixty headlines across
six desks — Geopolitics, U.S., World, Technology, Science, and Local
(Stephenville / Erath County, TX) — plotted on an interactive 3D globe you
can drag, zoom, and tap to filter the stream by country.

**Live site:** https://adamdcash2k-sudo.github.io/news/
*(enable once under Settings → Pages → Deploy from a branch → `main` / root)*

## How it works

- `index.html` + `assets/` — the static site. The globe is rendered with
  [globe.gl](https://globe.gl) (three.js) and country polygons from
  [world-atlas](https://github.com/topojson/world-atlas), both via CDN.
- `scripts/fetch-news.mjs` — zero-dependency Node script that pulls publisher
  RSS feeds (BBC, The Guardian, Al Jazeera, DW, France 24, NPR, Ars Technica,
  ScienceDaily, NASA, Beneath the Surface News, Erath Comanche Scanner,
  The Flash Today), applies a quality gate (no "Untitled", no aggregators or
  blog platforms, no live blogs or roundups), dedupes globally, fills exactly
  10 headlines per desk, detects country mentions for the globe markers, and
  derives the 7-day forecast watch threads. Output: `data/news.json`.
- `.github/workflows/update-news.yml` — GitHub Actions runs the fetch script
  **every hour** and commits the new edition when it changes. GitHub Pages
  serves the update automatically.

## Run locally

```bash
node scripts/fetch-news.mjs          # regenerate data/news.json
python3 -m http.server 8000          # then open http://localhost:8000
```

Headlines link to their publishers; this site stores headlines and metadata
only, never article text.

## World Signals (P0 free APIs, Dec 30 2026)

`scripts/fetch-signals.mjs` pulls USGS earthquakes, GDACS disasters, GDELT
news signal, NOAA SWPC space weather, and NWS Stephenville forecast + Texas
alerts into `data/signals.json` on the same hourly Actions run. The page reads
only the cached JSON — never per-visitor API calls. Any source that fails
keeps its previous section marked stale. Attribution ships in the panel:
USGS, GDACS, GDELT Project, NOAA SWPC, National Weather Service.

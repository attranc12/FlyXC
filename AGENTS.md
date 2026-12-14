# AGENTS.md — FlyXC

Guidance for AI coding agents working on this repository.

## Project Overview

**FlyXC** is a pure client-side React 19 + TypeScript + Vite single-page application replicating `https://flyxc.app/` for cross-country paragliding flight planning, 2D/3D track analysis, airspace inspection, thermal/skyway overlays, and live atmospheric soundings.

- **Production URL**: `https://flyxc.1793555.xyz/` (Cloudflare Workers Static Assets, configured in `wrangler.jsonc`)
- **No backend server**: All track parsing, XC scoring, waypoint export, airspace parsing, and map rendering run client-side.
- **No simulated/synthetic data**: Do not add simulated pilots, synthetic elevation math, fake bundled airspaces, or offline simulated soundings. All external data must come from real APIs or user-uploaded files.
- **Default fallback location**: Đạ Tẻh (Đèo Con Ó), Lâm Đồng, Viet Nam (`11.6019° N, 107.5523° E`) when browser geolocation is unavailable or denied.

## Commands

```bash
npm run dev          # Vite dev server on http://localhost:5173
npx tsc --noEmit     # Strict TypeScript type-check
npm run build        # tsc -b && vite build -> dist/
npm run preview      # Preview production build on http://localhost:4173
npm test             # Run Vitest unit tests (src/__tests__/core.test.ts)
npm run deploy       # Build and deploy to Cloudflare Workers via wrangler
```

> **Localhost note**: Dev and preview bind `host: 'localhost'` (not `127.0.0.1`) in `vite.config.ts` because `thermal.kk7.ch` returns `200` + `access-control-allow-origin: *` for real hostnames and `localhost`, while returning `403` for raw IP addresses.

## Repository Structure

```text
├── index.html                        # Loads Google Fonts Roboto (300/400/500/700) + Line Awesome
├── vite.config.ts                    # Vite React + ES module worker config (host: localhost)
├── wrangler.jsonc                    # Cloudflare Workers Static Assets (flyxc.1793555.xyz)
├── airspace/
│   ├── PBT airspace.jpg              # Reference NOTAM map for Phetchabun (Thailand)
│   └── PBT_airspace.txt              # OpenAir (AC G) airspace file for PBT Zones B, C, D
├── public/favicon.svg
└── src/
    ├── App.tsx                       # Root app state, URL query sync (?3d, ?p, ?l, ?s, ?lat, ?lon, ?z)
    ├── main.tsx
    ├── types/flyxc.ts                # Core domain types
    ├── styles/flyxc.css              # FlyXC visual chrome, sidebar, planner card, modals, responsive layout
    ├── components/
    │   ├── MapView.tsx               # Keyless MapLibre GL JS v5 2D/3D map + native WebGL overlays
    │   ├── CanvasMapFallback.tsx     # Slippy-tile 2D canvas fallback when WebGL is unavailable
    │   ├── Sidebar.tsx               # Collapsible FlyXC sidebar menu
    │   ├── PlannerCard.tsx           # Floating XC route score, duration/speed steppers, actions
    │   ├── TrackChart.tsx            # Synchronized altitude/vario/speed chart & playback bar
    │   └── modals/                   # Preferences, Airspace, Live, LiveSettings, Track, Waypoint, Share, Sounding, About/Support
    ├── lib/
    │   ├── mapStyles.ts              # 8 base/topo styles, AWS Terrarium DEM, kk7 TMS URL builder
    │   ├── xcScorer.ts               # Exact 13-league multi-variant XC optimizer + WGS-84 Vincenty 28% FAI sectors
    │   ├── trackParser.ts            # IGC / GPX / KML parser + DEM ground elevation enrichment
    │   ├── airspaceParser.ts         # OpenAir (.txt/.openair) & GeoJSON parser
    │   ├── waypointExport.ts         # 7 export formats: cup, gpx, gpxRoute, kml, tsk, wpt, xctsk
    │   ├── elevation.ts              # Open-Meteo Copernicus DEM elevation lookup
    │   ├── sounding.ts               # Open-Meteo live atmospheric Skew-T sounding
    │   ├── geocoder.ts               # Place/site search
    │   ├── geo.ts                    # Haversine, bearing, circle polygon, Google Encoded Polyline
    │   ├── units.ts                  # Unit conversions & 13 league definitions
    │   └── storage.ts                # localStorage persistence, airspace filter presets, URL state
    ├── data/
    │   ├── airspaces.ts              # Airspace classes, types, category colors, filter helpers
    │   └── liveTracks.ts             # Tracker network names
    ├── workers/
    │   └── xcScorer.worker.ts        # Web Worker for scoring uploaded tracks without blocking UI
    └── __tests__/
        └── core.test.ts              # Vitest unit tests (polyline, IGC, XC scoring/FAI sectors, exports, OpenAir, kk7)
```

## Architecture Invariants & Gotchas

### MapLibre GL JS & 3D Terrain (`MapView.tsx`, `mapStyles.ts`)
- **Never gate overlay syncing on `map.isStyleLoaded()`**: MapLibre keeps `isStyleLoaded()` false while remote raster/DEM tiles are streaming. Always gate `syncMapOverlays` on `styleLoadedRef.current` (set in `style.load` / `load`, reset before `map.setStyle`).
- **Always call `map.setStyle(..., { diff: false })`** when switching map style or toggling 3D mode to avoid MapLibre style-diff errors around terrain.
- **Keep separate DEM sources** for 3D terrain (`terrarium-dem`) and hillshade (`terrarium-hillshade-dem`) to avoid MapLibre's shared-source quality warning.
- **WebGL fallback**: `isWebGLSupported()` + `try/catch` around `new maplibregl.Map(...)` automatically falls back to `CanvasMapFallback.tsx` in environments without WebGL. Keep visual styling in sync between both renderers.

### Skyways / Thermals (`thermal.kk7.ch`)
- Rendered as a **native MapLibre TMS raster layer** (`type: 'raster'`, `scheme: 'tms'`, `tileSize: 256`, `minzoom: 0`, `maxzoom: 13` for `skyways`, `12` for `thermals`) inserted before `hybrid-labels-layer` / `airspaces-fill` so it stays locked across pan/zoom/rotation and drapes natively onto 3D terrain.
- Track the mounted layer key in `mountedSkywaysKeyRef` (reset on `style.load` / `setStyle`) so opacity slider changes only call `setPaintProperty('skyways-layer', 'raster-opacity', ...)` without reloading tiles.

### XC Planning & Triangle Assistant (`xcScorer.ts`, `MapView.tsx`)
- **Multi-variant 13-league rules**: Matches `flyxc.app`'s optimizer (e.g., XContest has dual closing tiers: `1.4×` Flat / `1.6×` FAI at `<= 5%` gap with a 5% yellow closing circle, dropping to `1.2×` Flat / `1.4×` FAI at `<= 20%` gap with a 20% closing circle; `Out and return` applies only to UK leagues).
- **3-point closed routes (`[A, B, A]`)**: Circuit evaluation allows `0 <= s <= t1 <= t2 <= t3 <= f < m` for `n >= 3` so clicking **Close flight** on the default 2-point line immediately activates the two opposite-side FAI sectors.
- **Exact FAI sectors**: Uses `flyxc.app`'s analytical 3-arc boundary (`15` steps/arc = 45 vertices) with WGS-84 Vincenty direct projection (`#ff0000`, `#00ff00`, `#0000ff`, `0.3` fill / `0.5` stroke opacity) and solid yellow `#ffff00` closing circle. Zero-length legs are skipped cleanly without `NaN`.
- **Native WebGL XC handles & arrows (no DOM lag)**: All XC overlays are native MapLibre WebGL layers in exact z-order (`xc-fai-*` (`1.5px` stroke) -> `xc-closing-*` (`#ffff00` fill + `#b88600` stroke) -> `xc-raw-line` (`1.25px` black) -> `xc-opt-casing` (`5px` dark halo) -> `xc-opt-line` (`3px` colored) -> `xc-arrows-symbol` (`100px`-spaced 2× HiDPI white-haloed black chevrons) -> `xc-midpoints-circle` -> `xc-vertices-circle`). Never switch XC vertices/midpoints back to DOM `maplibregl.Marker`s or add CSS `transform` transitions, which cause handles to lag behind lines during map drag.
- **Shared `?p=` URLs**: Automatically fit map bounds on startup when `?p=` is present and no explicit `lat`/`lon` params are provided.

### Airspace Import (`airspaceParser.ts`, `App.tsx`)
- Supports OpenAir (`.txt`, `.openair`) and GeoJSON (`.geojson`, `.json`) via the sidebar importer or map drag-and-drop.
- Importing zones automatically enables their `icaoClass` and `type` in `airspace.filter` (so `AC G` / `AC W` imports are immediately visible even under the default `Free flight` preset) and fits the map bounds to the imported zones.

### Typography (`index.html`, `flyxc.css`)
- Matches `flyxc.app`: loads Google Fonts **Roboto** (`300, 400, 500, 700`) and **Line Awesome**; global `'Roboto', 'Helvetica Neue', sans-serif` at `16px`; XC planner card uses `'Roboto', Arial, sans-serif` with `13px` labels, `24px` bold numbers, and `0.7em` `#a9a9a9` bold units.

## Deployment & Verification

- **Cloudflare Workers**: Deploying requires `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` in the environment (never commit or log credentials).
  ```bash
  npm run build && npx wrangler deploy
  ```
- **Verification before committing or deploying**:
  1. Run `npx tsc --noEmit && npm run build && npm test`.
  2. When testing visually in headless Linux Chrome without a GPU, launch Chromium with `--no-sandbox --enable-unsafe-swiftshader --use-gl=angle --use-angle=swiftshader` so MapLibre WebGL renders instead of falling back to 2D canvas.

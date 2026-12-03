# Changelog

All notable changes to `realtime-3d-twin` will be documented in this file.

## [2.0.0] - 2026-12-03

### Added
- **Unified Auth (`ID/PW` · `SSO` · `Email OTP`) & PII Cryptography Inspector Tab** (`AuthSecurityTab`, `authClient.ts`, `#preset=auth`):
  - Interactive 5th monitor tab testing 5-failure lockout & shadow anti-enumeration counter, single-use SSO nonce replay rejection (`409`), Mock-Inbox 6-digit scoped HMAC Email OTP (60s cooldown + 1-time consume), and live `auth_accounts` AES-256-GCM IV rotation vs invariant HMAC Blind Index (works in both Live `:8080` and GitHub Pages Web Crypto `STANDALONE` modes).
  - Expanded Playwright Chromium E2E smoke gate to cover `#preset=auth`.

## [1.9.0] - 2026-12-03

### Added
- **Bidirectional 2D ↔ 3D Camera Position, Zoom & Heading Synchronization** (`cameraSync.ts`, `Map2DPanel.tsx`, `TwinCanvas.tsx`, `App.tsx`):
  - Target-centric spherical `2D → 3D` placement (`-45°` oblique pitch without screen-center drift) and `y=0` ground-plane ray intersection `3D → 2D` inverse with `cos(lat)` Mercator scale compensation.
  - Preserves exact geographic center, ground scale, and heading across `2D ⇄ 3D` mode switches AND supports live split-view synchronization (`🧭 2D↔3D 시점동기화 ON/OFF`) with rAF-throttled echo suppression.
  - Interactive **3D Compass Rose (North-Reset)** + `1–2–5` snapped dynamic **3D Ground Scale Bar** HUD and `cameraSync.test.ts` Vitest coverage.

## [1.8.0] - 2026-12-03

### Added
- **Reconciliation Scheduler & Blast-Radius Circuit Breaker Tab (`ActivityMonitorPanel`, `#preset=reconcile`)**: interactive 4th monitor tab testing Dry-Run diff planning (`REGISTER/UPDATE/STOP/RESTORE/TOUCH`), PII-masked audit tables, empty-source & >20% mass-deactivation circuit breakers, and Partial Unique Index lock contention (`Dual-Mode`: live `:8080` + standalone), plus Playwright E2E coverage in `e2e/smoke.mjs`.

## [1.7.0] - 2026-12-02

### Added
- **60-Tick Incident Replay Timeline Scrubber (`IncidentReplayDock`, `#preset=replay`)**: deterministic thermal/vibration cascade playback (`0..60` ticks) with 61-bar intensity sparkline, Play/Pause, instant scrubbing, and peak jump (`T-22s`).
- **`10,000`-Node Scale with Dedicated Web Worker Telemetry Offloading (`telemetryWorker.ts`)**: transfers compact `Uint32Array`/`Uint8Array`/`Float32Array` buffers off the main thread at `>=2,500` nodes to maintain 60fps `InstancedMesh` 1-Draw-Call rendering.
- **OpenLayers `MVT (.pbf)` Vector Tile Layer Mode & Zero-Polling `SSE` Stream Indicator**: switches between raster WMS PNG and `http://localhost:8080/tiles/v1/{z}/{x}/{y}.mvt` vector tiles (`~90%` bandwidth reduction) and connects to `/api/v1/stream/events` when `:8080` is online.
- **Playwright Chromium E2E Smoke Gate** in GitHub Actions (`deploy.yml`).

## [1.6.0] - 2026-12-02

### Added
- **Parallel Trench Corridor Buffer (`trenchHalfWidthMeters`) in 2D/3D & SVG Profile** (`subsurfaceSection.ts`, `SubsurfaceSectionPanel.tsx`, `Map2DPanel.tsx`, `TwinCanvas.tsx`): eliminates the `denom == 0` parallel-excavation blind spot via `segmentToSegmentDistance2D` lateral wall clearance analysis, 2D Mercator-compensated trench buffer polygons, and 3D translucent trench corridor box volumes + hazard conduit sleeves.
- **URL Hash Deep-Link Presets & 1-Click Permalink Sharing** (`urlTwinState.ts`, `App.tsx`): supports `#preset=subsurface`, `#preset=parallel`, `#preset=filter`, `#preset=monitor` and custom state permalinks (`🔗 현재 뷰 링크 복사`).
- **Dark Geospatial Control Room UI Publishing Redesign & Multi-Stage `Dockerfile`** (`index.html`, `styles.css`, `Dockerfile`): Pretendard Variable typography, `tabular-nums` telemetry alignment, segmented `.tool-cluster` 2D map command bar, responsive tablet/mobile breakpoints, and `nginx:1.27-alpine` production container.

## [1.5.0] - 2026-12-01

### Added
- **2D Section Line → Subsurface Utility 2D Cross-Section (`SubsurfaceSectionPanel`) & 3D Underground Pipe View** (`subsurfaceSection.ts`, `Map2DPanel.tsx`, `TwinCanvas.tsx`): projects WGS84 cut lines into `EPSG:5186` meters (preventing `+26.1%` Web Mercator scale inflation), computes chainage/crown/invert depths and `<0.8m` excavation clearance alerts across 6 utility corridors, and renders interactive SVG 2D profiles + 3D cylindrical pipes & excavation curtains with Dual-Mode `:8080` sync.
- **Expanded `Vitest` Geometry Suite** (`src/__tests__/subsurfaceSection.test.ts`) & Node 24 GitHub Actions upgrade (`actions/checkout@v6`, `actions/setup-node@v6`).

## [1.4.0] - 2026-12-01

### Added
- **`Vitest` Automated Unit Test Suite** (`src/__tests__/spatialAndPrecision.test.ts` & CI gate in `deploy.yml`): verifies `gridToWgs84` ↔ `wgs84ToGrid` round-trip, Ray-Casting Point-in-Polygon filtering, IEEE-754 `Float32` quantization drift vs `RTC` local-origin precision, CSV formula-injection neutralization, and Dual-Mode standalone fallback.
- Live visual preview screenshots (`docs/preview-v140-split.png`, `docs/preview-v140-monitor.png`) and `1.4.0` package metadata alignment.

## [1.3.0] - 2026-12-01

### Added
- **2D Polygon & Radius Draw-to-Filter 3D Sync**: OpenLayers `Polygon` / `Circle` spatial filter tools and 1-click preset filter highlighting matched 3D equipment nodes and rendering a 3D cyan filter volume while preserving single-draw-call `InstancedMesh` performance.
- **RTC Local-Origin (`lx, ly, lz`) vs Direct Float32 Jitter Pipeline**: live coordinate precision comparator quantifying `EPSG:3857` GPU `Float32` quantization drift (`~456.3mm`) versus lossless Relative-to-Center local offsets (`<0.008mm`), integrated with `:8080/openapi/v1/transform/local-origin`.

## [1.2.0] - 2026-12-01

### Added
- **4-Repo End-to-End Safety Zone Integration**: connects `spatial-data-qa` → `spatial-openapi-sdk` → 2D OpenLayers & 3D `ExtrudeGeometry` boundaries with live Point-in-Polygon breach counting.
- **3D `ClippingPlane` Cross-Section Cutaway Slider** with complete WebGL geometry/material disposal (`disposeObjectGroup`).
- Vendor bundle splitting (`three`, `openlayers`, `vendor` `manualChunks`) eliminating >500 kB build warnings.

## [1.1.0] - 2026-11-30

### Added
- **3-Tab Activity & Security Log Monitoring Console** (`ActivityMonitorPanel`): 24h traffic histogram, Top operations/layers with `Other` bucketing, `401/403/429` security block filter, formula-injection-safe UTF-8 BOM CSV export, 6s auto-refresh with monotonic sequence guard, and interactive 75% log pruning simulator.
- Watermark-free Dark OSM 2D basemap filter and responsive layout fixes verified via live browser QA.

## [1.0.0] - 2026-11-26

### Added
- Three.js `InstancedMesh` 3D digital twin renderer supporting up to 2,500 virtual equipment nodes in 1 draw call, with live FPS/Draw Call comparison against individual meshes.
- OpenLayers 2D GIS image map (`Map2DPanel`) supporting Built-in OGC WMS (`:8080`), Docker GeoServer WMS (`:8600`), and standalone Canvas WMS simulation, plus layer opacity, base map switching, and `LineString` distance measurement.
- `SPLIT` (2D WMS + 3D Twin), `3D`, and `2D` view switcher with bidirectional click/alarm camera focusing.
- Dual-Mode ecosystem client (`ecosystemClient.ts`) auto-connecting to `spatial-openapi-sdk` (`EPSG:5179` transform & rollup metrics) and `sql-tuning-lab` (index speedup & 8-way concurrent alarm ACK).
- GitHub Actions automated deployment to GitHub Pages with concurrency protection.

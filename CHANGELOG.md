# Changelog

All notable changes to `realtime-3d-twin` will be documented in this file.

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

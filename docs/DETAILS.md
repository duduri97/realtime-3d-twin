> 짧은 소개는 [README](../README.md)에 있습니다. 이 문서는 설계와 검증 상세입니다.

# realtime-3d-twin (`v2.7.0`)

[![Deploy to GitHub Pages](https://github.com/duduri97/realtime-3d-twin/actions/workflows/deploy.yml/badge.svg)](https://github.com/duduri97/realtime-3d-twin/actions/workflows/deploy.yml)
[![Vitest 25/25 + Playwright E2E](https://img.shields.io/badge/Tests-25%2F25_Vitest_%2B_Playwright_E2E-10b981)](https://github.com/duduri97/realtime-3d-twin/actions)
![Stack](https://img.shields.io/badge/Three.js_%2B_OpenLayers-React_19_%C2%B7_TypeScript-0ea5e9)

**OpenLayers 2D 지도와 Three.js 3D 장면을 한 화면에서 동기화하는 브라우저 디지털 트윈입니다.** 백엔드 없이 브라우저만으로 실행되고, 다른 3개 저장소의 백엔드와 연동하는 모드도 있습니다.

- **결과:** 설비 `10,000대`를 Draw Call 1회로 렌더 · 기준점 이동(RTC)으로 Float32 오차 `456.3mm → 0.008mm` · Vitest `25/25` + Playwright E2E
- **바로 보기:** [라이브 데모 · 지하관로 단면](https://duduri97.github.io/realtime-3d-twin/?from=github#preset=subsurface) · [60틱 사고 리플레이](https://duduri97.github.io/realtime-3d-twin/?from=github#preset=replay) · [평행 근접굴착 탐지](https://duduri97.github.io/realtime-3d-twin/?from=github#preset=parallel)

> **English Overview**: Browser-native 2D/3D geospatial digital twin built with **OpenLayers + Three.js + React 19 + TypeScript**. Renders **10,000 equipment nodes in 1 draw call** (`InstancedMesh` + Web Worker + Relative-To-Center local origin reducing Float32 jitter from `456.3mm` to `0.008mm`), features a custom **`dFdx/dFdy` screen-space white-massing GLSL shader**, **bidirectional 2D ↔ 3D spherical camera/heading sync**, **`EPSG:5186` subsurface utility cross-sections**, **7-utility excavation clearance reports**, and a **2-pass BFS underground pipe-break & valve isolation simulator**.

[![Realtime 3D Digital Twin Interactive Tour](demo-tour.gif)](https://duduri97.github.io/realtime-3d-twin/?from=github#preset=subsurface)

---

## 🎯 1-Click Live Scenarios (Zero Setup in Browser)

| Scenario | Core Engineering Point | Launch |
| :--- | :--- | :---: |
| **① Subsurface Cross-Section (`EPSG:5186`)** | Eliminates `+26.1%` Web Mercator length distortion · 6-utility SVG longitudinal profile + 3D trench volume + **7-utility clearance JSON report** | [**▶ Open**](https://duduri97.github.io/realtime-3d-twin/?from=github#preset=subsurface) |
| **② Parallel Trench Intrusion (`denom == 0`)** | Detects collinear parallel excavation blind spots via segment-to-segment distance & `±1.1m` 2D/3D trench corridor buffer | [**▶ Open**](https://duduri97.github.io/realtime-3d-twin/?from=github#preset=parallel) |
| **③ 2D → 3D Spatial Polygon Filter & RTC** | OpenLayers polygon/radius drawing → `InstancedMesh` 1-Draw-Call partial highlight + Float32 vs RTC precision inspector | [**▶ Open**](https://duduri97.github.io/realtime-3d-twin/?from=github#preset=filter) |
| **④ 60-Tick Incident Replay (`10,000` Nodes)** | Offloads `10,000`-node thermal/vibration propagation to a **Web Worker** + MVT vector tile overlay | [**▶ Open**](https://duduri97.github.io/realtime-3d-twin/?from=github#preset=replay) |
| **⑤ Master Reconciliation & Circuit Breaker** | Zero-Redis Partial Unique Index lock · pure-function Diff Planner (`Dry-Run`) · `EMPTY_SOURCE` & `>20% MASS_STOP` circuit breaker | [**▶ Open**](https://duduri97.github.io/realtime-3d-twin/?from=github#preset=reconcile) |
| **⑥ Unified Auth & `AES-256-GCM` Inspector** | Browser Web Crypto `AES-256-GCM` (random 96-bit IV rotation) + `HMAC-SHA256` Blind Index + one-time SSO Nonce (`409` replay block) | [**▶ Open**](https://duduri97.github.io/realtime-3d-twin/?from=github#preset=auth) |

![2D/3D Subsurface Utility Cross-Section & Trench Corridor View](preview-v160-subsurface.png)

---

## 🏗️ System & Rendering Architecture

```mermaid
flowchart LR
    OL["OpenLayers 2D Map (WMS / MVT .pbf)"] <-->|"Spherical -45 deg Target Sync & SwitchRaceGuard"| THREE["Three.js 3D Scene (InstancedMesh 1 Draw Call)"]
    WORKER["Web Worker (10,000 Nodes @ 60 Ticks)"] -->|"Float32 Matrix / Color Buffer"| THREE
    GLSL["dFdx/dFdy White-Massing GLSL + Timeseries VRAM Trimmer"] --> THREE
    BFS["2-Pass BFS Utility Valve Isolation Engine"] --> UI["Interactive SVG Schematic & Emergency JSON"]
```

---

## 🔬 Engineering Deep-Dives (`v1.9 ~ v2.7`)

### 1. Screen-Space `dFdx/dFdy` White-Massing GLSL Shader & Timeseries VRAM Trimming (`v2.2`)
- **Problem**: Large urban building meshes often lack clean vertex normals or consume excessive VRAM when loading multi-year (`2022 / 2024 / 2026`) historical snapshots simultaneously, while switching to 2D-only mode wasted GPU cycles.
- **Solution** (`src/buildingShader.ts`, `src/timeseriesVram.ts`):
  - Reconstructs crisp facet normals on the GPU in the fragment shader via screen-space derivatives `normalize(cross(dFdx(vViewPos), dFdy(vViewPos)))` with an isolated `u_alpha` uniform so transparency sliders never mutate shared material palettes.
  - Enforces a **Timeseries VRAM Budget Trimmer** that disposes inactive-year geometry/material buffers beyond the LRU window, **pauses the WebGL `requestAnimationFrame` loop (`0 FPS`)** in `2D`/`MONITOR` mode, and guards rapid 2D↔3D toggles with monotonic generation tokens (`SwitchRaceGuard`).

```glsl
// Reconstruct flat architectural massing normals without vertex normal buffers
vec3 fdx = dFdx(vViewPosition);
vec3 fdy = dFdy(vViewPosition);
vec3 normal = normalize(cross(fdx, fdy));
float keyLight = max(dot(normal, normalize(vec3(0.45, 0.78, 0.42))), 0.0);
float hemi = 0.55 + 0.45 * normal.y;
vec3 shaded = u_baseColor * (0.42 * hemi + 0.58 * keyLight);
gl_FragColor = vec4(shaded, u_alpha);
```

### 2. Bidirectional 2D ↔ 3D Camera, Zoom & Bearing Sync (`v1.9`)
- **Problem**: Syncing a top-down 2D OpenLayers `View` `(center, resolution, rotation)` with a `-45°` pitched 3D perspective camera causes feedback loops and coordinate drift if camera position is mapped directly instead of ground-target intersection.
- **Solution** (`src/cameraSync.ts`): Computes exact `y = 0` ground-plane ray intersection as the shared pivot, applies spherical offset `(distance = resolutionMpp * fovScale, pitch = 45°, azimuth = -olRotation)`, and suppresses echo updates via source-version tagging (`3/3` unit tests).

### 3. 2-Pass BFS Underground Pipe Rupture & Valve Isolation Simulator (`v2.7`)
- **Problem**: When an underground water, gas, or power main ruptures, operators must immediately identify (1) the **minimum nearest valves/switches to close** to isolate the leak, and (2) **all downstream buildings that lose supply** once those valves are shut.
- **Solution** (`src/utilityValveGraph.ts`, `src/ValveIsolationPanel.tsx`):
  1. **Pass 1 (Isolation Zone BFS)**: Expands from both endpoints of the ruptured pipe segment, halting whenever a `VALVE` node is encountered (recording `valvesToClose` without crossing through).
  2. **Pass 2 (Supply Reachability BFS)**: Traverses from all `SOURCE` nodes (pumping station / regulator / substation) while excluding `brokenPipe` and `valvesToClose`; every unreached `BUILDING` node is classified as impacted (`단수` / `가스차단` / `정전`) with household totals and one-click JSON emergency report export.
- **Also included (`v2.6`)**: **Workspace View Bookmarks** (up to 5 camera/shader/year presets in `localStorage` with monotonic collision-free IDs) + **7-Utility Excavation Clearance Safety Report** (`Water, Sewer, Gas, Power, Telecom, District Heat, Pipeline`) + **Custom GeoJSON/CSV Drag-and-Drop 3D Viewer & PNG Capture**.

### 4. Relative-To-Center (RTC) Float32 Precision (`456.3mm → 0.008mm`)
- Uploading large `EPSG:3857` coordinates (`~14,135,000m`) directly into WebGL `Float32Array` matrices causes `~456.3mm` vertex snapping jitter (`23-bit` mantissa limit). Subtracting a Float64 local origin `(ORIGIN_X, ORIGIN_Y)` on the CPU before GPU upload reduces quantization error below **`0.008mm`**.

---

## ⚡ Quick Start & Automated Verification

```bash
npm install
npm test          # Runs 25/25 Vitest unit suites (CRS, RTC, 2D<->3D sync, VRAM, bookmarks, BFS valves)
npm run build     # TypeScript strict check + Vite production bundle
npm run test:e2e  # Playwright Chromium headless E2E suite
```

## 관련 저장소·도구

> **Ecosystem Navigation**: [🌐 Tool Hub (`duduri97.github.io`)](https://duduri97.github.io/?from=github) · [**🧊 `realtime-3d-twin`**](https://github.com/duduri97/realtime-3d-twin) · [🛡️ `spatial-openapi-sdk`](https://github.com/duduri97/spatial-openapi-sdk) · [⚡ `sql-tuning-lab`](https://github.com/duduri97/sql-tuning-lab) · [🗺️ `spatial-data-qa`](https://github.com/duduri97/spatial-data-qa) · [👤 Profile](https://github.com/duduri97)

## License

[MIT](../LICENSE)

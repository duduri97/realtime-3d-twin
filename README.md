# realtime-3d-twin

[![Deploy to GitHub Pages](https://github.com/duduri97/realtime-3d-twin/actions/workflows/deploy.yml/badge.svg)](https://github.com/duduri97/realtime-3d-twin/actions/workflows/deploy.yml)
![Stack](https://img.shields.io/badge/Three.js%20%2B%20OpenLayers-React%2019%20%C2%B7%20TypeScript-0ea5e9)

> **OpenLayers 2D WMS/MVT 지도 + Three.js `InstancedMesh` 3D 디지털 트윈 통합 지오스페이셜 관제 플랫폼**  
> 별도 서버 설치 없이 브라우저에서 즉시 동작하는 **Standalone 모드**와 4-Repo 백엔드(`spatial-openapi-sdk`, `sql-tuning-lab`, `spatial-data-qa`) 실시간 연동 모드를 동시에 지원합니다.
>
> **English TL;DR**: Browser-native 2D/3D geospatial digital twin (OpenLayers + Three.js `InstancedMesh`, **10,000 nodes in 1 draw call** via Web Worker, bidirectional 2D↔3D camera/heading sync, `EPSG:5186` subsurface cross-section, and interactive Web Crypto `AES-256-GCM` auth inspector). Zero-setup live demo on GitHub Pages.

[![Realtime 3D Digital Twin Interactive Tour](docs/demo-tour.gif)](https://duduri97.github.io/realtime-3d-twin/?from=github#preset=subsurface)

## 만든 배경

- **실무 경험:** 반도체 제조공정 디지털 트윈에서 센서 데이터를 3D 설비 화면에 연결하고, 같은 형상의 설비를 `InstancedMesh`로 묶어 렌더링 부담을 줄였습니다. 3D 산단 플랫폼에서는 지하시설물 지형 단면 기능을 개발했습니다.
- **이 저장소에서 한 것:** 회사 데이터 없이 합성 설비·관로 데이터로 2D 지도(OpenLayers)와 3D 화면(Three.js)을 연동하고, 지하 단면·공간필터·사고 리플레이를 브라우저만으로 재현했습니다.
- **실무와의 연결:** 기준값 초과 알람, 대량 설비 렌더링, 좌표계 변환(EPSG:5186)처럼 실무에서 다룬 부분을 테스트와 E2E로 다시 검증했습니다.

## 🎯 10초 원클릭 라이브 시나리오 (설치 없이 즉시 실행)

| 시나리오 | 핵심 엔지니어링 검증 포인트 | 바로 열기 |
| --- | --- | --- |
| **① 사선 지하단면 (A→B)** | `EPSG:5186` 실거리 투영(`+26.1%` 왜곡 방지) · 6종 매설관로 종단면 SVG & 3D 트렌치 볼륨 | [**▶ 사선 지하단면 열기**](https://duduri97.github.io/realtime-3d-twin/?from=github#preset=subsurface) |
| **② 평행 근접굴착 (`denom == 0`)** | 중심선 교차가 `0`건인 평행 굴착 사각지대를 **트렌치 반폭 버퍼(`±1.1m`)**로 탐지 | [**▶ 평행굴착 위험탐지 열기**](https://duduri97.github.io/realtime-3d-twin/?from=github#preset=parallel) |
| **③ 2D → 3D 공간필터** | OpenLayers 다각형·반경 영역 Ray-Casting → `InstancedMesh` 1-Draw-Call 부분 하이라이트 | [**▶ 2D→3D 공간필터 열기**](https://duduri97.github.io/realtime-3d-twin/?from=github#preset=filter) |
| **④ 75% 로그 프루닝 콘솔** | 24h API 트래픽 · `X-Request-Id` 추적 · 75% 롤업 프루닝 시뮬레이터 · 보안 CSV 내보내기 | [**▶ 로그 관제 콘솔 열기**](https://duduri97.github.io/realtime-3d-twin/?from=github#preset=monitor) |
| **⑤ 60틱 사고 리플레이** | 60틱 열·진동 이상 전파 타임슬라이더 스크러버 · `10,000대` Web Worker 연산 분리 · MVT 벡터 타일 모드 | [**▶ 60틱 사고리플레이 열기**](https://duduri97.github.io/realtime-3d-twin/?from=github#preset=replay) |

![2D/3D 지하 매설관로 단면 및 트렌치 복도 통합 관제 화면](docs/preview-v160-subsurface.png)

## 주요 기능

1. **평행 굴착 트렌치 복도 버퍼 (`trenchHalfWidth`) & URL 퍼머링크 공유**
   - 1차원 선분 교차(`denom == 0`)만으로는 놓치기 쉬운 **평행 매설관로 측방 침범(`CRITICAL_PARALLEL_INTRUSION`)**을 선분-대-선분 최단거리(`segmentToSegmentDistance2D`)와 2D/3D 트렌치 볼륨으로 실시간 시각화합니다.
   - 상단 시나리오 칩 및 **`🔗 현재 뷰 링크 복사` (`#view=...&sec=...&depth=...&trench=...`)**로 현재 분석 상태를 URL 하나로 즉시 재현·공유할 수 있습니다.
2. **2D 절단선(A→B) 드로잉 → 지하 매설관로 2D 종단면도 & 3D 지하 파이프 뷰**
   - 한국 중부원점(`EPSG:5186`, Web Mercator `+26.1%` 길이 왜곡 보정) 기준으로 지하 합성 관로망(상수·154kV 전력구·광통신·열배관)과의 교차 거리(`Chainage m`), 관정/관저 심도(`GL -m`), 굴착 안전이격(`<0.8m`)을 산출합니다.
3. **2D 다각형·반경 드로잉 → 3D 설비 실시간 공간 필터링**
   - `Polygon` / `Circle`(32각 폴리곤) 영역 내부 설비를 Ray-Casting으로 판별하여 `InstancedMesh` 재생성 없이(1 Draw Call 유지) 시안(Cyan) 볼륨 펜스 및 외부 감광(Dimming)을 동기화합니다.
4. **RTC 로컬 원점 (`lx, ly, lz`) vs Direct Float32 정밀도 비교**
   - 대규모 투영좌표(`EPSG:3857` 약 1,413만 m) GPU `Float32` 직접 업로드 시 발생하는 양자화 떨림(`~456.3mm`)과 CPU 64비트 기준점 차감(**RTC 로컬 원점**, 오차 `0.008mm` 이하)을 실시간 비교합니다.
5. **대규모 3D 최적화 (`InstancedMesh`) · 단면 절토 (`ClippingPlane`) · QA 안전구역 연동**
   - 2,500대 가상 설비 60fps 1-Draw-Call 렌더링, `ClippingPlane` 단면 절토 슬라이더, `spatial-data-qa` 발행 안전구역 2D/3D 시각화 및 구역 내 이상 설비 실시간 감지
6. **사용자·API 로그 모니터링 콘솔 (`MONITOR`)**
   - 24시간 호출 추이, `X-Request-Id` 상관관계 및 `401/403/429` 보안차단 조회, 수식 인젝션 방어 CSV 내보내기, 75% 상세 로그 프루닝 시뮬레이터

## 빠른 실행

```bash
npm install
npm test
npm run dev
```

Docker 풀스택 기동 시 루트 `docker-compose.ecosystem.yml`을 통해 `:5173` 컨테이너로 함께 실행됩니다.

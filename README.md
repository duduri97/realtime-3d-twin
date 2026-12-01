# realtime-3d-twin

[![Deploy to GitHub Pages](https://github.com/duduri97/realtime-3d-twin/actions/workflows/deploy.yml/badge.svg)](https://github.com/duduri97/realtime-3d-twin/actions/workflows/deploy.yml)

**라이브 데모**: https://duduri97.github.io/realtime-3d-twin/

**OpenLayers 2D 이미지·벡터 지도(GeoServer WMS) + Three.js `InstancedMesh` 3D 디지털 트윈 통합 관제 뷰어**입니다.  
단독 시뮬레이션(**Standalone**)은 물론, 로컬 백엔드 3종(`spatial-openapi-sdk`, `sql-tuning-lab`, `spatial-data-qa`) 및 GeoServer와 자동으로 연결되는 **Dual-Mode 4-Repo 아키텍처**로 설계되었습니다.

![2D OpenLayers 공간필터 · 3D 디지털 트윈 분할 연동 프리뷰](docs/preview-v140-split.png)

## 주요 기능

1. **2D 절단선(A→B) 드로잉 → 지하 매설관로 2D 종단면도(`section2D`) & 3D 지하 파이프 뷰(`section3D`) (`v1.5.0`)**
   - 2D 지도에서 **절단선(`LineString` A→B)**을 지정하거나 샘플 단면을 열면 한국 중부원점(`EPSG:5186`, Web Mercator `+26.1%` 길이 왜곡 보정) 기준으로 지하 합성 관로망(상수·154kV 전력구·광통신·열배관)과의 선분 교차 거리(`Chainage m`), 관정/관저 심도(`GL -m`), 굴착 안전이격(`<0.8m` 주의 · 직접 간섭 위험)을 산출합니다.
   - 하단 **대화형 SVG 2D 종단면도(`SubsurfaceSectionPanel`)**와 **3D 지하 투시 파이프 메쉬·절단 커튼(`TwinCanvas`)**을 동시 시각화하며, `Standalone`과 `:8080` 단면 API 연동을 모두 지원합니다.
2. **2D 다각형·반경 드로잉 → 3D 설비 실시간 공간 필터링 (`v1.3.0`)**
   - 2D 지도에서 **다각형(`Polygon`)**, **반경 버퍼(`Circle` → 32각 폴리곤)** 또는 **샘플 영역 필터**를 적용하면 Ray-Casting 포함 판정으로 내부 3D 설비만 즉시 추출합니다.
   - `InstancedMesh` 재생성 없이(1 Draw Call 유지) 3D 시안(Cyan) 볼륨 펜스 표시 및 외부 설비 감광(Dimming) 처리를 동기화합니다.
2. **RTC 로컬 원점 (`lx, ly, lz`) vs Direct Float32 정밀도 비교 (`v1.3.0`)**
   - 대규모 투영좌표(`EPSG:3857` 약 1,413만 m)를 GPU `Float32` 버퍼에 직접 업로드할 때 발생하는 양자화 이탈(`~456.3mm`)과 CPU 64비트 기준점 차감(**RTC 로컬 원점**, 오차 `0.008mm` 이하)을 실시간 토글로 비교합니다.
3. **2D WMS 지도 · 3D 트윈 분할 연동 (`SPLIT` / `2D` / `3D` 뷰 전환)**
   - WMS 소스 전환(`Built-in :8080`, `Docker GeoServer :8600`, `Offline 시뮬레이터`), 배경지도 전환, 투명도 조절, 거리 측정(`LineString`), 2D ↔ 3D 클릭 카메라 포커싱 지원
4. **대규모 3D 최적화 (`InstancedMesh`) · 단면 절토 (`ClippingPlane`) · QA 안전구역**
   - 2,500대 가상 설비 1-Draw-Call 렌더링, `ClippingPlane` 단면 절토 슬라이더, `spatial-data-qa` 발행 안전구역 2D/3D 시각화 및 구역 내 이상 설비 실시간 감지
5. **사용자·API 로그 모니터링 콘솔 (`MONITOR`)**
   - 24시간 호출 추이, `X-Request-Id` 상관관계 및 `401/403/429` 보안차단 조회, 수식 인젝션 방어 CSV 내보내기, 75% 상세 로그 프루닝 시뮬레이터 및 PII 마스킹 에러 클러스터링

## 빠른 실행

```bash
npm install
npm run dev
```

## 공간데이터 QA 안전구역 연동

`spatial-data-qa`(`:8082`) 및 `spatial-openapi-sdk`(`:8080`) 실행 시 배포된 활성 안전구역 버전을 자동으로 수신하며, 미기동 환경(GitHub Pages 포함)에서는 클린룸 **샘플 v1** 안전구역으로 무중단 동작합니다.

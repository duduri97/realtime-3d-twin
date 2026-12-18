# 🏙️ 3D 디지털 트윈

[![Deploy](https://github.com/duduri97/realtime-3d-twin/actions/workflows/deploy.yml/badge.svg)](https://github.com/duduri97/realtime-3d-twin/actions/workflows/deploy.yml)

2D 지도(OpenLayers)와 3D 장면(Three.js)을 한 화면에서 함께 움직이는 디지털 트윈입니다.
설비 1만 대를 한 번에 그리고, 땅속 관로를 잘라 단면으로 봅니다. 브라우저만으로 돌아가요.

**[▶ 데모 열기](https://duduri97.github.io/realtime-3d-twin/?from=github#preset=subsurface)** · [사고 리플레이](https://duduri97.github.io/realtime-3d-twin/?from=github#preset=replay) · [근접 굴착 찾기](https://duduri97.github.io/realtime-3d-twin/?from=github#preset=parallel)

[![3D 디지털 트윈 둘러보기](docs/demo-tour.gif)](https://duduri97.github.io/realtime-3d-twin/?from=github#preset=subsurface)

## 할 수 있는 것

- 🕳️ 두 점을 찍어 땅속 관로 6종의 단면 보기
- 🔥 60단계 사고 전파를 타임라인으로 다시 보기
- 🚧 굴착 구간이 관로와 너무 가까운지 찾기
- 🧭 2D 지도와 3D 화면이 같은 위치·방향으로 따라 움직이기

## 숫자로 보면

| 항목 | 결과 |
| --- | --- |
| 설비 1만 대 그리기 | Draw Call **1회** |
| 좌표 떨림(Float32) | **456.3mm → 0.008mm** |
| 테스트 | Vitest 25개 + Playwright E2E |

## 실행

```bash
npm install
npm run dev
npm test
```

설계와 검증 상세는 [docs/DETAILS.md](docs/DETAILS.md)에 있습니다.

`Three.js` · `OpenLayers` · `React` · `TypeScript` · MIT License

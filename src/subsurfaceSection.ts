import { fetchWithTimeout } from './ecosystemClient';

export interface SubsurfaceWaypoint {
  lon: number;
  lat: number;
  depthMeters: number;
}

export interface SubsurfaceCorridor {
  id: string;
  utilityType: 'WATER' | 'POWER' | 'TELECOM' | 'HEAT';
  label: string;
  diameterMm: number;
  material: string;
  colorHex: string;
  waypoints: SubsurfaceWaypoint[];
}

export interface SectionLine {
  label: string;
  startLonLat: [number, number];
  endLonLat: [number, number];
}

export type ClearanceRiskLevel = 'CRITICAL_STRIKE' | 'WARNING_CLEARANCE' | 'SAFE';
export type ParallelHazardRiskLevel =
  | 'CRITICAL_PARALLEL_INTRUSION'
  | 'WARNING_PARALLEL_PROXIMITY'
  | 'SAFE';

export interface IntersectedPipeHit {
  corridorId: string;
  utilityType: string;
  label: string;
  diameterMm: number;
  colorHex: string;
  lon: number;
  lat: number;
  chainageMeters: number;
  centerDepthMeters: number;
  crownDepthMeters: number;
  invertDepthMeters: number;
  clearanceFromExcavationMeters: number;
  riskLevel: ClearanceRiskLevel;
}

export interface CorridorProximityHazard {
  corridorId: string;
  utilityType: string;
  label: string;
  diameterMm: number;
  colorHex: string;
  minLateralWallClearanceMeters: number;
  overlapStartChainageMeters: number;
  overlapEndChainageMeters: number;
  representativeCrownDepthMeters: number;
  riskLevel: ParallelHazardRiskLevel;
}

export interface CrossSectionReport {
  calculationCrs: string;
  sourceLabel: string;
  sectionLengthMeters: number;
  naiveWebMercatorLengthMeters: number;
  lengthDistortionPercentPrevented: number;
  excavationDepthMeters: number;
  trenchHalfWidthMeters: number;
  safetyClearanceThresholdMeters: number;
  totalIntersections: number;
  warningOrCriticalCount: number;
  minClearanceFromExcavationMeters: number | null;
  minPipeToPipeClearanceMeters: number | null;
  hits: IntersectedPipeHit[];
  parallelCorridorHazards: CorridorProximityHazard[];
}

export const SAFETY_CLEARANCE_THRESHOLD_M = 0.8;
export const DEFAULT_TRENCH_HALF_WIDTH_M = 1.2;

export const PRESET_EXCAVATION_LINE: SectionLine = {
  label: '북서→남동 간선 굴착 단면 (A→B)',
  startLonLat: [126.9735, 37.5695],
  endLonLat: [126.9825, 37.5635],
};

export const PRESET_PARALLEL_TRENCH_LINE: SectionLine = {
  label: '동서 광통신관 평행 근접 굴착 (0.55m · denom=0)',
  startLonLat: [126.972, 37.566905],
  endLonLat: [126.983, 37.566905],
};

export const SYNTHETIC_SUBSURFACE_CORRIDORS: SubsurfaceCorridor[] = [
  {
    id: 'WATER-MAIN-800',
    utilityType: 'WATER',
    label: '광역 상수송수관 (D800)',
    diameterMm: 800,
    material: 'DUCTILE_IRON',
    colorHex: '#38bdf8',
    waypoints: [
      { lon: 126.9718, lat: 37.5698, depthMeters: 1.65 },
      { lon: 126.978, lat: 37.5668, depthMeters: 1.8 },
      { lon: 126.9842, lat: 37.5634, depthMeters: 1.95 },
    ],
  },
  {
    id: 'POWER-HV-154',
    utilityType: 'POWER',
    label: '154kV 지중전력구 (D1100)',
    diameterMm: 1100,
    material: 'REINFORCED_CONCRETE',
    colorHex: '#f59e0b',
    waypoints: [
      { lon: 126.9722, lat: 37.5628, depthMeters: 3.1 },
      { lon: 126.9778, lat: 37.5664, depthMeters: 2.95 },
      { lon: 126.9838, lat: 37.5702, depthMeters: 2.8 },
    ],
  },
  {
    id: 'TELECOM-OPT-300',
    utilityType: 'TELECOM',
    label: '기간망 광통신관로 (D300)',
    diameterMm: 300,
    material: 'HDPE',
    colorHex: '#a855f7',
    waypoints: [
      { lon: 126.9715, lat: 37.5669, depthMeters: 1.1 },
      { lon: 126.9782, lat: 37.5669, depthMeters: 1.18 },
      { lon: 126.9845, lat: 37.5669, depthMeters: 1.22 },
    ],
  },
  {
    id: 'HEAT-DIST-600',
    utilityType: 'HEAT',
    label: '지역난방 열수송관 (D600)',
    diameterMm: 600,
    material: 'PRE_INSULATED_STEEL',
    colorHex: '#ef4444',
    waypoints: [
      { lon: 126.9756, lat: 37.5712, depthMeters: 2.25 },
      { lon: 126.9776, lat: 37.5665, depthMeters: 2.35 },
      { lon: 126.9798, lat: 37.5618, depthMeters: 2.2 },
    ],
  },
  {
    id: 'WATER-BRANCH-400',
    utilityType: 'WATER',
    label: '구역 배수지관 (D400)',
    diameterMm: 400,
    material: 'PE100',
    colorHex: '#22d3ee',
    waypoints: [
      { lon: 126.9742, lat: 37.5708, depthMeters: 1.45 },
      { lon: 126.9792, lat: 37.5658, depthMeters: 1.55 },
      { lon: 126.9832, lat: 37.5624, depthMeters: 1.6 },
    ],
  },
  {
    id: 'POWER-DIST-450',
    utilityType: 'POWER',
    label: '22.9kV 배전관로 (D450)',
    diameterMm: 450,
    material: 'PVC_CONDUIT',
    colorHex: '#fbbf24',
    waypoints: [
      { lon: 126.9726, lat: 37.5652, depthMeters: 1.9 },
      { lon: 126.9785, lat: 37.5678, depthMeters: 2.02 },
      { lon: 126.984, lat: 37.5692, depthMeters: 1.95 },
    ],
  },
];

const GRS80_A = 6378137.0;
const GRS80_F = 1.0 / 298.257222101;
const GRS80_E2 = 2 * GRS80_F - GRS80_F * GRS80_F;
const GRS80_EP2 = GRS80_E2 / (1.0 - GRS80_E2);
const LON0_5186 = (127.0 * Math.PI) / 180.0;
const LAT0_5186 = (38.0 * Math.PI) / 180.0;
const FALSE_E_5186 = 200_000.0;
const FALSE_N_5186 = 600_000.0;

function meridionalArc(phi: number): number {
  return (
    GRS80_A *
    ((1.0 - GRS80_E2 / 4.0 - (3.0 * GRS80_E2 * GRS80_E2) / 64.0 - (5.0 * Math.pow(GRS80_E2, 3)) / 256.0) * phi -
      ((3.0 * GRS80_E2) / 8.0 + (3.0 * GRS80_E2 * GRS80_E2) / 32.0 + (45.0 * Math.pow(GRS80_E2, 3)) / 1024.0) *
        Math.sin(2.0 * phi) +
      ((15.0 * GRS80_E2 * GRS80_E2) / 256.0 + (45.0 * Math.pow(GRS80_E2, 3)) / 1024.0) * Math.sin(4.0 * phi) -
      ((35.0 * Math.pow(GRS80_E2, 3)) / 3072.0) * Math.sin(6.0 * phi))
  );
}

export function wgs84ToEpsg5186(lonDeg: number, latDeg: number): [number, number] {
  const phi = (latDeg * Math.PI) / 180.0;
  const lam = (lonDeg * Math.PI) / 180.0;
  const sinPhi = Math.sin(phi);
  const cosPhi = Math.cos(phi);
  const tanPhi = Math.tan(phi);

  const n = GRS80_A / Math.sqrt(1.0 - GRS80_E2 * sinPhi * sinPhi);
  const t = tanPhi * tanPhi;
  const c = GRS80_EP2 * cosPhi * cosPhi;
  const a = cosPhi * (lam - LON0_5186);

  const m = meridionalArc(phi);
  const m0 = meridionalArc(LAT0_5186);

  const x =
    FALSE_E_5186 +
    n *
      (a +
        ((1.0 - t + c) * Math.pow(a, 3)) / 6.0 +
        ((5.0 - 18.0 * t + t * t + 72.0 * c - 58.0 * GRS80_EP2) * Math.pow(a, 5)) / 120.0);
  const y =
    FALSE_N_5186 +
    (m -
      m0 +
      n *
        tanPhi *
        ((a * a) / 2.0 +
          ((5.0 - t + 9.0 * c + 4.0 * c * c) * Math.pow(a, 4)) / 24.0 +
          ((61.0 - 58.0 * t + t * t + 600.0 * c - 330.0 * GRS80_EP2) * Math.pow(a, 6)) / 720.0));
  return [x, y];
}

function wgs84ToWebMercator(lonDeg: number, latDeg: number): [number, number] {
  const x = (6378137.0 * lonDeg * Math.PI) / 180.0;
  const y = 6378137.0 * Math.log(Math.tan(Math.PI / 4.0 + (latDeg * Math.PI) / 360.0));
  return [x, y];
}

export function intersectSegments2D(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  cx: number,
  cy: number,
  dx: number,
  dy: number
): [number, number] | null {
  const rX = bx - ax;
  const rY = by - ay;
  const sX = dx - cx;
  const sY = dy - cy;
  const denom = rX * sY - rY * sX;
  if (Math.abs(denom) < 1e-9) return null;
  const qpX = cx - ax;
  const qpY = cy - ay;
  const t = (qpX * sY - qpY * sX) / denom;
  const u = (qpX * rY - qpY * rX) / denom;
  const eps = 1e-7;
  if (t >= -eps && t <= 1.0 + eps && u >= -eps && u <= 1.0 + eps) {
    return [Math.max(0, Math.min(1, t)), Math.max(0, Math.min(1, u))];
  }
  return null;
}

function projectFractionOnSegment(
  sx: number,
  sy: number,
  ex: number,
  ey: number,
  px: number,
  py: number
): number {
  const vx = ex - sx;
  const vy = ey - sy;
  const lenSq = vx * vx + vy * vy;
  if (lenSq < 1e-9) return 0;
  return Math.max(0, Math.min(1, ((px - sx) * vx + (py - sy) * vy) / lenSq));
}

function pointToSegmentDistance(
  px: number,
  py: number,
  sx: number,
  sy: number,
  ex: number,
  ey: number
): number {
  const t = projectFractionOnSegment(sx, sy, ex, ey, px, py);
  return Math.hypot(px - (sx + t * (ex - sx)), py - (sy + t * (ey - sy)));
}

export function segmentToSegmentDistance2D(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  cx: number,
  cy: number,
  dx: number,
  dy: number
): number {
  if (intersectSegments2D(ax, ay, bx, by, cx, cy, dx, dy) !== null) return 0;
  return Math.min(
    pointToSegmentDistance(ax, ay, cx, cy, dx, dy),
    pointToSegmentDistance(bx, by, cx, cy, dx, dy),
    pointToSegmentDistance(cx, cy, ax, ay, bx, by),
    pointToSegmentDistance(dx, dy, ax, ay, bx, by)
  );
}

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

export function computeLocalCrossSection(
  line: SectionLine,
  excavationDepthMeters: number,
  trenchHalfWidthMeters: number = DEFAULT_TRENCH_HALF_WIDTH_M,
  corridors: SubsurfaceCorridor[] = SYNTHETIC_SUBSURFACE_CORRIDORS,
  sourceLabel = 'STANDALONE EPSG:5186'
): CrossSectionReport {
  const finiteDepth = Number.isFinite(excavationDepthMeters) ? excavationDepthMeters : 1.85;
  const safeExcavation = Math.max(0.3, Math.min(12.0, finiteDepth));
  const finiteTrench = Number.isFinite(trenchHalfWidthMeters) ? trenchHalfWidthMeters : DEFAULT_TRENCH_HALF_WIDTH_M;
  const safeTrench = Math.max(0.2, Math.min(10.0, finiteTrench));

  const [sx, sy] = wgs84ToEpsg5186(line.startLonLat[0], line.startLonLat[1]);
  const [ex, ey] = wgs84ToEpsg5186(line.endLonLat[0], line.endLonLat[1]);
  const rawLength = Math.hypot(ex - sx, ey - sy);
  const sectionLength = Math.max(0.5, rawLength);

  const [mSx, mSy] = wgs84ToWebMercator(line.startLonLat[0], line.startLonLat[1]);
  const [mEx, mEy] = wgs84ToWebMercator(line.endLonLat[0], line.endLonLat[1]);
  const mercatorLen = Math.hypot(mEx - mSx, mEy - mSy);
  const distortionPct = rawLength < 0.5 ? 0 : ((mercatorLen - rawLength) / rawLength) * 100.0;

  const hits: IntersectedPipeHit[] = [];
  const crossedIds = new Set<string>();

  for (const corridor of corridors) {
    for (let i = 0; i < corridor.waypoints.length - 1; i++) {
      const p1 = corridor.waypoints[i];
      const p2 = corridor.waypoints[i + 1];
      const [c1x, c1y] = wgs84ToEpsg5186(p1.lon, p1.lat);
      const [c2x, c2y] = wgs84ToEpsg5186(p2.lon, p2.lat);
      const tu = intersectSegments2D(sx, sy, ex, ey, c1x, c1y, c2x, c2y);
      if (!tu) continue;

      const [t, u] = tu;
      const chainage = round2(t * sectionLength);
      if (hits.some((h) => h.corridorId === corridor.id && Math.abs(h.chainageMeters - chainage) < 0.05)) {
        continue;
      }

      crossedIds.add(corridor.id);
      const hitLon = Number((line.startLonLat[0] + t * (line.endLonLat[0] - line.startLonLat[0])).toFixed(6));
      const hitLat = Number((line.startLonLat[1] + t * (line.endLonLat[1] - line.startLonLat[1])).toFixed(6));
      const centerDepth = p1.depthMeters + u * (p2.depthMeters - p1.depthMeters);
      const radiusM = corridor.diameterMm / 2000.0;
      const crownDepth = centerDepth - radiusM;
      const invertDepth = centerDepth + radiusM;
      const clearance = round2(crownDepth - safeExcavation);

      let riskLevel: ClearanceRiskLevel = 'SAFE';
      if (clearance <= 0) riskLevel = 'CRITICAL_STRIKE';
      else if (clearance < SAFETY_CLEARANCE_THRESHOLD_M) riskLevel = 'WARNING_CLEARANCE';

      hits.push({
        corridorId: corridor.id,
        utilityType: corridor.utilityType,
        label: corridor.label,
        diameterMm: corridor.diameterMm,
        colorHex: corridor.colorHex,
        lon: hitLon,
        lat: hitLat,
        chainageMeters: chainage,
        centerDepthMeters: round2(centerDepth),
        crownDepthMeters: round2(crownDepth),
        invertDepthMeters: round2(invertDepth),
        clearanceFromExcavationMeters: clearance,
        riskLevel,
      });
    }
  }

  const parallelCorridorHazards: CorridorProximityHazard[] = [];
  for (const corridor of corridors) {
    if (crossedIds.has(corridor.id)) continue;
    const pipeRadiusM = corridor.diameterMm / 2000.0;
    const envelopeRadius = safeTrench + pipeRadiusM + SAFETY_CLEARANCE_THRESHOLD_M;
    let bestCenterDist = Number.MAX_VALUE;
    let spanStartT = 1.0;
    let spanEndT = 0.0;
    let repDepth = corridor.waypoints[0].depthMeters;

    for (let i = 0; i < corridor.waypoints.length - 1; i++) {
      const p1 = corridor.waypoints[i];
      const p2 = corridor.waypoints[i + 1];
      const [c1x, c1y] = wgs84ToEpsg5186(p1.lon, p1.lat);
      const [c2x, c2y] = wgs84ToEpsg5186(p2.lon, p2.lat);
      const minSegDist = segmentToSegmentDistance2D(sx, sy, ex, ey, c1x, c1y, c2x, c2y);
      if (minSegDist <= envelopeRadius) {
        if (minSegDist < bestCenterDist) {
          bestCenterDist = minSegDist;
          repDepth = (p1.depthMeters + p2.depthMeters) / 2.0;
        }
        const t1 = projectFractionOnSegment(sx, sy, ex, ey, c1x, c1y);
        const t2 = projectFractionOnSegment(sx, sy, ex, ey, c2x, c2y);
        spanStartT = Math.min(spanStartT, Math.min(t1, t2));
        spanEndT = Math.max(spanEndT, Math.max(t1, t2));
      }
    }

    if (bestCenterDist <= envelopeRadius) {
      const lateralWallClearance = round2(bestCenterDist - safeTrench - pipeRadiusM);
      const crownDepth = round2(repDepth - pipeRadiusM);
      const verticallyExposed = crownDepth - safeExcavation < SAFETY_CLEARANCE_THRESHOLD_M;
      let riskLevel: ParallelHazardRiskLevel = 'SAFE';
      if (lateralWallClearance <= 0 && verticallyExposed) {
        riskLevel = 'CRITICAL_PARALLEL_INTRUSION';
      } else if (lateralWallClearance < SAFETY_CLEARANCE_THRESHOLD_M) {
        riskLevel = 'WARNING_PARALLEL_PROXIMITY';
      }
      parallelCorridorHazards.push({
        corridorId: corridor.id,
        utilityType: corridor.utilityType,
        label: corridor.label,
        diameterMm: corridor.diameterMm,
        colorHex: corridor.colorHex,
        minLateralWallClearanceMeters: lateralWallClearance,
        overlapStartChainageMeters: round2(Math.min(spanStartT, spanEndT) * sectionLength),
        overlapEndChainageMeters: round2(Math.max(spanStartT, spanEndT) * sectionLength),
        representativeCrownDepthMeters: crownDepth,
        riskLevel,
      });
    }
  }

  hits.sort((a, b) => a.chainageMeters - b.chainageMeters);
  parallelCorridorHazards.sort((a, b) => a.minLateralWallClearanceMeters - b.minLateralWallClearanceMeters);

  const hitRisks = hits.filter((h) => h.riskLevel !== 'SAFE').length;
  const parallelRisks = parallelCorridorHazards.filter((h) => h.riskLevel !== 'SAFE').length;
  const minClearanceFromExcavationMeters =
    hits.length > 0 ? Math.min(...hits.map((h) => h.clearanceFromExcavationMeters)) : null;

  let minPipeSep: number | null = null;
  if (hits.length >= 2) {
    let best = Number.MAX_VALUE;
    for (let i = 0; i < hits.length; i++) {
      for (let j = i + 1; j < hits.length; j++) {
        const dx = hits[i].chainageMeters - hits[j].chainageMeters;
        const dy = hits[i].centerDepthMeters - hits[j].centerDepthMeters;
        const wallDist = Math.max(0, Math.hypot(dx, dy) - (hits[i].diameterMm + hits[j].diameterMm) / 2000.0);
        if (wallDist < best) best = wallDist;
      }
    }
    minPipeSep = round2(best);
  }

  return {
    calculationCrs: 'EPSG:5186',
    sourceLabel,
    sectionLengthMeters: round2(sectionLength),
    naiveWebMercatorLengthMeters: round2(mercatorLen),
    lengthDistortionPercentPrevented: round2(distortionPct),
    excavationDepthMeters: round2(safeExcavation),
    trenchHalfWidthMeters: round2(safeTrench),
    safetyClearanceThresholdMeters: SAFETY_CLEARANCE_THRESHOLD_M,
    totalIntersections: hits.length,
    warningOrCriticalCount: hitRisks + parallelRisks,
    minClearanceFromExcavationMeters,
    minPipeToPipeClearanceMeters: minPipeSep,
    hits,
    parallelCorridorHazards,
  };
}

export async function resolveCrossSection(
  line: SectionLine,
  excavationDepthMeters: number,
  trenchHalfWidthMeters: number,
  spatialOnline: boolean,
  signal?: AbortSignal,
  spatialUrl = 'http://localhost:8080',
  apiKey = 'demo-spatial-key-2026'
): Promise<CrossSectionReport> {
  if (spatialOnline) {
    try {
      const res = await fetchWithTimeout(
        `${spatialUrl}/openapi/v1/subsurface/cross-section`,
        {
          method: 'POST',
          signal,
          headers: {
            'Content-Type': 'application/json',
            'X-API-Key': apiKey,
          },
          body: JSON.stringify({
            startLon: line.startLonLat[0],
            startLat: line.startLonLat[1],
            endLon: line.endLonLat[0],
            endLat: line.endLonLat[1],
            excavationDepthMeters,
            trenchHalfWidthMeters,
          }),
        },
        2500
      );
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data?.hits) && Number.isFinite(data?.sectionLengthMeters)) {
          return {
            ...data,
            parallelCorridorHazards: Array.isArray(data?.parallelCorridorHazards)
              ? data.parallelCorridorHazards
              : [],
            sourceLabel: 'OPENAPI :8080 (EPSG:5186)',
          };
        }
      }
    } catch {
      // Fallback cleanly to deterministic standalone geometry engine
    }
  }
  return computeLocalCrossSection(line, excavationDepthMeters, trenchHalfWidthMeters);
}

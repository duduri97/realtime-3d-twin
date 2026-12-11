import type { EquipmentNode } from './sensorStream';
import { wgs84ToGrid } from './publishedLayer';

export type TimeseriesYear = 2022 | 2024 | 2026;

export interface VramSnapshot {
  activeYear: TimeseriesYear;
  activeTilesetMb: number;
  inactiveCachedMb: number;
  budgetMb: number;
  trimmedTilesCount: number;
  heightMultiplier: number;
  visibleRatio: number;
}

const YEAR_PROFILE: Record<TimeseriesYear, { tilesMb: number; heightMultiplier: number; visibleRatio: number }> = {
  2022: { tilesMb: 112, heightMultiplier: 0.72, visibleRatio: 0.68 },
  2024: { tilesMb: 148, heightMultiplier: 0.88, visibleRatio: 0.85 },
  2026: { tilesMb: 184, heightMultiplier: 1.0, visibleRatio: 1.0 },
};

/**
 * Models multi-year 3D tileset VRAM budgeting & inactive year cache trimming (trimLoadedTiles).
 */
export class TimeseriesVramManager {
  private readonly budgetMb: number;
  private cachedByYear: Record<TimeseriesYear, number> = { 2022: 0, 2024: 0, 2026: 184 };
  private totalTrimmedTiles = 0;

  constructor(budgetMb = 256) {
    this.budgetMb = budgetMb;
  }

  switchYear(targetYear: TimeseriesYear): VramSnapshot {
    const profile = YEAR_PROFILE[targetYear];
    this.cachedByYear[targetYear] = profile.tilesMb;

    // Trim inactive years down to minimal metadata footprint (12 MB cap) when total exceeds budget
    let inactiveSum = 0;
    for (const yr of [2022, 2024, 2026] as TimeseriesYear[]) {
      if (yr !== targetYear) inactiveSum += this.cachedByYear[yr];
    }

    if (profile.tilesMb + inactiveSum > this.budgetMb) {
      for (const yr of [2022, 2024, 2026] as TimeseriesYear[]) {
        if (yr !== targetYear && this.cachedByYear[yr] > 12) {
          const freedMb = this.cachedByYear[yr] - 12;
          this.totalTrimmedTiles += Math.ceil(freedMb / 4);
          this.cachedByYear[yr] = 12;
        }
      }
    }

    let remainingInactive = 0;
    for (const yr of [2022, 2024, 2026] as TimeseriesYear[]) {
      if (yr !== targetYear) remainingInactive += this.cachedByYear[yr];
    }

    return {
      activeYear: targetYear,
      activeTilesetMb: this.cachedByYear[targetYear],
      inactiveCachedMb: remainingInactive,
      budgetMb: this.budgetMb,
      trimmedTilesCount: this.totalTrimmedTiles,
      heightMultiplier: profile.heightMultiplier,
      visibleRatio: profile.visibleRatio,
    };
  }
}

/**
 * Monotonic generation token preventing stale async 2D<->3D callbacks from overwriting
 * newer view states during rapid mode toggles.
 */
export class SwitchRaceGuard {
  private seq = 0;

  nextToken(): number {
    this.seq += 1;
    return this.seq;
  }

  isCurrent(token: number): boolean {
    return token === this.seq;
  }

  currentSequence(): number {
    return this.seq;
  }
}

export interface TerrainPreflightResult {
  mode: 'QUANTIZED_MESH_TERRAIN' | 'FLAT_ELLIPSOID_FALLBACK';
  statusCode: number;
  reason: string;
}

/**
 * Pre-flight terrain metadata (layer.json) validator preventing 404 black-globe crashes.
 */
export function evaluateTerrainPreflight(statusCode: number, bodyText: string): TerrainPreflightResult {
  if (statusCode === 200 && bodyText.includes('"tiles"')) {
    return {
      mode: 'QUANTIZED_MESH_TERRAIN',
      statusCode,
      reason: 'layer.json validated cleanly',
    };
  }
  return {
    mode: 'FLAT_ELLIPSOID_FALLBACK',
    statusCode,
    reason: `Terrain metadata HTTP ${statusCode} -> switched safely to flat ellipsoid`,
  };
}

/**
 * Ray-based 3D Dolly zoom along the exact camera->target sightline vector,
 * preserving Heading and Pitch 100% without snapping camera overhead.
 */
export function computeRayDollyPose(
  cameraPos: [number, number, number],
  targetPos: [number, number, number],
  scaleFactor: number,
  minDist = 12,
  maxDist = 260
): [number, number, number] {
  const dx = cameraPos[0] - targetPos[0];
  const dy = cameraPos[1] - targetPos[1];
  const dz = cameraPos[2] - targetPos[2];
  const currentDist = Math.hypot(dx, dy, dz);
  if (currentDist < 1e-6) return cameraPos;

  const nextDist = Math.max(minDist, Math.min(maxDist, currentDist * scaleFactor));
  const ratio = nextDist / currentDist;
  return [
    targetPos[0] + dx * ratio,
    targetPos[1] + dy * ratio,
    targetPos[2] + dz * ratio,
  ];
}

/**
 * Parses user-dropped GeoJSON or CSV (label,lon,lat[,height]) into 3D EquipmentNodes
 * rendered immediately in the browser without uploading data to any server.
 */
export function parseCustomSpatialUpload(fileName: string, rawText: string): EquipmentNode[] {
  const trimmed = rawText.trim();
  const out: EquipmentNode[] = [];
  const lower = fileName.toLowerCase();

  if (lower.endsWith('.geojson') || lower.endsWith('.json') || trimmed.startsWith('{')) {
    const parsed = JSON.parse(trimmed) as {
      type?: string;
      features?: Array<{
        properties?: Record<string, unknown>;
        geometry?: { type?: string; coordinates?: unknown };
      }>;
    };
    const features = parsed.features ?? [];
    for (let i = 0; i < Math.min(features.length, 2500); i++) {
      const f = features[i];
      const geom = f.geometry;
      if (!geom) continue;
      let lon: number | null = null;
      let lat: number | null = null;
      if (geom.type === 'Point' && Array.isArray(geom.coordinates)) {
        lon = Number(geom.coordinates[0]);
        lat = Number(geom.coordinates[1]);
      } else if (geom.type === 'Polygon' && Array.isArray(geom.coordinates)) {
        const ring = geom.coordinates[0] as number[][];
        if (Array.isArray(ring) && ring.length > 0) {
          lon = ring.reduce((s, p) => s + Number(p[0]), 0) / ring.length;
          lat = ring.reduce((s, p) => s + Number(p[1]), 0) / ring.length;
        }
      }
      if (lon === null || lat === null || !Number.isFinite(lon) || !Number.isFinite(lat)) continue;
      const [gx, gz] = wgs84ToGrid(lon, lat);
      const props = f.properties ?? {};
      const height = Math.max(2, Math.min(30, Number(props.height ?? props.floors ?? 6)));
      const name = String(props.name ?? props.id ?? `GEO-${i + 1}`);
      out.push({
        index: out.length,
        id: name,
        bay: 'USER-GEOJSON',
        x: gx,
        z: gz,
        height,
        temperature: 42 + (i % 15),
        vibration: 1.2,
        status: i % 9 === 0 ? 'WARN' : 'NORMAL',
      });
    }
    return out;
  }

  // CSV fallback: label,lon,lat[,height] or lon,lat[,height]
  const lines = trimmed.split(/\r?\n/).filter(Boolean);
  for (let i = 0; i < Math.min(lines.length, 2500); i++) {
    const cols = lines[i].split(/[,\t]+/).map((s) => s.trim());
    if (cols.length < 2) continue;
    let label = `CSV-${i + 1}`;
    let lon: number;
    let lat: number;
    let height = 7;
    if (cols.length >= 3 && Number.isNaN(Number(cols[0]))) {
      label = cols[0];
      lon = Number(cols[1]);
      lat = Number(cols[2]);
      if (cols[3] && Number.isFinite(Number(cols[3]))) height = Number(cols[3]);
    } else {
      lon = Number(cols[0]);
      lat = Number(cols[1]);
      if (cols[2] && Number.isFinite(Number(cols[2]))) height = Number(cols[2]);
    }
    if (!Number.isFinite(lon) || !Number.isFinite(lat)) continue;
    const [gx, gz] = wgs84ToGrid(lon, lat);
    out.push({
      index: out.length,
      id: label,
      bay: 'USER-CSV',
      x: gx,
      z: gz,
      height: Math.max(2, Math.min(30, height)),
      temperature: 40 + (i % 12),
      vibration: 1.0,
      status: 'NORMAL',
    });
  }
  return out;
}

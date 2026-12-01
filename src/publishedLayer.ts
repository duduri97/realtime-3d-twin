/// <reference types="vite/client" />

import GeoJSON, { type GeoJSONFeatureCollection } from 'ol/format/GeoJSON';
import { fetchWithTimeout } from './ecosystemClient';

export const qaIntegrationEnabled = import.meta.env.DEV && import.meta.env.MODE === 'qa';

export interface SafetyZoneSnapshot {
  versionId: string;
  revision: number;
  sourceLabel: string;
  geojson: GeoJSONFeatureCollection;
}

export interface SpatialFilterPolygon {
  label: string;
  ringLonLat: [number, number][];
  areaSqMeters?: number;
}

export const PRESET_CORE_FILTER: SpatialFilterPolygon = {
  label: '중앙 공정 구역 샘플 필터',
  areaSqMeters: 91_800,
  ringLonLat: [
    [126.9761, 37.5651],
    [126.9799, 37.5651],
    [126.9799, 37.5679],
    [126.9761, 37.5679],
    [126.9761, 37.5651],
  ],
};

export const sampleSnapshot: SafetyZoneSnapshot = {
  versionId: '00000000-0000-4000-8000-000000000001',
  revision: 1,
  sourceLabel: 'STANDALONE 샘플 v1',
  geojson: {
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        id: 'zone-01',
        properties: { name: 'North Cleanroom Safety Zone' },
        geometry: {
          type: 'Polygon',
          coordinates: [[
            [126.9745, 37.5665],
            [126.9785, 37.5665],
            [126.9785, 37.5692],
            [126.9745, 37.5692],
            [126.9745, 37.5665],
          ]],
        },
      },
      {
        type: 'Feature',
        id: 'zone-02',
        properties: { name: 'South Core Safety Zone' },
        geometry: {
          type: 'Polygon',
          coordinates: [[
            [126.9775, 37.5638],
            [126.9815, 37.5638],
            [126.9815, 37.5662],
            [126.9775, 37.5662],
            [126.9775, 37.5638],
          ]],
        },
      },
    ],
  },
};

const format = new GeoJSON({ dataProjection: 'EPSG:4326', featureProjection: 'EPSG:3857' });

export function zoneFeatures(snapshot: SafetyZoneSnapshot) {
  return format.readFeatures(snapshot.geojson);
}

// Inverse of gridToWgs84: maps WGS84 (lon, lat) onto the local-origin 3D scene (x, z)
export function wgs84ToGrid(lon: number, lat: number): [number, number] {
  const x = (lon - 126.978) / 0.00012;
  const z = (37.5665 - lat) / 0.0001;
  return [x, z];
}

export function extractPolygonRingsLonLat(snapshot: SafetyZoneSnapshot): Array<{ id: string; name: string; ring: [number, number][] }> {
  const out: Array<{ id: string; name: string; ring: [number, number][] }> = [];
  const feats = snapshot.geojson?.features || [];
  for (const f of feats) {
    if (f.geometry?.type === 'Polygon' && Array.isArray(f.geometry.coordinates?.[0])) {
      const ring = (f.geometry.coordinates[0] as number[][]).map((pt) => [Number(pt[0]), Number(pt[1])] as [number, number]);
      if (ring.length >= 4) {
        out.push({
          id: String(f.id ?? 'zone'),
          name: String((f.properties as Record<string, unknown> | undefined)?.name ?? 'Safety Zone'),
          ring,
        });
      }
    }
  }
  return out;
}

export function isPointInSafetyZones(lon: number, lat: number, snapshot: SafetyZoneSnapshot): boolean {
  const zones = extractPolygonRingsLonLat(snapshot);
  for (const z of zones) {
    if (isPointInPolygonRing(lon, lat, z.ring)) return true;
  }
  return false;
}

export function isPointInPolygonRing(x: number, y: number, ring: [number, number][]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    const intersect = yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

/**
 * Resolves the active published safety-zone layer across the 4-repo pipeline:
 * 1) spatial-openapi-sdk (:8080/openapi/v1/published-layers/equipment-safety-zones/geojson)
 * 2) dev QA proxy (/__qa/active -> spatial-data-qa :8082)
 * 3) Standalone cleanroom sample fallback
 */
export async function loadActiveSafetyZones(
  spatialOnline: boolean,
  spatialUrl = 'http://localhost:8080',
  apiKey = 'demo-spatial-key-2026'
): Promise<SafetyZoneSnapshot> {
  if (spatialOnline) {
    try {
      const res = await fetchWithTimeout(
        `${spatialUrl}/openapi/v1/published-layers/equipment-safety-zones/geojson`,
        { headers: { 'X-API-Key': apiKey }, cache: 'no-store' },
        3000
      );
      if (res.ok) {
        const body = await res.json();
        if (
          typeof body?.versionId === 'string' &&
          typeof body?.revision === 'number' &&
          body?.type === 'FeatureCollection' &&
          Array.isArray(body?.features)
        ) {
          return {
            versionId: body.versionId,
            revision: body.revision,
            sourceLabel: `OPENAPI :8080 (rev ${body.revision})`,
            geojson: { type: 'FeatureCollection', features: body.features },
          };
        }
      }
    } catch {
      // fall through
    }
  }

  if (qaIntegrationEnabled) {
    try {
      const response = await fetchWithTimeout('/__qa/active', { cache: 'no-store', credentials: 'omit' }, 3000);
      if (response.ok) {
        const snap = await response.json();
        if (snap?.geojson?.type === 'FeatureCollection' && Array.isArray(snap.geojson.features)) {
          return {
            versionId: String(snap.versionId),
            revision: Number(snap.revision || 1),
            sourceLabel: `QA :8082 (rev ${snap.revision || 1})`,
            geojson: snap.geojson,
          };
        }
      }
    } catch {
      // fall through
    }
  }

  return sampleSnapshot;
}

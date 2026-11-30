/// <reference types="vite/client" />

import GeoJSON, { type GeoJSONFeatureCollection } from 'ol/format/GeoJSON';
import { fetchWithTimeout } from './ecosystemClient';

export const qaIntegrationEnabled = import.meta.env.DEV && import.meta.env.MODE === 'qa';

interface QaSnapshot {
  versionId: string;
  revision: number;
  geojson: GeoJSONFeatureCollection;
}

export const sampleSnapshot: QaSnapshot = {
  versionId: '00000000-0000-4000-8000-000000000001',
  revision: 1,
  geojson: {
    type: 'FeatureCollection',
    features: [{
      type: 'Feature',
      id: 'zone-01',
      properties: { name: 'North safety zone' },
      geometry: {
        type: 'Polygon',
        coordinates: [[
          [126.975, 37.566], [126.977, 37.566], [126.977, 37.568],
          [126.975, 37.568], [126.975, 37.566],
        ]],
      },
    }],
  },
};

const format = new GeoJSON({ dataProjection: 'EPSG:4326', featureProjection: 'EPSG:3857' });

export function zoneFeatures(snapshot: QaSnapshot) {
  return format.readFeatures(snapshot.geojson);
}

export async function fetchQaSnapshot(): Promise<QaSnapshot> {
  const response = await fetchWithTimeout('/__qa/active', { cache: 'no-store', credentials: 'omit' }, 3500);
  if (!response.ok) throw new Error('안전구역 연동 실패');

  const snapshot: Partial<QaSnapshot> | null = await response.json();
  if (!snapshot || typeof snapshot.versionId !== 'string' || !snapshot.versionId.trim()
      || typeof snapshot.revision !== 'number' || !Number.isSafeInteger(snapshot.revision)
      || snapshot.geojson?.type !== 'FeatureCollection' || !Array.isArray(snapshot.geojson.features)) {
    throw new Error('안전구역 정보 형식을 확인할 수 없습니다.');
  }

  return { versionId: snapshot.versionId, revision: snapshot.revision, geojson: snapshot.geojson };
}

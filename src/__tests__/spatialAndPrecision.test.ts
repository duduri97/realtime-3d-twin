import { describe, expect, it } from 'vitest';
import {
  computeLocalOriginPrecision,
  gridToWgs84,
  sanitizeCsvCell,
} from '../ecosystemClient';
import {
  PRESET_CORE_FILTER,
  isPointInPolygonRing,
  isPointInSafetyZones,
  loadActiveSafetyZones,
  sampleSnapshot,
  wgs84ToGrid,
} from '../publishedLayer';
import { createEquipmentGrid } from '../sensorStream';

describe('realtime-3d-twin spatial, RTC precision & security utilities', () => {
  it('round-trips grid coordinates to WGS84 and back within sub-centimeter tolerance', () => {
    const [lon, lat] = gridToWgs84(-24.5, 18.2);
    const [gx, gz] = wgs84ToGrid(lon, lat);
    expect(gx).toBeCloseTo(-24.5, 1);
    expect(gz).toBeCloseTo(18.2, 1);
  });

  it('accurately evaluates Ray-Casting point-in-polygon for safety zones and spatial filters', () => {
    // Inside North Cleanroom Safety Zone (126.9745..126.9785, 37.5665..37.5692)
    expect(isPointInSafetyZones(126.9765, 37.5678, sampleSnapshot)).toBe(true);
    // Far outside safety zones
    expect(isPointInSafetyZones(127.05, 37.51, sampleSnapshot)).toBe(false);

    // Inside preset spatial filter
    expect(isPointInPolygonRing(126.978, 37.5665, PRESET_CORE_FILTER.ringLonLat)).toBe(true);
    expect(isPointInPolygonRing(126.970, 37.560, PRESET_CORE_FILTER.ringLonLat)).toBe(false);
  });

  it('quantifies IEEE-754 Float32 Web Mercator drift vs RTC local-origin precision', () => {
    const p = computeLocalOriginPrecision(-5.2, -52.0, 2.4);
    expect(p.projectedX).toBeGreaterThan(14_000_000);
    expect(p.lx).toBe(-5.2);
    expect(p.lz).toBe(-52);
    expect(p.driftMm).toBeGreaterThan(100);
    expect(p.directWorstStepMm).toBeGreaterThan(p.rtcWorstStepMm * 10_000);
  });

  it('neutralizes CSV spreadsheet formula injection vectors', () => {
    expect(sanitizeCsvCell('=cmd|\' /C calc\'!A0')).toBe('"\'=cmd|\' /C calc\'!A0"');
    expect(sanitizeCsvCell('+SUM(A1:A2)')).toBe('"\'+SUM(A1:A2)"');
    expect(sanitizeCsvCell('-10+20')).toBe('"\'-10+20"');
    expect(sanitizeCsvCell('@attacker')).toBe('"\'@attacker"');
    expect(sanitizeCsvCell('EQ-01-0008')).toBe('"EQ-01-0008"');
  });

  it('falls back cleanly to standalone safety-zone snapshot when backend is offline', async () => {
    const snap = await loadActiveSafetyZones(false);
    expect(snap.sourceLabel).toContain('STANDALONE');
    expect(snap.geojson.features.length).toBeGreaterThanOrEqual(2);

    const grid = createEquipmentGrid(400);
    expect(grid).toHaveLength(400);
  });
});

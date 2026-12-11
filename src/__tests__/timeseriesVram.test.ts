import { describe, expect, it } from 'vitest';
import { createWhiteMassingShaderMaterial } from '../buildingShader';
import {
  SwitchRaceGuard,
  TimeseriesVramManager,
  computeRayDollyPose,
  evaluateTerrainPreflight,
  parseCustomSpatialUpload,
} from '../timeseriesVram';

describe('Phase 2 3D Shader, Timeseries VRAM, Ray Dolly & Race Guard', () => {
  it('instantiates isolated white-massing GLSL shader uniforms per tileset', () => {
    const matA = createWhiteMassingShaderMaterial(0.85);
    const matB = createWhiteMassingShaderMaterial(0.45);
    expect(matA.uniforms.u_alpha.value).toBeCloseTo(0.85);
    expect(matB.uniforms.u_alpha.value).toBeCloseTo(0.45);
    matA.uniforms.u_alpha.value = 0.6;
    expect(matB.uniforms.u_alpha.value).toBeCloseTo(0.45);
    expect(matA.fragmentShader).toContain('dFdx');
    expect(matA.fragmentShader).toContain('dFdy');
  });

  it('trims inactive year VRAM caches when switching timeseries layers over budget', () => {
    const mgr = new TimeseriesVramManager(256);
    const s2024 = mgr.switchYear(2024);
    expect(s2024.activeYear).toBe(2024);
    expect(s2024.activeTilesetMb + s2024.inactiveCachedMb).toBeLessThanOrEqual(256);
    expect(s2024.trimmedTilesCount).toBeGreaterThan(0);

    const s2022 = mgr.switchYear(2022);
    expect(s2022.activeTilesetMb + s2022.inactiveCachedMb).toBeLessThanOrEqual(256);
    expect(s2022.heightMultiplier).toBeLessThan(1.0);
  });

  it('rejects stale async 2D<->3D callbacks via monotonic SwitchRaceGuard tokens', () => {
    const guard = new SwitchRaceGuard();
    const t1 = guard.nextToken();
    const t2 = guard.nextToken();
    expect(guard.isCurrent(t1)).toBe(false);
    expect(guard.isCurrent(t2)).toBe(true);
  });

  it('falls back safely to flat ellipsoid on terrain metadata HTTP 404', () => {
    expect(evaluateTerrainPreflight(404, 'Not Found').mode).toBe('FLAT_ELLIPSOID_FALLBACK');
    expect(evaluateTerrainPreflight(200, '{"tiles":["{z}/{x}/{y}.terrain"]}').mode).toBe(
      'QUANTIZED_MESH_TERRAIN'
    );
  });

  it('preserves heading and pitch direction vector during Ray-based 3D Dolly zoom', () => {
    const target: [number, number, number] = [10, 0, -5];
    const cam: [number, number, number] = [40, 30, 25];
    const zoomedIn = computeRayDollyPose(cam, target, 0.7);
    const origDir = [cam[0] - target[0], cam[1] - target[1], cam[2] - target[2]];
    const newDir = [zoomedIn[0] - target[0], zoomedIn[1] - target[1], zoomedIn[2] - target[2]];
    const origLen = Math.hypot(...origDir);
    const newLen = Math.hypot(...newDir);
    expect(newLen).toBeCloseTo(origLen * 0.7, 4);
    expect(newDir[0] / newLen).toBeCloseTo(origDir[0] / origLen, 5);
    expect(newDir[1] / newLen).toBeCloseTo(origDir[1] / origLen, 5);
    expect(newDir[2] / newLen).toBeCloseTo(origDir[2] / origLen, 5);
  });

  it('parses dropped GeoJSON and CSV custom spatial datasets into 3D nodes', () => {
    const geo = JSON.stringify({
      type: 'FeatureCollection',
      features: [
        { type: 'Feature', properties: { name: 'Tower-A', height: 18 }, geometry: { type: 'Point', coordinates: [126.978, 37.5665] } },
      ],
    });
    const fromGeo = parseCustomSpatialUpload('city.geojson', geo);
    expect(fromGeo).toHaveLength(1);
    expect(fromGeo[0].id).toBe('Tower-A');
    expect(fromGeo[0].height).toBe(18);

    const fromCsv = parseCustomSpatialUpload('sites.csv', 'Site-1,126.978,37.5665,12\nSite-2,126.981,37.568,9');
    expect(fromCsv).toHaveLength(2);
    expect(fromCsv[0].height).toBe(12);
  });
});

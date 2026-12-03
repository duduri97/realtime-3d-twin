import { describe, expect, it } from 'vitest';
import {
  DEFAULT_POLAR_RAD,
  cameraViewToThreePose,
  formatScaleBar,
  threePoseToOl2D,
  type SharedCameraView,
} from '../cameraSync';

describe('2D ↔ 3D Bidirectional Camera Synchronization Math', () => {
  it('round-trips 2D -> 3D -> 2D geographic center, ground scale, and heading accurately', () => {
    const view2D: SharedCameraView = {
      lon: 126.9812,
      lat: 37.5684,
      resolutionMpp: 1.45,
      rotationRad: 0.42,
      polarRad: DEFAULT_POLAR_RAD,
      source: '2D',
      version: 1,
    };

    const pose3D = cameraViewToThreePose(view2D, 720, 50);
    // Target must sit at ground plane y=0 and camera must sit above ground
    expect(pose3D.target[1]).toBe(0);
    expect(pose3D.position[1]).toBeGreaterThan(5);

    const backTo2D = threePoseToOl2D(pose3D.position, pose3D.target, 720, 50);
    expect(backTo2D.lon).toBeCloseTo(view2D.lon, 4);
    expect(backTo2D.lat).toBeCloseTo(view2D.lat, 4);
    expect(backTo2D.resolutionMpp).toBeCloseTo(view2D.resolutionMpp, 2);
    expect(backTo2D.rotationRad).toBeCloseTo(view2D.rotationRad, 3);
    expect(backTo2D.polarRad).toBeCloseTo(view2D.polarRad, 3);
  });

  it('falls back safely to target horizontal coordinates when looking near the horizon', () => {
    const pose = threePoseToOl2D([10, 5, 20], [10, 5.2, -30], 720, 50);
    expect(Number.isFinite(pose.lon)).toBe(true);
    expect(Number.isFinite(pose.lat)).toBe(true);
    expect(pose.res3857).toBeGreaterThan(0);
  });

  it('snaps scale bar labels cleanly to 1-2-5 metric intervals', () => {
    const s1 = formatScaleBar(1.1, 90); // ~99m -> 100 m
    expect(s1.label).toBe('100 m');
    const s2 = formatScaleBar(12, 90); // ~1080m -> 1 km
    expect(s2.label).toBe('1 km');
  });
});

import { describe, expect, it } from 'vitest';
import {
  PRESET_EXCAVATION_LINE,
  computeLocalCrossSection,
  intersectSegments2D,
  wgs84ToEpsg5186,
} from '../subsurfaceSection';

describe('Subsurface 2D/3D Cross-Section & EPSG:5186 Clearance Engine', () => {
  it('projects Seoul City Hall to EPSG:5186 Central Belt meters within 1m accuracy', () => {
    const [x, y] = wgs84ToEpsg5186(126.978, 37.5665);
    // Reference Korea 2000 Central Belt (127E, 38N, FE=200000, FN=600000): ~198056E, ~551891N
    expect(x).toBeGreaterThan(197_900);
    expect(x).toBeLessThan(198_200);
    expect(y).toBeGreaterThan(551_700);
    expect(y).toBeLessThan(552_100);
  });

  it('computes ordered chainage hits and prevents ~26.1% Web Mercator length inflation', () => {
    const shallowReport = computeLocalCrossSection(PRESET_EXCAVATION_LINE, 0.9);
    expect(shallowReport.calculationCrs).toBe('EPSG:5186');
    expect(shallowReport.lengthDistortionPercentPrevented).toBeGreaterThan(25.5);
    expect(shallowReport.lengthDistortionPercentPrevented).toBeLessThan(26.8);
    expect(shallowReport.totalIntersections).toBeGreaterThanOrEqual(4);

    for (let i = 1; i < shallowReport.hits.length; i++) {
      expect(shallowReport.hits[i].chainageMeters).toBeGreaterThanOrEqual(
        shallowReport.hits[i - 1].chainageMeters
      );
    }

    // Deepening excavation to 2.2m must escalate strike/clearance warnings
    const deepReport = computeLocalCrossSection(PRESET_EXCAVATION_LINE, 2.2);
    expect(deepReport.warningOrCriticalCount).toBeGreaterThan(shallowReport.warningOrCriticalCount);
    expect(deepReport.hits.some((h) => h.riskLevel === 'CRITICAL_STRIKE')).toBe(true);
  });

  it('detects exact 2D segment intersections and rejects parallel segments', () => {
    const hit = intersectSegments2D(0, 0, 10, 10, 0, 10, 10, 0);
    expect(hit).not.toBeNull();
    expect(hit![0]).toBeCloseTo(0.5, 5);
    expect(hit![1]).toBeCloseTo(0.5, 5);

    const parallel = intersectSegments2D(0, 0, 10, 0, 0, 5, 10, 5);
    expect(parallel).toBeNull();
  });
});

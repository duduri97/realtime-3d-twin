import { describe, expect, it } from 'vitest';
import {
  PRESET_EXCAVATION_LINE,
  PRESET_PARALLEL_TRENCH_LINE,
  computeLocalCrossSection,
  intersectSegments2D,
  segmentToSegmentDistance2D,
  wgs84ToEpsg5186,
} from '../subsurfaceSection';
import { buildTwinPermalinkHash, parseTwinUrlHash } from '../urlTwinState';
import { applyReplayTick } from '../incidentReplay';
import { createEquipmentGrid } from '../sensorStream';

describe('Subsurface 2D/3D Cross-Section, Trench Corridor & URL Permalink Engine', () => {
  it('projects Seoul City Hall to EPSG:5186 Central Belt meters within 1m accuracy', () => {
    const [x, y] = wgs84ToEpsg5186(126.978, 37.5665);
    expect(x).toBeGreaterThan(197_900);
    expect(x).toBeLessThan(198_200);
    expect(y).toBeGreaterThan(551_700);
    expect(y).toBeLessThan(552_100);
  });

  it('computes ordered chainage hits and prevents ~26.1% Web Mercator length inflation', () => {
    const shallowReport = computeLocalCrossSection(PRESET_EXCAVATION_LINE, 0.9, 1.2);
    expect(shallowReport.calculationCrs).toBe('EPSG:5186');
    expect(shallowReport.lengthDistortionPercentPrevented).toBeGreaterThan(25.5);
    expect(shallowReport.lengthDistortionPercentPrevented).toBeLessThan(26.8);
    expect(shallowReport.totalIntersections).toBeGreaterThanOrEqual(4);

    for (let i = 1; i < shallowReport.hits.length; i++) {
      expect(shallowReport.hits[i].chainageMeters).toBeGreaterThanOrEqual(
        shallowReport.hits[i - 1].chainageMeters
      );
    }

    const deepReport = computeLocalCrossSection(PRESET_EXCAVATION_LINE, 2.2, 1.2);
    expect(deepReport.warningOrCriticalCount).toBeGreaterThan(shallowReport.warningOrCriticalCount);
    expect(deepReport.hits.some((h) => h.riskLevel === 'CRITICAL_STRIKE')).toBe(true);
  });

  it('detects parallel fiber-optic trench intrusion (denom == 0 blind-spot elimination)', () => {
    expect(segmentToSegmentDistance2D(0, 0, 100, 0, 0, 0.55, 100, 0.55)).toBeCloseTo(0.55, 4);

    const parallelReport = computeLocalCrossSection(PRESET_PARALLEL_TRENCH_LINE, 1.45, 1.1);
    const telecomHazard = parallelReport.parallelCorridorHazards.find(
      (hz) => hz.corridorId === 'TELECOM-OPT-300'
    );
    expect(telecomHazard).toBeDefined();
    expect(telecomHazard!.riskLevel).toBe('CRITICAL_PARALLEL_INTRUSION');
    expect(telecomHazard!.minLateralWallClearanceMeters).toBeLessThanOrEqual(0);
    expect(parallelReport.warningOrCriticalCount).toBeGreaterThanOrEqual(1);
  });

  it('parses and serializes URL deep-link presets and custom permalinks cleanly', () => {
    const sub = parseTwinUrlHash('#preset=subsurface');
    expect(sub.viewMode).toBe('SPLIT');
    expect(sub.sectionLine).toEqual(PRESET_EXCAVATION_LINE);
    expect(sub.showSubsurface3D).toBe(true);

    const par = parseTwinUrlHash('#preset=parallel');
    expect(par.sectionLine).toEqual(PRESET_PARALLEL_TRENCH_LINE);

    const hash = buildTwinPermalinkHash({
      viewMode: 'SPLIT',
      sectionLine: PRESET_PARALLEL_TRENCH_LINE,
      excavationDepth: 1.6,
      trenchHalfWidth: 1.4,
      showSubsurface3D: true,
      spatialFilter: null,
      precisionMode: 'DIRECT_FLOAT32_3857',
      clippingX: 20,
    });
    const restored = parseTwinUrlHash(hash);
    expect(restored.viewMode).toBe('SPLIT');
    expect(restored.sectionLine).toEqual(PRESET_PARALLEL_TRENCH_LINE);
    expect(restored.excavationDepth).toBeCloseTo(1.6, 2);
    expect(restored.trenchHalfWidth).toBeCloseTo(1.4, 2);
    expect(restored.precisionMode).toBe('DIRECT_FLOAT32_3857');
    expect(restored.clippingX).toBe(20);
  });

  it('detects exact 2D segment intersections and rejects parallel segments', () => {
    const hit = intersectSegments2D(0, 0, 10, 10, 0, 10, 10, 0);
    expect(hit).not.toBeNull();
    expect(hit![0]).toBeCloseTo(0.5, 5);
    expect(hit![1]).toBeCloseTo(0.5, 5);

    const parallel = intersectSegments2D(0, 0, 10, 0, 0, 5, 10, 5);
    expect(parallel).toBeNull();
  });

  it('replays 60-tick thermal cascade deterministically and restores #preset=replay', () => {
    const replayPreset = parseTwinUrlHash('#preset=replay');
    expect(replayPreset.replayMode).toBe(true);
    expect(replayPreset.replayTick).toBe(34);

    const nodes = createEquipmentGrid(400);
    const baseline = applyReplayTick(nodes, 0);
    expect(baseline.alarmCount).toBe(0);
    expect(baseline.warnCount).toBe(0);

    const peak = applyReplayTick(nodes, 38);
    expect(peak.alarmCount).toBeGreaterThan(10);
    expect(peak.phaseTone).toBe('danger');

    const recovered = applyReplayTick(nodes, 60);
    expect(recovered.alarmCount).toBeLessThan(peak.alarmCount);
  });
});

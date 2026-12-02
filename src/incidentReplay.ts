import type { EquipmentNode } from './sensorStream';

export const REPLAY_MAX_TICK = 60;

export interface ReplayTickSummary {
  tick: number;
  timeLabel: string;
  phaseLabel: string;
  phaseTone: 'ok' | 'warn' | 'danger';
  radiusMeters: number;
  warnCount: number;
  alarmCount: number;
}

/**
 * Deterministic 60-tick thermal/vibration cascade incident timeline:
 * - Ticks 0..10: Normal baseline monitoring
 * - Ticks 11..38: Cooling-loop fault propagates radially from central epicenter (-6, 4)
 * - Ticks 39..60: Automated valve isolation gradually cools perimeter nodes back to NORMAL
 */
export function computeWaveRadiusForTick(tick: number): number {
  const t = Math.max(0, Math.min(REPLAY_MAX_TICK, tick));
  if (t <= 8) return 0;
  if (t <= 38) {
    return ((t - 8) / 30) * 34;
  }
  return Math.max(4, 34 - ((t - 38) / 22) * 29);
}

export function applyReplayTick(nodes: EquipmentNode[], tick: number): ReplayTickSummary {
  const t = Math.max(0, Math.min(REPLAY_MAX_TICK, Math.round(tick)));
  const radius = computeWaveRadiusForTick(t);
  const alarmRadius = radius * 0.52;
  const epicenterX = -6;
  const epicenterZ = 4;

  let warnCount = 0;
  let alarmCount = 0;

  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i];
    const dist = Math.hypot(n.x - epicenterX, n.z - epicenterZ);
    if (radius > 0 && dist <= alarmRadius) {
      n.status = 'ALARM';
      n.temperature = Number((84 + Math.max(0, 1 - dist / Math.max(1, alarmRadius)) * 14).toFixed(1));
      n.vibration = Number((2.2 + ((i % 7) * 0.14)).toFixed(2));
      alarmCount++;
    } else if (radius > 0 && dist <= radius) {
      n.status = 'WARN';
      n.temperature = Number((66 + Math.max(0, 1 - dist / Math.max(1, radius)) * 14).toFixed(1));
      n.vibration = Number((1.15 + ((i % 5) * 0.11)).toFixed(2));
      warnCount++;
    } else {
      n.status = 'NORMAL';
      n.temperature = Number((37 + ((i * 13) % 11)).toFixed(1));
      n.vibration = Number((0.4 + ((i * 7) % 9) * 0.07).toFixed(2));
    }
  }

  let phaseLabel = '정상 기준선 감시';
  let phaseTone: 'ok' | 'warn' | 'danger' = 'ok';
  if (t >= 30 && t <= 44) {
    phaseLabel = '임계 열폭주 경보 피크';
    phaseTone = 'danger';
  } else if (t > 8 && t < 30) {
    phaseLabel = '냉각 루프 이상 확산 중';
    phaseTone = 'warn';
  } else if (t > 44) {
    phaseLabel = '자동 격리 밸브 안정화';
    phaseTone = 'ok';
  }

  return {
    tick: t,
    timeLabel: `T-${String(REPLAY_MAX_TICK - t).padStart(2, '0')}s`,
    phaseLabel,
    phaseTone,
    radiusMeters: Math.round(radius * 10) / 10,
    warnCount,
    alarmCount,
  };
}

export const REPLAY_INTENSITY_BARS: number[] = Array.from({ length: REPLAY_MAX_TICK + 1 }, (_, t) => {
  const r = computeWaveRadiusForTick(t);
  return Math.max(8, Math.round((r / 34) * 100));
});

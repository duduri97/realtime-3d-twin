import type { PrecisionMode } from './ecosystemClient';
import { PRESET_CORE_FILTER, type SpatialFilterPolygon } from './publishedLayer';
import {
  PRESET_EXCAVATION_LINE,
  PRESET_PARALLEL_TRENCH_LINE,
  type SectionLine,
} from './subsurfaceSection';

export type TwinViewMode = '3D' | '2D' | 'SPLIT' | 'MONITOR';

export interface RestoredTwinUrlState {
  viewMode?: TwinViewMode;
  sectionLine?: SectionLine | null;
  excavationDepth?: number;
  trenchHalfWidth?: number;
  showSubsurface3D?: boolean;
  spatialFilter?: SpatialFilterPolygon | null;
  precisionMode?: PrecisionMode;
  clippingX?: number;
  replayMode?: boolean;
  replayTick?: number;
  monitorTab?: 'SUMMARY' | 'HISTORY' | 'ARCHIVE' | 'RECONCILE' | 'AUTH';
}

export function parseTwinUrlHash(hash: string): RestoredTwinUrlState {
  const raw = hash.startsWith('#') ? hash.slice(1) : hash;
  if (!raw) return {};
  const params = new URLSearchParams(raw);
  const preset = params.get('preset');

  if (preset === 'subsurface') {
    return {
      viewMode: 'SPLIT',
      sectionLine: PRESET_EXCAVATION_LINE,
      excavationDepth: 1.95,
      trenchHalfWidth: 1.2,
      showSubsurface3D: true,
      spatialFilter: null,
    };
  }
  if (preset === 'parallel') {
    return {
      viewMode: 'SPLIT',
      sectionLine: PRESET_PARALLEL_TRENCH_LINE,
      excavationDepth: 1.45,
      trenchHalfWidth: 1.1,
      showSubsurface3D: true,
      spatialFilter: null,
    };
  }
  if (preset === 'filter') {
    return {
      viewMode: 'SPLIT',
      spatialFilter: PRESET_CORE_FILTER,
      sectionLine: null,
    };
  }
  if (preset === 'monitor') {
    return {
      viewMode: 'MONITOR',
      replayMode: false,
    };
  }
  if (preset === 'replay') {
    return {
      viewMode: 'SPLIT',
      sectionLine: null,
      spatialFilter: null,
      replayMode: true,
      replayTick: 34,
    };
  }
  if (preset === 'reconcile') {
    return {
      viewMode: 'MONITOR',
      replayMode: false,
      monitorTab: 'RECONCILE',
    };
  }
  if (preset === 'auth') {
    return {
      viewMode: 'MONITOR',
      replayMode: false,
      monitorTab: 'AUTH',
    };
  }

  const out: RestoredTwinUrlState = {};
  const view = params.get('view');
  if (view === '3D' || view === '2D' || view === 'SPLIT' || view === 'MONITOR') {
    out.viewMode = view;
  }

  const rawDepth = params.get('depth');
  if (rawDepth !== null && rawDepth !== '') {
    const depth = Number(rawDepth);
    if (Number.isFinite(depth) && depth >= 0.5 && depth <= 6.0) {
      out.excavationDepth = depth;
    }
  }

  const rawTrench = params.get('trench');
  if (rawTrench !== null && rawTrench !== '') {
    const trench = Number(rawTrench);
    if (Number.isFinite(trench) && trench >= 0.2 && trench <= 6.0) {
      out.trenchHalfWidth = trench;
    }
  }

  const rawClip = params.get('clip');
  if (rawClip !== null && rawClip !== '') {
    const clip = Number(rawClip);
    if (Number.isFinite(clip) && clip >= -46 && clip <= 65) {
      out.clippingX = clip;
    }
  }

  const prec = params.get('prec');
  if (prec === 'RTC_LOCAL_ORIGIN' || prec === 'DIRECT_FLOAT32_3857') {
    out.precisionMode = prec;
  }

  if (params.get('sub3d') === '1') {
    out.showSubsurface3D = true;
  }

  const sec = params.get('sec');
  if (sec === 'preset') {
    out.sectionLine = PRESET_EXCAVATION_LINE;
    out.showSubsurface3D = true;
  } else if (sec === 'parallel') {
    out.sectionLine = PRESET_PARALLEL_TRENCH_LINE;
    out.showSubsurface3D = true;
  } else if (sec) {
    const nums = sec.split(',').map(Number);
    if (
      nums.length === 4 &&
      nums.every((n) => Number.isFinite(n)) &&
      nums[0] > 124 &&
      nums[0] < 132 &&
      nums[1] > 33 &&
      nums[1] < 39 &&
      nums[2] > 124 &&
      nums[2] < 132 &&
      nums[3] > 33 &&
      nums[3] < 39
    ) {
      out.sectionLine = {
        label: '공유 굴착 단면 (A→B)',
        startLonLat: [nums[0], nums[1]],
        endLonLat: [nums[2], nums[3]],
      };
      out.showSubsurface3D = true;
    }
  }

  if (params.get('filter') === 'core') {
    out.spatialFilter = PRESET_CORE_FILTER;
  }

  return out;
}

export function buildTwinPermalinkHash(state: {
  viewMode: TwinViewMode;
  sectionLine: SectionLine | null;
  excavationDepth: number;
  trenchHalfWidth: number;
  showSubsurface3D: boolean;
  spatialFilter: SpatialFilterPolygon | null;
  precisionMode: PrecisionMode;
  clippingX: number;
}): string {
  const params = new URLSearchParams();
  params.set('view', state.viewMode);
  if (state.sectionLine) {
    if (state.sectionLine === PRESET_EXCAVATION_LINE) {
      params.set('sec', 'preset');
    } else if (state.sectionLine === PRESET_PARALLEL_TRENCH_LINE) {
      params.set('sec', 'parallel');
    } else {
      const [sLon, sLat] = state.sectionLine.startLonLat;
      const [eLon, eLat] = state.sectionLine.endLonLat;
      params.set('sec', `${sLon.toFixed(5)},${sLat.toFixed(5)},${eLon.toFixed(5)},${eLat.toFixed(5)}`);
    }
    params.set('depth', state.excavationDepth.toFixed(2));
    params.set('trench', state.trenchHalfWidth.toFixed(2));
  }
  if (state.showSubsurface3D) {
    params.set('sub3d', '1');
  }
  if (state.spatialFilter) {
    params.set('filter', 'core');
  }
  if (state.precisionMode !== 'RTC_LOCAL_ORIGIN') {
    params.set('prec', state.precisionMode);
  }
  if (state.clippingX < 65) {
    params.set('clip', String(state.clippingX));
  }
  return '#' + params.toString();
}

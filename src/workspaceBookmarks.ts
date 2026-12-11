import type { BuildingShaderMode } from './buildingShader';
import type { TimeseriesYear } from './timeseriesVram';
import type { TwinViewMode } from './urlTwinState';

export interface WorkspaceBookmark {
  id: string;
  label: string;
  savedAt: string;
  viewMode: TwinViewMode;
  shaderMode: BuildingShaderMode;
  shaderAlpha: number;
  timeseriesYear: TimeseriesYear;
  lon: number;
  lat: number;
  resolutionMpp: number;
  rotationRad: number;
}

const STORAGE_KEY = 'realtime-3d-twin-bookmarks-v1';
export const MAX_BOOKMARKS = 5;
let bookmarkSeq = 0;

export function loadBookmarks(): WorkspaceBookmark[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw) as WorkspaceBookmark[];
    return Array.isArray(arr) ? arr.slice(0, MAX_BOOKMARKS) : [];
  } catch {
    return [];
  }
}

export function saveBookmark(existing: WorkspaceBookmark[], item: Omit<WorkspaceBookmark, 'id' | 'savedAt'>): WorkspaceBookmark[] {
  bookmarkSeq += 1;
  const next: WorkspaceBookmark = {
    ...item,
    id: `bm-${Date.now().toString(36)}-${bookmarkSeq.toString(36)}`,
    savedAt: new Date().toISOString(),
  };
  const updated = [next, ...existing].slice(0, MAX_BOOKMARKS);
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
  } catch {
    /* ignore storage quota errors */
  }
  return updated;
}

export function removeBookmark(existing: WorkspaceBookmark[], id: string): WorkspaceBookmark[] {
  const updated = existing.filter((b) => b.id !== id);
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
  } catch {
    /* ignore */
  }
  return updated;
}

export interface UtilityClearanceCheck {
  utilityType: string;
  typicalDepthM: number;
  minSafeClearanceM: number;
  measuredGapM: number;
  riskLevel: 'SAFE' | 'CAUTION' | 'CRITICAL';
}

const SEVEN_UTILITIES: Array<{ name: string; depthM: number; minClearanceM: number }> = [
  { name: '상수관 (Water)', depthM: 1.2, minClearanceM: 0.5 },
  { name: '하수관 (Sewer)', depthM: 2.4, minClearanceM: 0.6 },
  { name: '가스관 (Gas)', depthM: 1.5, minClearanceM: 1.0 },
  { name: '전력관 (Power)', depthM: 1.8, minClearanceM: 0.8 },
  { name: '광통신관 (Telecom)', depthM: 1.1, minClearanceM: 0.5 },
  { name: '열수송관 (District Heat)', depthM: 2.0, minClearanceM: 0.9 },
  { name: '송유관 (Pipeline)', depthM: 2.8, minClearanceM: 1.2 },
];

/**
 * Evaluates excavation clearance safety across all 7 major underground utility classes.
 */
export function evaluateSevenUtilityClearances(excavationDepthM: number): {
  excavationDepthM: number;
  criticalCount: number;
  cautionCount: number;
  items: UtilityClearanceCheck[];
} {
  const items: UtilityClearanceCheck[] = SEVEN_UTILITIES.map((u) => {
    const gap = Math.round(Math.abs(u.depthM - excavationDepthM) * 100) / 100;
    const riskLevel: 'SAFE' | 'CAUTION' | 'CRITICAL' =
      gap < u.minClearanceM * 0.6 ? 'CRITICAL' : gap < u.minClearanceM ? 'CAUTION' : 'SAFE';
    return {
      utilityType: u.name,
      typicalDepthM: u.depthM,
      minSafeClearanceM: u.minClearanceM,
      measuredGapM: gap,
      riskLevel,
    };
  });
  return {
    excavationDepthM,
    criticalCount: items.filter((i) => i.riskLevel === 'CRITICAL').length,
    cautionCount: items.filter((i) => i.riskLevel === 'CAUTION').length,
    items,
  };
}

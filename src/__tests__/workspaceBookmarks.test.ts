import { describe, expect, it } from 'vitest';
import {
  MAX_BOOKMARKS,
  evaluateSevenUtilityClearances,
  removeBookmark,
  saveBookmark,
  type WorkspaceBookmark,
} from '../workspaceBookmarks';

describe('MMW workspaceBookmarks & UFM 7-utility clearance report', () => {
  it('enforces MAX_BOOKMARKS cap and cleanly removes bookmarks', () => {
    let list: WorkspaceBookmark[] = [];
    for (let i = 0; i < MAX_BOOKMARKS + 2; i++) {
      list = saveBookmark(list, {
        label: `View #${i + 1}`,
        viewMode: '3D',
        shaderMode: 'WHITE_MASSING',
        shaderAlpha: 0.85,
        timeseriesYear: 2024,
        lon: 126.978,
        lat: 37.5665,
        resolutionMpp: 1.2,
        rotationRad: 0,
      });
    }
    expect(list).toHaveLength(MAX_BOOKMARKS);
    const removed = removeBookmark(list, list[0].id);
    expect(removed).toHaveLength(MAX_BOOKMARKS - 1);
  });

  it('evaluates all 7 underground utility classes and flags critical excavation clearances', () => {
    const report = evaluateSevenUtilityClearances(1.65);
    expect(report.items).toHaveLength(7);
    expect(report.criticalCount).toBeGreaterThanOrEqual(2); // Gas (1.5m) & Power (1.8m)
    const gas = report.items.find((i) => i.utilityType.includes('가스관'));
    expect(gas?.riskLevel).toBe('CRITICAL');
  });
});

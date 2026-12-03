import { fetchWithTimeout } from './ecosystemClient';

export type ReconcileScenario = 'NORMAL' | 'EMPTY_SOURCE' | 'MASS_STOP' | 'LOCK_CONTENTION';

export interface ReconcileDiffItem {
  assetId: string;
  transition: 'REGISTER' | 'UPDATE' | 'STOP' | 'RESTORE' | 'TOUCH';
  affectedRoleBindings: number;
  maskedDiffSummary: string;
}

export interface ReconcileStageOutcome {
  stageName: string;
  status: 'DONE' | 'HALTED';
  haltReason: string | null;
  registerCount: number;
  updateCount: number;
  stopCount: number;
  restoreCount: number;
  touchCount: number;
  affectedRoleBindings: number;
  sampleDiffs: ReconcileDiffItem[];
}

export interface ReconcileRunSummary {
  executionSn: number;
  dryRun: boolean;
  scenario: ReconcileScenario;
  overallStatus: 'DONE' | 'HALTED' | 'SKIPPED_LOCK_HELD';
  startedAt: string;
  endedAt: string;
  stage2ShortCircuited: boolean;
  liveSource: boolean;
  stage1Zone: ReconcileStageOutcome | null;
  stage2Equipment: ReconcileStageOutcome | null;
}

let localExecSeq = 2000;

export async function runReconciliationCycle(
  dryRun: boolean,
  scenario: ReconcileScenario,
  spatialOnline: boolean,
  spatialUrl = 'http://localhost:8080'
): Promise<ReconcileRunSummary> {
  if (spatialOnline && scenario !== 'LOCK_CONTENTION') {
    try {
      const res = await fetchWithTimeout(
        `${spatialUrl}/api/v1/reconcile/run?dryRun=${dryRun}&scenario=${encodeURIComponent(scenario)}`,
        { method: 'POST' },
        3000
      );
      if (res.ok) {
        const data = await res.json();
        return { ...data, liveSource: true };
      }
    } catch {
      // Fallback cleanly to deterministic standalone simulation
    }
  }

  const now = new Date().toISOString();
  const sn = ++localExecSeq;

  if (scenario === 'LOCK_CONTENTION') {
    return {
      executionSn: sn,
      dryRun,
      scenario,
      overallStatus: 'SKIPPED_LOCK_HELD',
      startedAt: now,
      endedAt: now,
      stage2ShortCircuited: true,
      liveSource: false,
      stage1Zone: null,
      stage2Equipment: null,
    };
  }

  if (scenario === 'EMPTY_SOURCE') {
    return {
      executionSn: sn,
      dryRun,
      scenario,
      overallStatus: 'HALTED',
      startedAt: now,
      endedAt: now,
      stage2ShortCircuited: true,
      liveSource: false,
      stage1Zone: {
        stageName: 'STAGE_1_ZONE_CATALOG',
        status: 'HALTED',
        haltReason: 'EMPTY_SOURCE_HALT: upstream returned 0 records while 4 local active zones exist',
        registerCount: 0,
        updateCount: 0,
        stopCount: 0,
        restoreCount: 0,
        touchCount: 0,
        affectedRoleBindings: 0,
        sampleDiffs: [],
      },
      stage2Equipment: null,
    };
  }

  const zoneDone: ReconcileStageOutcome = {
    stageName: 'STAGE_1_ZONE_CATALOG',
    status: 'DONE',
    haltReason: null,
    registerCount: 0,
    updateCount: 0,
    stopCount: 0,
    restoreCount: 0,
    touchCount: 4,
    affectedRoleBindings: 0,
    sampleDiffs: [],
  };

  if (scenario === 'MASS_STOP') {
    return {
      executionSn: sn,
      dryRun,
      scenario,
      overallStatus: 'HALTED',
      startedAt: now,
      endedAt: now,
      stage2ShortCircuited: false,
      liveSource: false,
      stage1Zone: zoneDone,
      stage2Equipment: {
        stageName: 'STAGE_2_EQUIPMENT_CATALOG',
        status: 'HALTED',
        haltReason: 'MASS_DEACTIVATION_HALT: planned STOP=9/19 (47% > 20% cap, floor=5) — zero live rows mutated',
        registerCount: 0,
        updateCount: 0,
        stopCount: 9,
        restoreCount: 0,
        touchCount: 10,
        affectedRoleBindings: 18,
        sampleDiffs: [
          {
            assetId: 'EQ-0011',
            transition: 'STOP',
            affectedRoleBindings: 2,
            maskedDiffSummary: 'missing in upstream snapshot -> STOP (would revoke 2 role bindings)',
          },
          {
            assetId: 'EQ-0012',
            transition: 'STOP',
            affectedRoleBindings: 2,
            maskedDiffSummary: 'missing in upstream snapshot -> STOP (would revoke 2 role bindings)',
          },
        ],
      },
    };
  }

  return {
    executionSn: sn,
    dryRun,
    scenario,
    overallStatus: 'DONE',
    startedAt: now,
    endedAt: now,
    stage2ShortCircuited: false,
    liveSource: false,
    stage1Zone: zoneDone,
    stage2Equipment: {
      stageName: 'STAGE_2_EQUIPMENT_CATALOG',
      status: 'DONE',
      haltReason: null,
      registerCount: 1,
      updateCount: 2,
      stopCount: 1,
      restoreCount: 1,
      touchCount: 16,
      affectedRoleBindings: 2,
      sampleDiffs: [
        {
          assetId: 'EQ-0021',
          transition: 'REGISTER',
          affectedRoleBindings: 0,
          maskedDiffSummary: 'NEW asset name=Sensor Unit 21 (New), zone=ZONE-01, contact=***',
        },
        {
          assetId: 'EQ-0001',
          transition: 'UPDATE',
          affectedRoleBindings: 0,
          maskedDiffSummary: 'displayName: Sensor Unit 1 -> Sensor Unit 1 (Calibrated)',
        },
        {
          assetId: 'EQ-0002',
          transition: 'UPDATE',
          affectedRoleBindings: 0,
          maskedDiffSummary: 'contactEmail: *** -> *** (PII masked)',
        },
        {
          assetId: 'EQ-0019',
          transition: 'RESTORE',
          affectedRoleBindings: 0,
          maskedDiffSummary: 'active: false -> true (revoked roles NOT auto-regranted)',
        },
        {
          assetId: 'EQ-0020',
          transition: 'STOP',
          affectedRoleBindings: 2,
          maskedDiffSummary: 'missing in upstream snapshot -> STOP (cascade revoke 2 role bindings)',
        },
      ],
    },
  };
}

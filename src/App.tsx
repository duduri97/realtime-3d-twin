import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { TwinCanvas, type RenderMetrics } from './TwinCanvas';
import { Map2DPanel } from './Map2DPanel';
import { ActivityMonitorPanel, type MonitorTab } from './ActivityMonitorPanel';
import {
  createEquipmentGrid,
  stepTelemetry,
  type AlarmEvent,
  type EquipmentNode,
} from './sensorStream';
import {
  computeLocalOriginPrecision,
  emitUserBeacon,
  gridToWgs84,
  probeBackends,
  querySpatialOpenApi,
  querySqlTuningHistory,
  sendConcurrentAcks,
  type BackendConnectionState,
  type PrecisionMode,
  type SpatialNodeInfo,
  type SqlHistoryInfo,
} from './ecosystemClient';
import {
  PRESET_CORE_FILTER,
  isPointInPolygonRing,
  isPointInSafetyZones,
  loadActiveSafetyZones,
  sampleSnapshot,
  type SafetyZoneSnapshot,
  type SpatialFilterPolygon,
} from './publishedLayer';
import {
  DEFAULT_TRENCH_HALF_WIDTH_M,
  PRESET_EXCAVATION_LINE,
  PRESET_PARALLEL_TRENCH_LINE,
  computeLocalCrossSection,
  resolveCrossSection,
  type CrossSectionReport,
  type SectionLine,
} from './subsurfaceSection';
import { SubsurfaceSectionPanel } from './SubsurfaceSectionPanel';
import { IncidentReplayDock } from './IncidentReplayDock';
import { trackPortfolioAction } from './portfolioAnalytics';

const GUIDE_DISMISSED_KEY = 'twin-demo-guide-dismissed';
const START_NUDGE_DELAY_MS = 4_000;
const STANDALONE_TEXT = '단독 실행(샘플)';
const localizeSourceLabel = (label: string) => label.replace(/^STANDALONE/, '단독 실행 ·');
import {
  REPLAY_MAX_TICK,
  applyReplayTick,
  type ReplayTickSummary,
} from './incidentReplay';
import {
  buildTwinPermalinkHash,
  parseTwinUrlHash,
  type TwinViewMode,
} from './urlTwinState';
import {
  DEFAULT_POLAR_RAD,
  INITIAL_SHARED_CAMERA,
  formatScaleBar,
  type SharedCameraView,
} from './cameraSync';
import type { BuildingShaderMode } from './buildingShader';
import {
  SwitchRaceGuard,
  TimeseriesVramManager,
  evaluateTerrainPreflight,
  parseCustomSpatialUpload,
  type TimeseriesYear,
  type VramSnapshot,
} from './timeseriesVram';
import {
  evaluateSevenUtilityClearances,
  loadBookmarks,
  removeBookmark,
  saveBookmark,
  type WorkspaceBookmark,
} from './workspaceBookmarks';
import { ValveIsolationPanel } from './ValveIsolationPanel';

export default function App() {
  const initialUrlState = useMemo(
    () => parseTwinUrlHash(typeof window !== 'undefined' ? window.location.hash : ''),
    []
  );

  const [equipCount, setEquipCount] = useState(1600);
  const [viewMode, setViewMode] = useState<TwinViewMode>(initialUrlState.viewMode ?? 'SPLIT');
  const [useInstancing, setUseInstancing] = useState(true);
  const [streaming, setStreaming] = useState(true);
  const [clippingX, setClippingX] = useState(initialUrlState.clippingX ?? 65);
  const [precisionMode, setPrecisionMode] = useState<PrecisionMode>(
    initialUrlState.precisionMode ?? 'RTC_LOCAL_ORIGIN'
  );
  const [showSafetyZones, setShowSafetyZones] = useState(true);
  const [safetyZones, setSafetyZones] = useState<SafetyZoneSnapshot>(sampleSnapshot);
  const [spatialFilter, setSpatialFilter] = useState<SpatialFilterPolygon | null>(
    initialUrlState.spatialFilter ?? null
  );
  const [sectionLine, setSectionLine] = useState<SectionLine | null>(
    initialUrlState.sectionLine ?? null
  );
  const [excavationDepth, setExcavationDepth] = useState(
    initialUrlState.excavationDepth ?? 1.85
  );
  const [trenchHalfWidth, setTrenchHalfWidth] = useState(
    initialUrlState.trenchHalfWidth ?? DEFAULT_TRENCH_HALF_WIDTH_M
  );
  const [showSubsurface3D, setShowSubsurface3D] = useState(
    initialUrlState.showSubsurface3D ?? Boolean(initialUrlState.sectionLine)
  );
  const [sectionReport, setSectionReport] = useState<CrossSectionReport | null>(null);
  const [replayMode, setReplayMode] = useState(initialUrlState.replayMode ?? false);
  const [replayTick, setReplayTick] = useState(initialUrlState.replayTick ?? 34);
  const [replayPlaying, setReplayPlaying] = useState(false);
  const [replaySummary, setReplaySummary] = useState<ReplayTickSummary>({
    tick: 34,
    timeLabel: 'T-26s',
    phaseLabel: '임계 열폭주 경보 피크',
    phaseTone: 'danger',
    radiusMeters: 29.5,
    warnCount: 0,
    alarmCount: 0,
  });
  const [workerActive, setWorkerActive] = useState(false);
  const [sseLive, setSseLive] = useState(false);
  const [sseEvents, setSseEvents] = useState(0);
  const [monitorTab, setMonitorTab] = useState<MonitorTab>(initialUrlState.monitorTab ?? 'SUMMARY');
  const [sharedCamera, setSharedCamera] = useState<SharedCameraView>(INITIAL_SHARED_CAMERA);
  const [cameraSyncEnabled, setCameraSyncEnabled] = useState(true);
  const [shaderMode, setShaderMode] = useState<BuildingShaderMode>('STANDARD');
  const [shaderAlpha, setShaderAlpha] = useState(0.86);
  const vramMgrRef = useRef(new TimeseriesVramManager(256));
  const [vramSnap, setVramSnap] = useState<VramSnapshot>(() => vramMgrRef.current.switchYear(2026));
  const switchGuardRef = useRef(new SwitchRaceGuard());
  const [switchSeq, setSwitchSeq] = useState(0);
  const [terrainPreflight] = useState(() => evaluateTerrainPreflight(404, 'Not Found'));
  const [dollyCommand, setDollyCommand] = useState<{ seq: number; factor: number } | null>(null);
  const [captureSeq, setCaptureSeq] = useState(0);
  const [customNodes, setCustomNodes] = useState<EquipmentNode[] | null>(null);
  const [customUploadLabel, setCustomUploadLabel] = useState<string | null>(null);
  const [bookmarks, setBookmarks] = useState<WorkspaceBookmark[]>(() => loadBookmarks());
  const [showValveSim, setShowValveSim] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [tourDone, setTourDone] = useState<string[]>([]);
  const markTourStep = useCallback((step: string) => {
    setTourDone((prev) => {
      if (prev.includes(step)) return prev;
      const next = [...prev, step];
      if (next.length >= 4) {
        trackPortfolioAction('twin_mission_completed');
      }
      return next;
    });
  }, []);
  const [showGuide, setShowGuide] = useState(() => {
    try {
      return window.localStorage.getItem(GUIDE_DISMISSED_KEY) !== '1';
    } catch {
      return true;
    }
  });
  const dismissGuide = useCallback(() => {
    setShowGuide(false);
    try {
      window.localStorage.setItem(GUIDE_DISMISSED_KEY, '1');
    } catch {
      /* 저장소를 쓸 수 없는 환경에서는 이번 방문에만 닫는다 */
    }
  }, []);
  const startReplayTour = useCallback(() => {
    setViewMode('3D');
    setReplayMode(true);
    setReplayTick(12);
    setReplayPlaying(true);
    markTourStep('replay');
    trackPortfolioAction('twin_replay_started', 'replay');
  }, [markTourStep]);
  // 사이드바 미션을 못 본 방문자를 위해, 잠시 조작이 없으면 3D 화면 위에 시작 버튼 하나를 띄운다.
  const [startNudgeReady, setStartNudgeReady] = useState(false);
  const [startNudgeClosed, setStartNudgeClosed] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setStartNudgeReady(true), START_NUDGE_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, []);

  const [revision, setRevision] = useState(0);
  const [alarms, setAlarms] = useState<AlarmEvent[]>([]);
  const [selected, setSelected] = useState<EquipmentNode | null>(null);
  const [focusIndex, setFocusIndex] = useState<number | null>(null);
  const [metrics, setMetrics] = useState<RenderMetrics>({ fps: 60, drawCalls: 1, triangles: 0 });

  const [conn, setConn] = useState<BackendConnectionState>({
    spatialOnline: false,
    sqlLabOnline: false,
    seededRows: 0,
  });
  const [spatialInfo, setSpatialInfo] = useState<SpatialNodeInfo | null>(null);
  const [sqlInfo, setSqlInfo] = useState<SqlHistoryInfo | null>(null);
  const [ackBusy, setAckBusy] = useState(false);
  const inspectSeqRef = useRef(0);
  const copyTimerRef = useRef<number | null>(null);

  const handleCameraFrom2D = useCallback(
    (lon: number, lat: number, resolutionMpp: number, rotationRad: number) => {
      setSharedCamera((prev) => ({
        ...prev,
        lon,
        lat,
        resolutionMpp,
        rotationRad,
        source: '2D',
        version: prev.version + 1,
      }));
    },
    []
  );

  const handleCameraFrom3D = useCallback(
    (lon: number, lat: number, resolutionMpp: number, rotationRad: number, polarRad: number) => {
      setSharedCamera((prev) => ({
        lon,
        lat,
        resolutionMpp,
        rotationRad,
        polarRad,
        source: '3D',
        version: prev.version + 1,
      }));
    },
    []
  );

  const handleResetNorth = useCallback(() => {
    setSharedCamera((prev) => ({
      ...prev,
      rotationRad: 0,
      polarRad: DEFAULT_POLAR_RAD,
      source: 'INIT',
      version: prev.version + 1,
    }));
  }, []);

  const nodes = useMemo(
    () => customNodes ?? createEquipmentGrid(equipCount),
    [customNodes, equipCount]
  );

  const handleSwitchViewMode = useCallback((nextMode: TwinViewMode) => {
    const token = switchGuardRef.current.nextToken();
    setSwitchSeq(token);
    setViewMode(nextMode);
  }, []);

  const handleSelectYear = useCallback((year: TimeseriesYear) => {
    setVramSnap(vramMgrRef.current.switchYear(year));
  }, []);

  const handleCustomFileChange = useCallback(async (file: File | null) => {
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = parseCustomSpatialUpload(file.name, text);
      if (parsed.length > 0) {
        setCustomNodes(parsed);
        setCustomUploadLabel(`${file.name} (${parsed.length}건)`);
      }
    } catch {
      setCustomUploadLabel('파싱 실패: GeoJSON 또는 CSV(label,lon,lat) 형식 확인');
    }
  }, []);

  useEffect(() => {
    const onHashChange = () => {
      const next = parseTwinUrlHash(window.location.hash);
      if (next.viewMode !== undefined) setViewMode(next.viewMode);
      if (next.sectionLine !== undefined) setSectionLine(next.sectionLine);
      if (next.excavationDepth !== undefined) setExcavationDepth(next.excavationDepth);
      if (next.trenchHalfWidth !== undefined) setTrenchHalfWidth(next.trenchHalfWidth);
      if (next.showSubsurface3D !== undefined) setShowSubsurface3D(next.showSubsurface3D);
      if (next.spatialFilter !== undefined) setSpatialFilter(next.spatialFilter);
      if (next.precisionMode !== undefined) setPrecisionMode(next.precisionMode);
      if (next.clippingX !== undefined) setClippingX(next.clippingX);
      if (next.replayMode !== undefined) setReplayMode(next.replayMode);
      if (next.replayTick !== undefined) setReplayTick(next.replayTick);
      if (next.monitorTab !== undefined) setMonitorTab(next.monitorTab);
    };
    window.addEventListener('hashchange', onHashChange);
    return () => {
      window.removeEventListener('hashchange', onHashChange);
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const syncSafetyZones = useCallback(async (spatialOnlineFlag: boolean) => {
    const snap = await loadActiveSafetyZones(spatialOnlineFlag);
    setSafetyZones(snap);
  }, []);

  const refreshConnections = useCallback(async () => {
    const state = await probeBackends();
    setConn(state);
    await syncSafetyZones(state.spatialOnline);
    return state;
  }, [syncSafetyZones]);

  useEffect(() => {
    refreshConnections();
  }, [refreshConnections]);

  useEffect(() => {
    setAlarms([]);
    setSelected(null);
    setFocusIndex(null);
    setSpatialInfo(null);
    setSqlInfo(null);
    setRevision((r) => r + 1);
  }, [nodes]);

  const handleChangeSpatialFilter = useCallback(
    (next: SpatialFilterPolygon | null) => {
      setSpatialFilter(next);
      if (next) {
        emitUserBeacon('CLICK', `2D→3D 공간필터 적용 (${next.label})`, 'SPATIAL_FILTER', 0, conn.spatialOnline);
      }
    },
    [conn.spatialOnline]
  );

  const handleChangeSectionLine = useCallback(
    (next: SectionLine | null) => {
      setSectionLine(next);
      if (next) {
        setShowSubsurface3D(true);
        emitUserBeacon('CLICK', `2D→3D 지하관로 단면 분석 (${next.label})`, 'SUBSURFACE_SECTION', 0, conn.spatialOnline);
      } else {
        setSectionReport(null);
      }
    },
    [conn.spatialOnline]
  );

  const applyPresetScenario = useCallback(
    (preset: 'subsurface' | 'parallel' | 'filter' | 'monitor' | 'replay') => {
      const parsed = parseTwinUrlHash(`#preset=${preset}`);
      if (parsed.viewMode !== undefined) setViewMode(parsed.viewMode);
      if (parsed.sectionLine !== undefined) setSectionLine(parsed.sectionLine);
      if (parsed.excavationDepth !== undefined) setExcavationDepth(parsed.excavationDepth);
      if (parsed.trenchHalfWidth !== undefined) setTrenchHalfWidth(parsed.trenchHalfWidth);
      if (parsed.showSubsurface3D !== undefined) setShowSubsurface3D(parsed.showSubsurface3D);
      if (parsed.spatialFilter !== undefined) setSpatialFilter(parsed.spatialFilter);
      setReplayMode(Boolean(parsed.replayMode));
      if (parsed.replayTick !== undefined) setReplayTick(parsed.replayTick);
      setReplayPlaying(preset === 'replay');
      trackPortfolioAction('twin_preset_selected', preset);
      if (preset === 'replay') trackPortfolioAction('twin_replay_started');
      if (typeof window !== 'undefined') {
        window.history.replaceState(null, '', `#preset=${preset}`);
      }
      emitUserBeacon('CLICK', `프리셋 시나리오 전환 (${preset})`, 'PRESET_SCENARIO', 0, conn.spatialOnline);
    },
    [conn.spatialOnline]
  );

  const copyCurrentPermalink = useCallback(async () => {
    const hash = buildTwinPermalinkHash({
      viewMode,
      sectionLine,
      excavationDepth,
      trenchHalfWidth,
      showSubsurface3D,
      spatialFilter,
      precisionMode,
      clippingX,
    });
    if (typeof window !== 'undefined') {
      window.history.replaceState(null, '', hash);
      const fullUrl = `${window.location.origin}${window.location.pathname}${hash}`;
      try {
        await navigator.clipboard?.writeText(fullUrl);
      } catch {
        // Clipboard permission unavailable in restricted context; URL hash is still updated in address bar
      }
    }
    setCopiedLink(true);
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
    }
    copyTimerRef.current = window.setTimeout(() => setCopiedLink(false), 2200);
  }, [
    viewMode,
    sectionLine,
    excavationDepth,
    trenchHalfWidth,
    showSubsurface3D,
    spatialFilter,
    precisionMode,
    clippingX,
  ]);

  useEffect(() => {
    if (!sectionLine) {
      setSectionReport(null);
      return;
    }
    // Instant synchronous 60fps local EPSG:5186 update while depth or trench slider moves
    setSectionReport((prev) =>
      computeLocalCrossSection(
        sectionLine,
        excavationDepth,
        trenchHalfWidth,
        undefined,
        prev?.sourceLabel ?? (conn.spatialOnline ? 'OPENAPI :8080 (EPSG:5186)' : 'STANDALONE EPSG:5186')
      )
    );
    if (!conn.spatialOnline) {
      return;
    }
    const abortCtrl = new AbortController();
    const timer = window.setTimeout(() => {
      resolveCrossSection(
        sectionLine,
        excavationDepth,
        trenchHalfWidth,
        true,
        abortCtrl.signal
      ).then((rep) => {
        if (!abortCtrl.signal.aborted) {
          setSectionReport(rep);
        }
      });
    }, 180);
    return () => {
      window.clearTimeout(timer);
      abortCtrl.abort();
    };
  }, [sectionLine, excavationDepth, trenchHalfWidth, conn.spatialOnline]);

  const inspectNodeAcrossEcosystem = useCallback(
    async (node: EquipmentNode) => {
      const seq = ++inspectSeqRef.current;
      setSelected(node);
      trackPortfolioAction('twin_equipment_selected');
      setFocusIndex(node.index);
      emitUserBeacon('CLICK', '설비 상세 포커싱 조회', node.id, 0, conn.spatialOnline);

      if (conn.spatialOnline) {
        querySpatialOpenApi(node.x, node.z, node.height)
          .then((info) => {
            if (inspectSeqRef.current === seq) setSpatialInfo(info);
          })
          .catch(() => {
            if (inspectSeqRef.current === seq) setSpatialInfo(null);
          });
      } else {
        setSpatialInfo(null);
      }

      if (conn.sqlLabOnline) {
        querySqlTuningHistory(node.id)
          .then((info) => {
            if (inspectSeqRef.current === seq) setSqlInfo(info);
          })
          .catch(() => {
            if (inspectSeqRef.current === seq) setSqlInfo(null);
          });
      } else {
        setSqlInfo(null);
      }
    },
    [conn.spatialOnline, conn.sqlLabOnline]
  );

  const handleConcurrentAck = async (mode: 'PESSIMISTIC' | 'OPTIMISTIC') => {
    if (!selected || !conn.sqlLabOnline) return;
    setAckBusy(true);
    try {
      const latestCount = await sendConcurrentAcks(selected.id, 8, mode);
      setSqlInfo((prev) => (prev ? { ...prev, ackCount: latestCount } : prev));
    } finally {
      setAckBusy(false);
    }
  };

  // Live zero-polling SSE subscription when spatial-openapi-sdk (:8080) is online
  useEffect(() => {
    if (!conn.spatialOnline || typeof EventSource === 'undefined') {
      setSseLive(false);
      return;
    }
    const es = new EventSource('http://localhost:8080/api/v1/stream/events');
    const onEvent = () => setSseEvents((c) => c + 1);
    es.onopen = () => setSseLive(true);
    es.onerror = () => setSseLive(false);
    es.addEventListener('HEARTBEAT', () => setSseLive(true));
    es.addEventListener('SYSTEM_READY', onEvent);
    es.addEventListener('SECURITY_ALERT', onEvent);
    es.addEventListener('CACHE_INVALIDATE', onEvent);
    es.addEventListener('RECONCILE_COMPLETED', onEvent);
    es.addEventListener('RECONCILE_HALTED', onEvent);
    es.onmessage = onEvent;
    return () => {
      es.close();
      setSseLive(false);
    };
  }, [conn.spatialOnline]);

  // 60-tick Incident Replay scrubber synchronization
  useEffect(() => {
    if (!replayMode) return;
    const summary = applyReplayTick(nodes, replayTick);
    setReplaySummary(summary);
    setRevision((r) => r + 1);
  }, [replayMode, replayTick, nodes]);

  useEffect(() => {
    if (!replayMode || !replayPlaying) return;
    const id = window.setInterval(() => {
      setReplayTick((t) => (t >= REPLAY_MAX_TICK ? 0 : t + 1));
    }, 240);
    return () => window.clearInterval(id);
  }, [replayMode, replayPlaying]);

  // Telemetry stream: uses dedicated Web Worker (Transferable TypedArrays) at >=2,500 nodes
  useEffect(() => {
    if (!streaming || replayMode) {
      setWorkerActive(false);
      return;
    }
    const batchSize = Math.max(12, Math.floor(nodes.length / 60));
    if (nodes.length >= 2500 && typeof Worker !== 'undefined') {
      try {
        const worker = new Worker(new URL('./telemetryWorker.ts', import.meta.url), { type: 'module' });
        setWorkerActive(true);
        worker.onmessage = (evt: MessageEvent<{ indices: Uint32Array; statuses: Uint8Array; temps: Float32Array; vibes: Float32Array }>) => {
          const { indices, statuses, temps, vibes } = evt.data;
          const now = new Date().toLocaleTimeString('ko-KR', { hour12: false });
          const newAlarms: AlarmEvent[] = [];
          for (let k = 0; k < indices.length; k++) {
            const idx = indices[k];
            const node = nodes[idx];
            if (!node) continue;
            const nextStatus = statuses[k] === 2 ? 'ALARM' : statuses[k] === 1 ? 'WARN' : 'NORMAL';
            node.temperature = temps[k];
            node.vibration = vibes[k];
            if (node.status !== nextStatus) {
              node.status = nextStatus;
              if (nextStatus !== 'NORMAL' && newAlarms.length < 6) {
                newAlarms.push({
                  eventId: `${node.id}-${Date.now()}-${k}`,
                  equipIndex: idx,
                  equipId: node.id,
                  bay: node.bay,
                  status: nextStatus,
                  temperature: node.temperature,
                  timestamp: now,
                });
              }
            }
          }
          setRevision((r) => r + 1);
          if (newAlarms.length > 0) {
            setAlarms((prev) => [...newAlarms, ...prev].slice(0, 30));
          }
        };
        const timer = window.setInterval(() => {
          worker.postMessage({ count: nodes.length, batchSize });
        }, 600);
        return () => {
          window.clearInterval(timer);
          worker.terminate();
          setWorkerActive(false);
        };
      } catch {
        setWorkerActive(false);
      }
    }

    setWorkerActive(false);
    const timer = window.setInterval(() => {
      const { changedIndices, newAlarms } = stepTelemetry(nodes, batchSize);
      if (changedIndices.length > 0) {
        setRevision((r) => r + 1);
      }
      if (newAlarms.length > 0) {
        setAlarms((prev) => [...newAlarms, ...prev].slice(0, 30));
      }
    }, 600);
    return () => window.clearInterval(timer);
  }, [streaming, replayMode, nodes]);

  const matchedSet = useMemo(() => {
    if (!spatialFilter || spatialFilter.ringLonLat.length < 4) return null;
    const set = new Set<number>();
    for (const n of nodes) {
      const [lon, lat] = gridToWgs84(n.x, n.z);
      if (isPointInPolygonRing(lon, lat, spatialFilter.ringLonLat)) {
        set.add(n.index);
      }
    }
    return set;
  }, [nodes, spatialFilter]);

  const counts = useMemo(() => {
    let warn = 0;
    let alarm = 0;
    let zoneBreaches = 0;
    let filteredAbnormal = 0;
    for (const n of nodes) {
      if (n.status === 'WARN') warn++;
      else if (n.status === 'ALARM') alarm++;

      if (n.status !== 'NORMAL') {
        const [lon, lat] = gridToWgs84(n.x, n.z);
        if (isPointInSafetyZones(lon, lat, safetyZones)) {
          zoneBreaches++;
        }
        if (matchedSet && matchedSet.has(n.index)) {
          filteredAbnormal++;
        }
      }
    }
    return {
      normal: nodes.length - warn - alarm,
      warn,
      alarm,
      zoneBreaches,
      filteredAbnormal,
    };
  }, [nodes, revision, safetyZones, matchedSet]);

  const selectedPrecision = useMemo(() => {
    const target = selected ?? nodes[Math.min(18, nodes.length - 1)];
    return computeLocalOriginPrecision(target.x, target.z, target.height);
  }, [selected, nodes]);

  const isSubsurfaceCrossActive =
    viewMode === 'SPLIT' && sectionLine?.label === PRESET_EXCAVATION_LINE.label;
  const isParallelTrenchActive =
    viewMode === 'SPLIT' && sectionLine?.label === PRESET_PARALLEL_TRENCH_LINE.label;
  const isSpatialFilterActive =
    viewMode === 'SPLIT' && !sectionLine && Boolean(spatialFilter);
  const render3DPaused = viewMode === '2D' || viewMode === 'MONITOR';
  const showReplayDock = replayMode && viewMode !== 'MONITOR';
  const showStartNudge = startNudgeReady && !startNudgeClosed && tourDone.length === 0 &&
    !replayMode && !selected && !showValveSim && viewMode !== 'MONITOR';

  return (
    <div className={showReplayDock ? 'layout layout-replay' : 'layout'}>
      {showReplayDock && (
        <IncidentReplayDock
          tick={replayTick}
          playing={replayPlaying}
          summary={replaySummary}
          onChangeTick={(nextTick) => {
            setReplayPlaying(false);
            setReplayTick(nextTick);
          }}
          onTogglePlay={() => {
            if (!replayPlaying) trackPortfolioAction('twin_replay_started');
            setReplayPlaying(!replayPlaying);
          }}
          onClose={() => {
            setReplayPlaying(false);
            setReplayMode(false);
          }}
        />
      )}
      <aside className="sidebar">
        <header className="brand-header">
          <div className="brand-top">
            <h1>Realtime 3D Digital Twin</h1>
            <span className="ver-pill">공개 데모</span>
          </div>
          <p className="sub">2D↔3D Sync · Unified Auth/PII Crypto · MVT · Replay</p>
          <div className="eco-cross-links" style={{ marginTop: 6, paddingTop: 6 }} aria-label="공통 포털 이동">
            <a href="https://duduri97.github.io/">포털 홈</a>
            <a href="https://duduri97.github.io/spatial-data-qa/?from=portfolio#crs-tools" target="_blank" rel="noreferrer">좌표변환 · 품질프로파일러 ↗</a>
            <a href="https://github.com/duduri97" target="_blank" rel="noreferrer">GitHub ↗</a>
          </div>
        </header>

        {showGuide && (
          <section className="card guide-card" aria-label="30초 인터랙티브 투어">
            <div className="row-between">
              <h2>30초 인터랙티브 미션 ({tourDone.length}/4){tourDone.length >= 4 ? ' 🎉 완료!' : ''}</h2>
              <button type="button" className="mini-btn ghost-btn" onClick={dismissGuide} aria-label="안내 닫기">
                닫기
              </button>
            </div>
            <div className="tour-steps">
              <button
                type="button"
                className={`tour-step-btn ${tourDone.includes('sync') ? 'done' : ''}`}
                onClick={() => {
                  setReplayMode(false);
                  setSectionLine(PRESET_EXCAVATION_LINE);
                  setShowSubsurface3D(true);
                  setViewMode((m) => (m === '3D' ? 'SPLIT' : '3D'));
                  markTourStep('sync');
                  trackPortfolioAction('twin_preset_selected', 'subsurface');
                }}
              >
                <span>{tourDone.includes('sync') ? '✓' : '1'}</span>
                <span>2D↔3D 동기화 · 지하관로 투시 전환</span>
              </button>
              <button
                type="button"
                className={`tour-step-btn ${tourDone.includes('replay') ? 'done' : ''}`}
                onClick={startReplayTour}
              >
                <span>{tourDone.includes('replay') ? '✓' : '2'}</span>
                <span>60틱 열·진동 사고 리플레이 재생</span>
              </button>
              <button
                type="button"
                className={`tour-step-btn ${tourDone.includes('auth') ? 'done' : ''}`}
                onClick={() => {
                  setReplayPlaying(false);
                  setViewMode('MONITOR');
                  setMonitorTab('AUTH');
                  markTourStep('auth');
                  trackPortfolioAction('twin_preset_selected', 'auth');
                }}
              >
                <span>{tourDone.includes('auth') ? '✓' : '3'}</span>
                <span>통합 인증 · AES-256-GCM IV 회전 체험</span>
              </button>
              <button
                type="button"
                className={`tour-step-btn ${tourDone.includes('valve') ? 'done' : ''}`}
                onClick={() => {
                  setShowValveSim(true);
                  markTourStep('valve');
                  trackPortfolioAction('twin_valve_simulated');
                }}
              >
                <span>{tourDone.includes('valve') ? '✓' : '4'}</span>
                <span>BFS 지하관망 사고 · 밸브 차단 시뮬레이션</span>
              </button>
            </div>
            <div className="eco-cross-links">
              <a href="https://duduri97.github.io/spatial-data-qa/?from=portfolio" target="_blank" rel="noreferrer">
                PostGIS QA 보정 ↗
              </a>
              <a
                href="https://github.com/duduri97/spatial-openapi-sdk/blob/main/docs/LOAD_TEST_REPORT.md"
                target="_blank"
                rel="noreferrer"
              >
                11k TPS 부하 리포트 ↗
              </a>
              <a href="https://github.com/duduri97" target="_blank" rel="noreferrer">
                GitHub ↗
              </a>
            </div>
          </section>
        )}

        <section className="card">
          <div className="row-between">
            <h2>4-Repo 생태계 연동 상태</h2>
            <button type="button" className="mini-btn ghost-btn" onClick={refreshConnections}>
              재연결 확인
            </button>
          </div>
          <div className="eco-list">
            <div className="eco-item">
              <span>spatial-openapi-sdk (:8080)</span>
              <strong className={conn.spatialOnline ? 'ok' : 'muted'}>
                {conn.spatialOnline ? 'CONNECTED' : STANDALONE_TEXT}
              </strong>
            </div>
            <div className="eco-item">
              <span>sql-tuning-lab (:8081)</span>
              <strong className={conn.sqlLabOnline ? 'ok' : 'muted'}>
                {conn.sqlLabOnline ? `CONNECTED (${conn.seededRows.toLocaleString()} rows)` : STANDALONE_TEXT}
              </strong>
            </div>
            <div className="eco-item">
              <span>spatial-data-qa 안전구역</span>
              <strong className="ok">{localizeSourceLabel(safetyZones.sourceLabel)}</strong>
            </div>
            <div className="eco-item">
              <span>SSE 무폴링 스트림</span>
              <strong className={sseLive ? 'ok' : 'muted'}>
                {sseLive ? `SSE LIVE (${sseEvents} evt)` : STANDALONE_TEXT}
              </strong>
            </div>
          </div>
        </section>

        <section className="card">
          <h2>렌더링 · 단면 절토 · RTC 정밀도</h2>
          <div className="kpi-grid">
            <div className="kpi">
              <span>FPS</span>
              <strong>{metrics.fps}</strong>
            </div>
            <div className="kpi">
              <span>Draw Calls</span>
              <strong className={metrics.drawCalls > 100 ? 'danger' : 'ok'}>
                {metrics.drawCalls.toLocaleString()}
              </strong>
            </div>
            <div className="kpi">
              <span>공간필터 매칭</span>
              <strong className="ok">
                {matchedSet ? `${matchedSet.size.toLocaleString()}대` : `${equipCount.toLocaleString()}대 (전체)`}
              </strong>
            </div>
            <div className="kpi">
              <span>안전구역 내 이상</span>
              <strong className={counts.zoneBreaches > 0 ? 'danger' : 'ok'}>
                {counts.zoneBreaches}대
              </strong>
            </div>
          </div>

          <div className="controls">
            <label>
              렌더링 방식
              <select
                value={useInstancing ? 'instanced' : 'standard'}
                onChange={(e) => setUseInstancing(e.target.value === 'instanced')}
              >
                <option value="instanced">InstancedMesh (1 Draw Call)</option>
                <option value="standard">Individual Mesh (N Draw Calls)</option>
              </select>
            </label>
            <label>
              좌표 정밀도 파이프라인 (Float32 Jitter 비교)
              <select
                aria-label="좌표 정밀도 파이프라인"
                value={precisionMode}
                onChange={(e) => setPrecisionMode(e.target.value as PrecisionMode)}
              >
                <option value="RTC_LOCAL_ORIGIN">RTC 로컬 원점 (lx, ly, lz · 오차 0.008mm)</option>
                <option value="DIRECT_FLOAT32_3857">투영좌표 Float32 직접 업로드 (최대 1,000mm 떨림)</option>
              </select>
            </label>
            <div className="rtc-callout">
              <div>
                <span>EPSG:3857 원좌표:</span>{' '}
                <code>{selectedPrecision.projectedX.toLocaleString()}, {selectedPrecision.projectedY.toLocaleString()}m</code>
              </div>
              <div>
                <span>RTC 오프셋 (lx, lz):</span>{' '}
                <code>{selectedPrecision.lx}m, {selectedPrecision.lz}m</code>{' '}
                <strong className={precisionMode === 'DIRECT_FLOAT32_3857' ? 'danger' : 'ok'}>
                  {precisionMode === 'DIRECT_FLOAT32_3857'
                    ? `(양자화 이탈 ${selectedPrecision.driftMm}mm)`
                    : '(무손실 정밀 정렬)'}
                </strong>
              </div>
            </div>
            <label>
              가상 설비 규모
              <select
                value={equipCount}
                onChange={(e) => setEquipCount(Number(e.target.value))}
              >
                <option value={400}>400대</option>
                <option value={1600}>1,600대</option>
                <option value={2500}>2,500대 (Web Worker)</option>
                <option value={10000}>10,000대 (Web Worker · 1 Draw Call)</option>
              </select>
            </label>
            <label>
              3D 단면 절토 (ClippingPlane X: {clippingX >= 60 ? '전체 표시' : `${clippingX}m`})
              <input
                type="range"
                min={-46}
                max={65}
                step={1}
                value={clippingX}
                onChange={(e) => setClippingX(Number(e.target.value))}
              />
            </label>
            <div className="ack-row">
              <button
                type="button"
                onClick={() =>
                  handleChangeSpatialFilter(spatialFilter ? null : PRESET_CORE_FILTER)
                }
              >
                {spatialFilter ? `공간필터 해제 (${matchedSet?.size ?? 0}대)` : '2D→3D 샘플 영역필터'}
              </button>
              <button
                type="button"
                onClick={() =>
                  handleChangeSectionLine(sectionLine ? null : PRESET_EXCAVATION_LINE)
                }
              >
                {sectionLine ? '지하단면 닫기' : '2D→3D 지하관로 단면'}
              </button>
            </div>
            <div className="ack-row">
              <button
                type="button"
                className="ghost-btn"
                onClick={() => setShowSubsurface3D((v) => !v)}
              >
                {showSubsurface3D ? '3D 지하관로 숨김' : '3D 지하관로 투시'}
              </button>
              <button type="button" className="ghost-btn" onClick={() => setStreaming((s) => !s)}>
                {streaming ? '스트림 일시정지' : '스트림 재개'}
              </button>
            </div>
          </div>
        </section>

        <section className="card">
          <h2>설비 상세 &amp; 크로스 서비스 데이터</h2>
          <div className="status-row">
            <span className="pill normal">정상 {counts.normal}</span>
            <span className="pill warn">주의 {counts.warn}</span>
            <span className="pill alarm">알람 {counts.alarm}</span>
            {matchedSet && (
              <span className="pill filter">필터 내 이상 {counts.filteredAbnormal}</span>
            )}
          </div>

          {selected ? (
            <div className="selected-box">
              <strong>{selected.id}</strong> ({selected.bay}) — {selected.status}
              <div>온도: {selected.temperature}°C · 진동: {selected.vibration} mm/s</div>
              <div>
                WGS84: {gridToWgs84(selected.x, selected.z).join(', ')} ·{' '}
                <strong>
                  {isPointInSafetyZones(...gridToWgs84(selected.x, selected.z), safetyZones)
                    ? '안전구역 내부'
                    : '일반 구역'}
                </strong>
              </div>

              {spatialInfo && (
                <div className="sub-box">
                  <strong>[spatial-openapi-sdk · OGC/RTC]</strong>
                  <div>EPSG:5179: {spatialInfo.utmkX}, {spatialInfo.utmkY}</div>
                  {spatialInfo.rtcLx !== undefined && (
                    <div>
                      서버 RTC: ({spatialInfo.rtcLx}m, {spatialInfo.rtcLz}m) · Float32 스텝 {spatialInfo.directFloat32WorstStepMm}mm → {spatialInfo.rtcFloat32WorstStepMm}mm
                    </div>
                  )}
                  <div>OpenAPI 누적 {spatialInfo.totalOpenApiRequests}회 (롤업 절감 {spatialInfo.rowReductionPercent}%)</div>
                </div>
              )}

              {sqlInfo && (
                <div className="sub-box">
                  <strong>[sql-tuning-lab · {sqlInfo.mappedAccountNo}]</strong>
                  <div>Full Scan {sqlInfo.beforeMs}ms → Index {sqlInfo.afterMs}ms ({sqlInfo.speedupFactor}x)</div>
                  <div>누적 알람 ACK: <strong>{sqlInfo.ackCount}회</strong></div>
                  <div className="ack-row">
                    <button type="button" disabled={ackBusy} onClick={() => handleConcurrentAck('PESSIMISTIC')}>
                      비관적 락 8건 동시 ACK
                    </button>
                    <button type="button" disabled={ackBusy} onClick={() => handleConcurrentAck('OPTIMISTIC')}>
                      낙관적 락 8건 동시 ACK
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <p className="hint">상단 원클릭 시나리오 칩을 눌러 지하단면·평행굴착·공간필터를 즉시 체험하거나, 2D/3D에서 설비를 클릭하세요.</p>
          )}
        </section>

        <section className="card alarm-panel">
          <h2>실시간 알람 피드 (클릭 시 포커싱)</h2>
          <ul className="alarm-list">
            {alarms.length === 0 && <li className="empty">수신된 알람 대기 중...</li>}
            {alarms.map((ev) => (
              <li
                key={ev.eventId}
                className={ev.status === 'ALARM' ? 'item-alarm' : 'item-warn'}
                onClick={() => inspectNodeAcrossEcosystem(nodes[ev.equipIndex])}
              >
                <div>
                  <strong>{ev.equipId}</strong> <span>({ev.bay})</span>
                </div>
                <div className="meta">
                  {ev.temperature}°C · {ev.timestamp}
                </div>
              </li>
            ))}
          </ul>
        </section>

        <section className="card" aria-label="3D 셰이더 및 시계열 VRAM 제어">
          <div className="row-between">
            <h2>3D 셰이더 · 시계열 VRAM</h2>
            <span className="muted" style={{ fontSize: 11 }}>
              {vramSnap.activeTilesetMb + vramSnap.inactiveCachedMb}/{vramSnap.budgetMb} MB
            </span>
          </div>
          <div className="tour-steps">
            <div style={{ display: 'flex', gap: 6 }}>
              <button
                type="button"
                className={`mini-btn ${shaderMode === 'STANDARD' ? '' : 'ghost-btn'}`}
                onClick={() => setShaderMode('STANDARD')}
              >
                표준 PBR
              </button>
              <button
                type="button"
                className={`mini-btn ${shaderMode === 'WHITE_MASSING' ? '' : 'ghost-btn'}`}
                onClick={() => setShaderMode('WHITE_MASSING')}
              >
                백색 셰이더 (dFdx/dFdy)
              </button>
            </div>
            {shaderMode === 'WHITE_MASSING' && (
              <label style={{ fontSize: 11, color: '#94a3b8' }}>
                투명도 u_alpha ({shaderAlpha.toFixed(2)})
                <input
                  type="range"
                  min={0.35}
                  max={1.0}
                  step={0.05}
                  value={shaderAlpha}
                  onChange={(e) => setShaderAlpha(Number(e.target.value))}
                  style={{ width: '100%' }}
                />
              </label>
            )}
            <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
              {([2022, 2024, 2026] as TimeseriesYear[]).map((yr) => (
                <button
                  key={yr}
                  type="button"
                  className={`mini-btn ${vramSnap.activeYear === yr ? '' : 'ghost-btn'}`}
                  onClick={() => handleSelectYear(yr)}
                >
                  {yr}년
                </button>
              ))}
              <span style={{ fontSize: 11, color: '#94a3b8' }}>Trim {vramSnap.trimmedTilesCount}</span>
            </div>
            <div style={{ fontSize: 11, color: '#94a3b8' }}>
              세대토큰 #{switchSeq} · 지형 Pre-Flight: {terrainPreflight.mode === 'FLAT_ELLIPSOID_FALLBACK' ? '404 안전 폴백' : 'DEM 활성'}
            </div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              <label className="mini-btn ghost-btn" style={{ cursor: 'pointer' }}>
                내 GeoJSON/CSV 3D 보기
                <input
                  type="file"
                  accept=".geojson,.json,.csv"
                  style={{ display: 'none' }}
                  onChange={(e) => void handleCustomFileChange(e.target.files?.[0] ?? null)}
                />
              </label>
              <button type="button" className="mini-btn ghost-btn" onClick={() => setCaptureSeq((s) => s + 1)}>
                PNG 캡처
              </button>
              <button
                type="button"
                className={showValveSim ? 'mini-btn active' : 'mini-btn ghost-btn'}
                onClick={() => {
                  setShowValveSim((v) => {
                    const next = !v;
                    if (next) {
                      markTourStep('valve');
                      trackPortfolioAction('twin_valve_simulated');
                    }
                    return next;
                  });
                }}
              >
                관망 밸브 차단 시뮬레이터
              </button>
              <button
                type="button"
                className="mini-btn ghost-btn"
                onClick={() => {
                  const rep = evaluateSevenUtilityClearances(excavationDepth);
                  const blob = new Blob([JSON.stringify(rep, null, 2)], { type: 'application/json' });
                  const url = URL.createObjectURL(blob);
                  const a = document.createElement('a');
                  a.href = url;
                  a.download = `utility-7class-clearance-${excavationDepth.toFixed(2)}m.json`;
                  a.click();
                  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
                }}
              >
                7대 관종 안전리포트
              </button>
              <button
                type="button"
                className="mini-btn ghost-btn"
                onClick={() => {
                  const label = `${vramSnap.activeYear}·${shaderMode === 'WHITE_MASSING' ? '백색' : 'PBR'} (${bookmarks.length + 1})`;
                  setBookmarks((prev) =>
                    saveBookmark(prev, {
                      label,
                      viewMode,
                      shaderMode,
                      shaderAlpha,
                      timeseriesYear: vramSnap.activeYear,
                      lon: sharedCamera.lon,
                      lat: sharedCamera.lat,
                      resolutionMpp: sharedCamera.resolutionMpp,
                      rotationRad: sharedCamera.rotationRad,
                    })
                  );
                }}
              >
                시점 북마크 저장 ({bookmarks.length}/5)
              </button>
              {customNodes && (
                <button
                  type="button"
                  className="mini-btn ghost-btn"
                  onClick={() => {
                    setCustomNodes(null);
                    setCustomUploadLabel(null);
                  }}
                >
                  샘플 복원
                </button>
              )}
            </div>
            {bookmarks.length > 0 && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                {bookmarks.map((bm) => (
                  <span key={bm.id} style={{ display: 'inline-flex', gap: 2 }}>
                    <button
                      type="button"
                      className="mini-btn ghost-btn"
                      onClick={() => {
                        handleSwitchViewMode(bm.viewMode);
                        setShaderMode(bm.shaderMode);
                        setShaderAlpha(bm.shaderAlpha);
                        handleSelectYear(bm.timeseriesYear);
                        setSharedCamera((prev) => ({
                          ...prev,
                          lon: bm.lon,
                          lat: bm.lat,
                          resolutionMpp: bm.resolutionMpp,
                          rotationRad: bm.rotationRad,
                          source: 'INIT',
                          version: prev.version + 1,
                        }));
                      }}
                    >
                      {bm.label}
                    </button>
                    <button
                      type="button"
                      className="mini-btn ghost-btn"
                      aria-label={`${bm.label} 삭제`}
                      onClick={() => setBookmarks((prev) => removeBookmark(prev, bm.id))}
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
            )}
            {customUploadLabel && <div style={{ fontSize: 11, color: '#38bdf8' }}>{customUploadLabel}</div>}
            {showValveSim && <ValveIsolationPanel onClose={() => setShowValveSim(false)} />}
          </div>
        </section>
      </aside>

      <main className="viewport">
        {showStartNudge && (
          <div className="start-nudge" role="region" aria-label="데모 시작 안내">
            <button type="button" className="start-nudge-btn" onClick={startReplayTour}>
              ▶ 사고 리플레이 재생
            </button>
            <span className="start-nudge-hint">열·진동 이상이 퍼지는 60틱을 재생합니다</span>
            <button
              type="button"
              className="start-nudge-close"
              onClick={() => setStartNudgeClosed(true)}
              aria-label="시작 안내 닫기"
            >
              ×
            </button>
          </div>
        )}
        <div className="view-mode-bar">
          <div className="mode-tabs" role="tablist" aria-label="뷰포트 전환">
            <button
              type="button"
              className={viewMode === 'SPLIT' ? 'mode-btn active' : 'mode-btn'}
              onClick={() => {
                handleSwitchViewMode('SPLIT');
                emitUserBeacon('PAGE_VIEW', '2D·3D 분할 관제 화면', 'SPLIT_VIEW', 0, conn.spatialOnline);
              }}
            >
              2D WMS · 3D 트윈 분할
            </button>
            <button
              type="button"
              className={viewMode === '3D' ? 'mode-btn active' : 'mode-btn'}
              onClick={() => {
                handleSwitchViewMode('3D');
                emitUserBeacon('PAGE_VIEW', '3D 디지털 트윈 화면', '3D_TWIN', 0, conn.spatialOnline);
              }}
            >
              3D 디지털 트윈
            </button>
            <button
              type="button"
              className={viewMode === '2D' ? 'mode-btn active' : 'mode-btn'}
              onClick={() => {
                handleSwitchViewMode('2D');
                emitUserBeacon('PAGE_VIEW', '2D WMS 이미지 지도 화면', 'WMS_MAP', 0, conn.spatialOnline);
              }}
            >
              2D 이미지 지도 (WMS)
            </button>
            <button
              type="button"
              className={viewMode === 'MONITOR' ? 'mode-btn active' : 'mode-btn'}
              onClick={() => {
                handleSwitchViewMode('MONITOR');
                emitUserBeacon('PAGE_VIEW', '사용자·API 로그 모니터링 콘솔', 'LOG_MONITOR', 0, conn.spatialOnline);
              }}
            >
              사용자·API 로그 모니터
            </button>
          </div>

          <div className="showcase-strip" aria-label="핵심 시나리오 딥링크 프리셋">
            <span className="showcase-label">추천 시나리오</span>
            <button
              type="button"
              className={`preset-chip ${isSubsurfaceCrossActive ? 'active-chip' : ''}`}
              onClick={() => applyPresetScenario('subsurface')}
            >
              지하관로 단면
            </button>
            <button
              type="button"
              className={`preset-chip ${isSpatialFilterActive ? 'active-chip' : ''}`}
              onClick={() => applyPresetScenario('filter')}
            >
              2D→3D 공간필터
            </button>
            <button
              type="button"
              className={`preset-chip ${replayMode ? 'active-chip' : ''}`}
              onClick={() => applyPresetScenario('replay')}
            >
              사고 리플레이
            </button>
            <details className="more-menu">
              <summary>더보기</summary>
              <div className="more-menu-list" onClick={(e) => e.currentTarget.closest('details')?.removeAttribute('open')}>
                <button
                  type="button"
                  className={`preset-chip ${isParallelTrenchActive ? 'active-chip' : ''}`}
                  onClick={() => applyPresetScenario('parallel')}
                >
                  평행굴착 판정(denom=0)
                </button>
                <button
                  type="button"
                  className={`preset-chip ${viewMode === 'MONITOR' ? 'active-chip' : ''}`}
                  onClick={() => applyPresetScenario('monitor')}
                >
                  로그 관제(75% 프루닝)
                </button>
                <button
                  type="button"
                  className={cameraSyncEnabled ? 'preset-chip active-chip' : 'preset-chip'}
                  onClick={() => setCameraSyncEnabled((v) => !v)}
                  title="2D 지도와 3D 카메라의 중심 좌표·줌·방위각을 양방향으로 실시간 동기화합니다"
                >
                  {cameraSyncEnabled ? '2D↔3D 시점 동기화 켜짐' : '2D↔3D 시점 동기화 꺼짐'}
                </button>
              </div>
            </details>
            <button
              type="button"
              className={copiedLink ? 'permalink-btn copied' : 'permalink-btn'}
              onClick={copyCurrentPermalink}
            >
              {copiedLink ? '✓ 뷰 링크 복사됨' : '🔗 현재 뷰 링크 복사'}
            </button>
          </div>
        </div>

        {viewMode === 'MONITOR' ? (
          <ActivityMonitorPanel
            spatialOnline={conn.spatialOnline}
            sqlLabOnline={conn.sqlLabOnline}
            initialTab={monitorTab}
          />
        ) : (
          <>
            <div className={`stage stage-${viewMode.toLowerCase()}`}>
              {(viewMode === '2D' || viewMode === 'SPLIT') && (
                <div className="pane">
                  <Map2DPanel
                    nodes={nodes}
                    revision={revision}
                    selected={selected}
                    spatialOnline={conn.spatialOnline}
                    safetyZones={safetyZones}
                    showSafetyZones={showSafetyZones}
                    spatialFilter={spatialFilter}
                    matchedSet={matchedSet}
                    sectionLine={sectionLine}
                    sectionReport={sectionReport}
                    trenchHalfWidth={trenchHalfWidth}
                    showSubsurface3D={showSubsurface3D}
                    sharedCamera={sharedCamera}
                    cameraSyncEnabled={cameraSyncEnabled}
                    onCameraChange2D={handleCameraFrom2D}
                    onToggleSafetyZones={setShowSafetyZones}
                    onRefreshSafetyZones={() => syncSafetyZones(conn.spatialOnline)}
                    onChangeSpatialFilter={handleChangeSpatialFilter}
                    onChangeSectionLine={handleChangeSectionLine}
                    onSelectNode={inspectNodeAcrossEcosystem}
                  />
                </div>
              )}
              {(viewMode === '3D' || viewMode === 'SPLIT') && (
                <div className="pane">
                  <div className="pane-floating-badge">
                    Three.js InstancedMesh · {equipCount.toLocaleString()}대 · {workerActive ? 'Web Worker · ' : ''}{metrics.fps} FPS · {metrics.drawCalls} Draw Call ·{' '}
                    {precisionMode === 'RTC_LOCAL_ORIGIN' ? 'RTC 0.008mm' : 'Float32 Jitter'}
                  </div>
                  <div className="twin-legend" aria-label="3D 설비 색 범례">
                    <span><i className="legend-normal" />정상</span>
                    <span><i className="legend-warn" />주의</span>
                    <span><i className="legend-alarm" />경보</span>
                  </div>
                  <div className="twin-compass-hud">
                    <button
                      type="button"
                      className="compass-btn"
                      onClick={handleResetNorth}
                      title="북향(N 0°) 및 기본 시점(-45°)으로 정렬 (현재 위치 유지)"
                      aria-label="북향 및 기본 시점으로 정렬"
                    >
                      <span
                        className="compass-needle"
                        style={{ transform: `rotate(${-sharedCamera.rotationRad}rad)` }}
                      >
                        N
                      </span>
                    </button>
                    <div className="scale-bar-hud" aria-label="3D 지면 축척">
                      <span>{formatScaleBar(sharedCamera.resolutionMpp).label}</span>
                      <div
                        className="scale-bar-line"
                        style={{ width: `${formatScaleBar(sharedCamera.resolutionMpp).widthPx}px` }}
                      />
                    </div>
                    <div style={{ display: 'flex', gap: 4 }}>
                      <button
                        type="button"
                        className="mini-btn"
                        aria-label="Ray Dolly 줌 인"
                        onClick={() => setDollyCommand((d) => ({ seq: (d?.seq ?? 0) + 1, factor: 0.8 }))}
                      >
                        +
                      </button>
                      <button
                        type="button"
                        className="mini-btn"
                        aria-label="Ray Dolly 줌 아웃"
                        onClick={() => setDollyCommand((d) => ({ seq: (d?.seq ?? 0) + 1, factor: 1.25 }))}
                      >
                        -
                      </button>
                    </div>
                  </div>
                  <TwinCanvas
                    nodes={nodes}
                    useInstancing={useInstancing}
                    revision={revision}
                    focusIndex={focusIndex}
                    safetyZones={safetyZones}
                    showSafetyZones={showSafetyZones}
                    spatialFilter={spatialFilter}
                    matchedSet={matchedSet}
                    sectionLine={sectionLine}
                    sectionReport={sectionReport}
                    trenchHalfWidth={trenchHalfWidth}
                    showSubsurface3D={showSubsurface3D}
                    precisionMode={precisionMode}
                    clippingX={clippingX}
                    sharedCamera={sharedCamera}
                    cameraSyncEnabled={cameraSyncEnabled}
                    shaderMode={shaderMode}
                    shaderAlpha={shaderAlpha}
                    timeseriesScale={vramSnap.heightMultiplier}
                    paused={render3DPaused}
                    dollyCommand={dollyCommand}
                    captureSeq={captureSeq}
                    onCameraChange3D={handleCameraFrom3D}
                    onSelectNode={inspectNodeAcrossEcosystem}
                    onMetrics={setMetrics}
                  />
                </div>
              )}
            </div>
            {sectionLine && sectionReport && (
              <SubsurfaceSectionPanel
                sectionLine={sectionLine}
                report={sectionReport}
                excavationDepth={excavationDepth}
                trenchHalfWidth={trenchHalfWidth}
                showSubsurface3D={showSubsurface3D}
                onChangeExcavationDepth={setExcavationDepth}
                onChangeTrenchHalfWidth={setTrenchHalfWidth}
                onSelectPresetLine={handleChangeSectionLine}
                onToggleSubsurface3D={setShowSubsurface3D}
                onClose={() => handleChangeSectionLine(null)}
              />
            )}
          </>
        )}
      </main>
    </div>
  );
}

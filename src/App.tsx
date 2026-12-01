import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { TwinCanvas, type RenderMetrics } from './TwinCanvas';
import { Map2DPanel } from './Map2DPanel';
import { ActivityMonitorPanel } from './ActivityMonitorPanel';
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
  PRESET_EXCAVATION_LINE,
  computeLocalCrossSection,
  resolveCrossSection,
  type CrossSectionReport,
  type SectionLine,
} from './subsurfaceSection';
import { SubsurfaceSectionPanel } from './SubsurfaceSectionPanel';

export default function App() {
  const [equipCount, setEquipCount] = useState(1600);
  const [viewMode, setViewMode] = useState<'3D' | '2D' | 'SPLIT' | 'MONITOR'>('SPLIT');
  const [useInstancing, setUseInstancing] = useState(true);
  const [streaming, setStreaming] = useState(true);
  const [clippingX, setClippingX] = useState(65);
  const [precisionMode, setPrecisionMode] = useState<PrecisionMode>('RTC_LOCAL_ORIGIN');
  const [showSafetyZones, setShowSafetyZones] = useState(true);
  const [safetyZones, setSafetyZones] = useState<SafetyZoneSnapshot>(sampleSnapshot);
  const [spatialFilter, setSpatialFilter] = useState<SpatialFilterPolygon | null>(null);
  const [sectionLine, setSectionLine] = useState<SectionLine | null>(null);
  const [excavationDepth, setExcavationDepth] = useState(1.85);
  const [showSubsurface3D, setShowSubsurface3D] = useState(false);
  const [sectionReport, setSectionReport] = useState<CrossSectionReport | null>(null);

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

  const nodes = useMemo(() => createEquipmentGrid(equipCount), [equipCount]);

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

  useEffect(() => {
    if (!sectionLine) {
      setSectionReport(null);
      return;
    }
    // Instant synchronous 60fps local EPSG:5186 update while slider moves
    setSectionReport((prev) =>
      computeLocalCrossSection(
        sectionLine,
        excavationDepth,
        undefined,
        prev?.sourceLabel ?? (conn.spatialOnline ? 'OPENAPI :8080 (EPSG:5186)' : 'STANDALONE EPSG:5186')
      )
    );
    if (!conn.spatialOnline) {
      return;
    }
    const abortCtrl = new AbortController();
    const timer = window.setTimeout(() => {
      resolveCrossSection(sectionLine, excavationDepth, true, abortCtrl.signal).then((rep) => {
        if (!abortCtrl.signal.aborted) {
          setSectionReport(rep);
        }
      });
    }, 180);
    return () => {
      window.clearTimeout(timer);
      abortCtrl.abort();
    };
  }, [sectionLine, excavationDepth, conn.spatialOnline]);

  const inspectNodeAcrossEcosystem = useCallback(
    async (node: EquipmentNode) => {
      const seq = ++inspectSeqRef.current;
      setSelected(node);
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

  useEffect(() => {
    if (!streaming) return;
    const timer = window.setInterval(() => {
      const { changedIndices, newAlarms } = stepTelemetry(nodes, Math.max(12, Math.floor(nodes.length / 60)));
      if (changedIndices.length > 0) {
        setRevision((r) => r + 1);
      }
      if (newAlarms.length > 0) {
        setAlarms((prev) => [...newAlarms, ...prev].slice(0, 30));
      }
    }, 600);
    return () => window.clearInterval(timer);
  }, [streaming, nodes]);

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

  return (
    <div className="layout">
      <aside className="sidebar">
        <header>
          <h1>Realtime 3D Digital Twin</h1>
          <p className="sub">4-Repo v1.5 · Subsurface 2D/3D Section &amp; RTC Precision</p>
        </header>

        <section className="card">
          <div className="row-between">
            <h2>4-Repo 생태계 연동 상태</h2>
            <button type="button" className="mini-btn" onClick={refreshConnections}>재연결 확인</button>
          </div>
          <div className="eco-list">
            <div className="eco-item">
              <span>spatial-openapi-sdk (:8080)</span>
              <strong className={conn.spatialOnline ? 'ok' : 'muted'}>
                {conn.spatialOnline ? 'CONNECTED' : 'STANDALONE'}
              </strong>
            </div>
            <div className="eco-item">
              <span>sql-tuning-lab (:8081)</span>
              <strong className={conn.sqlLabOnline ? 'ok' : 'muted'}>
                {conn.sqlLabOnline ? `CONNECTED (${conn.seededRows.toLocaleString()} rows)` : 'STANDALONE'}
              </strong>
            </div>
            <div className="eco-item">
              <span>spatial-data-qa 안전구역</span>
              <strong className="ok">{safetyZones.sourceLabel}</strong>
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
                <option value={2500}>2,500대</option>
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
                onClick={() => setShowSubsurface3D((v) => !v)}
              >
                {showSubsurface3D ? '3D 지하관로 숨김' : '3D 지하관로 투시'}
              </button>
              <button type="button" onClick={() => setStreaming((s) => !s)}>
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
            <p className="hint">2D 지도에서 다각형·반경을 그려 3D 설비를 공간 필터링하거나, 개별 설비를 클릭해 정밀 좌표를 조회하세요.</p>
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
      </aside>

      <main className="viewport">
        <div className="view-mode-bar">
          <button
            type="button"
            className={viewMode === 'SPLIT' ? 'mode-btn active' : 'mode-btn'}
            onClick={() => {
              setViewMode('SPLIT');
              emitUserBeacon('PAGE_VIEW', '2D·3D 분할 관제 화면', 'SPLIT_VIEW', 0, conn.spatialOnline);
            }}
          >
            2D WMS · 3D 트윈 분할 연동
          </button>
          <button
            type="button"
            className={viewMode === '3D' ? 'mode-btn active' : 'mode-btn'}
            onClick={() => {
              setViewMode('3D');
              emitUserBeacon('PAGE_VIEW', '3D 디지털 트윈 화면', '3D_TWIN', 0, conn.spatialOnline);
            }}
          >
            3D 디지털 트윈 (Three.js)
          </button>
          <button
            type="button"
            className={viewMode === '2D' ? 'mode-btn active' : 'mode-btn'}
            onClick={() => {
              setViewMode('2D');
              emitUserBeacon('PAGE_VIEW', '2D WMS 이미지 지도 화면', 'WMS_MAP', 0, conn.spatialOnline);
            }}
          >
            2D 이미지 지도 (OpenLayers · GeoServer WMS)
          </button>
          <button
            type="button"
            className={viewMode === 'MONITOR' ? 'mode-btn active' : 'mode-btn'}
            onClick={() => {
              setViewMode('MONITOR');
              emitUserBeacon('PAGE_VIEW', '사용자·API 로그 모니터링 콘솔', 'LOG_MONITOR', 0, conn.spatialOnline);
            }}
          >
            사용자·API 로그 모니터
          </button>
        </div>

        {viewMode === 'MONITOR' ? (
          <ActivityMonitorPanel
            spatialOnline={conn.spatialOnline}
            sqlLabOnline={conn.sqlLabOnline}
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
                    showSubsurface3D={showSubsurface3D}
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
                    showSubsurface3D={showSubsurface3D}
                    precisionMode={precisionMode}
                    clippingX={clippingX}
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
                showSubsurface3D={showSubsurface3D}
                onChangeExcavationDepth={setExcavationDepth}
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

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  emitUserBeacon,
  exportForensicEventsCsv,
  fetchMonitorDashboard,
  runArchivePruningSimulation,
  type MonitorDashboardData,
  type PruningReportData,
} from './ecosystemClient';

interface ActivityMonitorPanelProps {
  spatialOnline: boolean;
  sqlLabOnline: boolean;
}

type MonitorTab = 'SUMMARY' | 'HISTORY' | 'ARCHIVE';

export function ActivityMonitorPanel({ spatialOnline, sqlLabOnline }: ActivityMonitorPanelProps) {
  const [activeTab, setActiveTab] = useState<MonitorTab>('SUMMARY');
  const [channelFilter, setChannelFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [keyword, setKeyword] = useState('');
  const [autoRefresh, setAutoRefresh] = useState(false);
  const [data, setData] = useState<MonitorDashboardData | null>(null);

  const [simRows, setSimRows] = useState(20000);
  const [pruneReport, setPruneReport] = useState<PruningReportData | null>(null);
  const [simBusy, setSimBusy] = useState(false);

  // Monotonic sequence guard against out-of-order async responses
  const requestSeqRef = useRef(0);

  const loadDashboard = useCallback(async () => {
    const seq = ++requestSeqRef.current;
    const res = await fetchMonitorDashboard(
      { channel: channelFilter, status: statusFilter, keyword },
      spatialOnline
    );
    if (seq === requestSeqRef.current) {
      setData(res);
    }
  }, [channelFilter, statusFilter, keyword, spatialOnline]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  useEffect(() => {
    if (!autoRefresh) return;
    const timer = window.setInterval(loadDashboard, 6000);
    return () => window.clearInterval(timer);
  }, [autoRefresh, loadDashboard]);

  const handleRunPruning = async () => {
    setSimBusy(true);
    try {
      const rep = await runArchivePruningSimulation(simRows, sqlLabOnline);
      setPruneReport(rep);
    } finally {
      setSimBusy(false);
    }
  };

  const handleExportCsv = () => {
    if (!data) return;
    emitUserBeacon('EXPORT', '활동 로그 CSV 내보내기', 'AUDIT_CSV', 0, spatialOnline);
    exportForensicEventsCsv(data.recentEvents);
  };

  const maxHour = Math.max(1, ...(data?.hourlyHistogram.map((b) => b.count) || [1]));
  const maxOp = Math.max(1, ...(data?.topOperations.map((b) => b.count) || [1]));
  const maxTarget = Math.max(1, ...(data?.topSpatialTargets.map((b) => b.count) || [1]));

  return (
    <div className="monitor-root">
      <div className="monitor-header">
        <div role="tablist" aria-label="로그 모니터링 뷰 탭" className="monitor-tabs">
          <button
            type="button"
            id="mon-tab-summary"
            role="tab"
            aria-controls="mon-panel-summary"
            aria-selected={activeTab === 'SUMMARY'}
            className={activeTab === 'SUMMARY' ? 'mon-tab active' : 'mon-tab'}
            onClick={() => setActiveTab('SUMMARY')}
          >
            1. 활동·공간 레이어 요약
          </button>
          <button
            type="button"
            id="mon-tab-history"
            role="tab"
            aria-controls="mon-panel-history"
            aria-selected={activeTab === 'HISTORY'}
            className={activeTab === 'HISTORY' ? 'mon-tab active' : 'mon-tab'}
            onClick={() => setActiveTab('HISTORY')}
          >
            2. OpenAPI · 보안차단 이력 ({data?.recentEvents.length ?? 0})
          </button>
          <button
            type="button"
            id="mon-tab-archive"
            role="tab"
            aria-controls="mon-panel-archive"
            aria-selected={activeTab === 'ARCHIVE'}
            className={activeTab === 'ARCHIVE' ? 'mon-tab active' : 'mon-tab'}
            onClick={() => setActiveTab('ARCHIVE')}
          >
            3. 75% 프루닝 아카이버 &amp; 에러 클러스터
          </button>
        </div>

        <div className="monitor-actions">
          <span className={data?.liveSource ? 'source-badge live' : 'source-badge sim'}>
            {data?.liveSource ? 'LIVE (:8080 연동)' : 'STANDALONE 시뮬레이션'}
          </span>
          <label className="chk">
            <input
              type="checkbox"
              checked={autoRefresh}
              onChange={(e) => setAutoRefresh(e.target.checked)}
            />
            6초 자동 갱신
          </label>
          <button type="button" className="mini-btn" onClick={loadDashboard}>새로고침</button>
        </div>
      </div>

      {data && (
        <section aria-label="핵심 운영 지표" className="mon-kpi-strip">
          <div className="mon-kpi">
            <span>총 수집 이벤트 (롤업 보존)</span>
            <strong>{data.totalRawEvents.toLocaleString()}건</strong>
          </div>
          <div className="mon-kpi">
            <span>포렌식 상세 보존 행</span>
            <strong>{data.retainedForensicEvents.toLocaleString()}건</strong>
          </div>
          <div className="mon-kpi">
            <span>상세 로그 프루닝 절감률</span>
            <strong className="ok">{data.detailPrunePercent}% 절감</strong>
          </div>
          <div className="mon-kpi">
            <span>고유 사용자 · 평균 체류</span>
            <strong>{data.uniqueActors}명 · {data.avgDwellSeconds}s</strong>
          </div>
          <div className="mon-kpi">
            <span>인증·쿼터 보안 차단 (4xx/5xx)</span>
            <strong className="danger">{data.securityBlockCount}건</strong>
          </div>
        </section>
      )}

      {activeTab === 'SUMMARY' && data && (
        <div id="mon-panel-summary" role="tabpanel" aria-labelledby="mon-tab-summary" className="mon-grid">
          <section className="mon-card span-2">
            <h3>24시간 활동·API 호출 추이 (0시~23시 버킷)</h3>
            <div className="hour-chart" role="img" aria-label="24시간 시간대별 호출 히스토그램">
              {data.hourlyHistogram.map((b) => (
                <div key={b.label} className="hour-col" title={`${b.label}: ${b.count}건`}>
                  <div
                    className="hour-bar"
                    style={{ height: `${Math.max(4, Math.round((b.count / maxHour) * 110))}px` }}
                  />
                  <span>{b.label.replace('시', '')}</span>
                </div>
              ))}
            </div>
          </section>

          <section className="mon-card">
            <h3>상위 호출 기능 (전체 집계 + 기타 버킷)</h3>
            <ul className="rank-list">
              {data.topOperations.map((item) => (
                <li key={item.label}>
                  <div className="rank-label">
                    <span>{item.label}</span>
                    <strong>{item.count.toLocaleString()}</strong>
                  </div>
                  <div className="rank-track">
                    <div
                      className="rank-fill"
                      style={{ width: `${Math.round((item.count / maxOp) * 100)}%` }}
                    />
                  </div>
                </li>
              ))}
            </ul>
          </section>

          <section className="mon-card">
            <h3>상위 공간 레이어·설비 타깃 &amp; 상태 분포</h3>
            <div className="status-chips">
              {data.statusDistribution.map((s) => (
                <span key={s.label} className="stat-chip">
                  {s.label}: <strong>{s.count.toLocaleString()}</strong>
                </span>
              ))}
            </div>
            <ul className="rank-list">
              {data.topSpatialTargets.map((item) => (
                <li key={item.label}>
                  <div className="rank-label">
                    <span>{item.label}</span>
                    <strong>{item.count.toLocaleString()}</strong>
                  </div>
                  <div className="rank-track">
                    <div
                      className="rank-fill alt"
                      style={{ width: `${Math.round((item.count / maxTarget) * 100)}%` }}
                    />
                  </div>
                </li>
              ))}
            </ul>
          </section>
        </div>
      )}

      {activeTab === 'HISTORY' && data && (
        <section id="mon-panel-history" role="tabpanel" aria-labelledby="mon-tab-history" className="mon-card history-card">
          <div className="filter-bar">
            <select
              aria-label="채널 필터"
              value={channelFilter}
              onChange={(e) => setChannelFilter(e.target.value)}
            >
              <option value="ALL">채널: 전체</option>
              <option value="OPENAPI">OPENAPI (외부 API)</option>
              <option value="WEB_VIEWER">WEB_VIEWER (2D·3D 관제)</option>
            </select>

            <select
              aria-label="HTTP 상태 필터"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              <option value="ALL">상태: 전체</option>
              <option value="2XX">2xx 정상</option>
              <option value="4XX">4xx 인증·쿼터 차단 (401/403/429)</option>
              <option value="5XX">5xx 서버 오류</option>
            </select>

            <input
              aria-label="로그 키워드 검색"
              placeholder="기능명, 경로, 레이어, Request ID 검색..."
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
            />

            <button type="button" className="mini-btn" onClick={handleExportCsv}>
              CSV 내보내기 (수식인젝션 방어)
            </button>
          </div>

          <div className="table-scroll">
            <table className="mon-table">
              <thead>
                <tr>
                  <th scope="col">시각</th>
                  <th scope="col">X-Request-Id</th>
                  <th scope="col">채널</th>
                  <th scope="col">호출 주체</th>
                  <th scope="col">해석된 기능명 (Path Catalog)</th>
                  <th scope="col">타깃</th>
                  <th scope="col">상태</th>
                  <th scope="col">소요/체류</th>
                </tr>
              </thead>
              <tbody>
                {data.recentEvents.length === 0 && (
                  <tr>
                    <td colSpan={8} className="hint">조건에 일치하는 로그가 없습니다.</td>
                  </tr>
                )}
                {data.recentEvents.map((ev, idx) => (
                  <tr key={`${ev.requestId}-${ev.timestamp}-${idx}`}>
                    <td>{new Date(ev.timestamp).toLocaleTimeString('ko-KR', { hour12: false })}</td>
                    <td className="mono">{ev.requestId}</td>
                    <td>{ev.channel}</td>
                    <td>{ev.actor}</td>
                    <td>
                      <strong>{ev.operationName}</strong>
                      <div className="sub-path">{ev.httpMethod} {ev.path}</div>
                    </td>
                    <td>{ev.targetId}</td>
                    <td>
                      <span className={ev.httpStatus >= 400 ? 'badge-err' : 'badge-ok'}>
                        {ev.httpStatus}
                      </span>
                    </td>
                    <td>{ev.durationMs.toLocaleString()} ms</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {activeTab === 'ARCHIVE' && data && (
        <div id="mon-panel-archive" role="tabpanel" aria-labelledby="mon-tab-archive" className="mon-grid">
          <section className="mon-card">
            <h3>단일 트랜잭션 적재 → 다차원 롤업 → 75% 프루닝 실험 (:8081)</h3>
            <p className="hint">
              하루치 전체 로그를 다차원 요약 테이블(`TOTAL·HOUR·ENDPOINT·LAYER`)로 100% 선집계한 뒤,
              반복 타일·폴링 조회 상세 행(~75%)만 단일 트랜잭션 내에서 삭제해 포렌식 정합성과 용량을 동시에 확보합니다.
            </p>
            <div className="archive-controls">
              <select
                aria-label="시뮬레이션 원본 적재 건수"
                value={simRows}
                onChange={(e) => setSimRows(Number(e.target.value))}
              >
                <option value={10000}>일일 원본 10,000건</option>
                <option value={20000}>일일 원본 20,000건</option>
                <option value={50000}>일일 원본 50,000건</option>
              </select>
              <button type="button" disabled={simBusy} onClick={handleRunPruning}>
                {simBusy ? '아카이브·프루닝 실행 중...' : '적재 → 롤업 → 프루닝 실행'}
              </button>
            </div>

            {pruneReport && (
              <div className="prune-result">
                <div>대상 일자: <strong>{pruneReport.archiveDate}</strong> ({pruneReport.liveSource ? 'LIVE :8081 DB 트랜잭션' : 'Standalone 시뮬레이션'})</div>
                <div>원본 적재: <strong>{pruneReport.rawInsertedRows.toLocaleString()}행</strong> → 롤업 총계 보존: <strong>{pruneReport.rolledUpTotalCount.toLocaleString()}건</strong> ({pruneReport.summaryRollupSlices}개 슬라이스)</div>
                <div>노이즈 삭제: <strong className="ok">-{pruneReport.prunedNoiseRows.toLocaleString()}행 ({pruneReport.detailReductionPercent}% 감소)</strong> · 포렌식 보존: <strong>{pruneReport.retainedForensicRows.toLocaleString()}행</strong> ({pruneReport.elapsedMs}ms)</div>
              </div>
            )}
          </section>

          <section className="mon-card">
            <h3>24h 에러 시그니처 클러스터링 (PII · API Key 자동 마스킹)</h3>
            <p className="hint">
              이메일(`***@***`), 인증키(`[REDACTED_CREDENTIAL]`), 숫자·메모리 주소를 정규화해 동일 원인의 에러를 자동 그룹화합니다.
            </p>
            <ul className="cluster-list">
              {data.errorClusters.map((c) => (
                <li key={c.signature}>
                  <div className="mono">{c.signature}</div>
                  <span className="badge-err">{c.count}회</span>
                </li>
              ))}
            </ul>
          </section>
        </div>
      )}
    </div>
  );
}

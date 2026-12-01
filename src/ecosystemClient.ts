export type PrecisionMode = 'RTC_LOCAL_ORIGIN' | 'DIRECT_FLOAT32_3857';

export interface LocalOriginPrecision {
  projectedX: number;
  projectedY: number;
  lx: number;
  ly: number;
  lz: number;
  quantizedX: number;
  quantizedZ: number;
  driftMm: number;
  directWorstStepMm: number;
  rtcWorstStepMm: number;
}

export interface SpatialNodeInfo {
  wgs84: [number, number];
  utmkX: number;
  utmkY: number;
  rtcLx?: number;
  rtcLz?: number;
  directFloat32WorstStepMm?: number;
  rtcFloat32WorstStepMm?: number;
  totalOpenApiRequests: number;
  rowReductionPercent: number;
}

export interface SqlHistoryInfo {
  mappedAccountNo: string;
  totalSeededRows: number;
  beforeMs: number;
  afterMs: number;
  speedupFactor: number;
  usesCompositeIndex: boolean;
  ackCount: number;
}

export interface BackendConnectionState {
  spatialOnline: boolean;
  sqlLabOnline: boolean;
  seededRows: number;
}

export interface BucketCount {
  label: string;
  count: number;
}

export interface ErrorClusterItem {
  signature: string;
  count: number;
  lastSeen: string;
}

export interface ForensicEventItem {
  requestId: string;
  timestamp: string;
  channel: string;
  actor: string;
  eventType: string;
  httpMethod: string;
  path: string;
  operationName: string;
  targetId: string;
  httpStatus: number;
  durationMs: number;
}

export interface MonitorDashboardData {
  totalRawEvents: number;
  retainedForensicEvents: number;
  detailPrunePercent: number;
  uniqueActors: number;
  avgDwellSeconds: number;
  securityBlockCount: number;
  hourlyHistogram: BucketCount[];
  statusDistribution: BucketCount[];
  topOperations: BucketCount[];
  topSpatialTargets: BucketCount[];
  errorClusters: ErrorClusterItem[];
  recentEvents: ForensicEventItem[];
  liveSource: boolean;
}

export interface PruningReportData {
  archiveDate: string;
  rawInsertedRows: number;
  summaryRollupSlices: number;
  rolledUpTotalCount: number;
  retainedForensicRows: number;
  prunedNoiseRows: number;
  detailReductionPercent: number;
  elapsedMs: number;
  liveSource: boolean;
}

const DEFAULT_SPATIAL_URL = 'http://localhost:8080';
const DEFAULT_SQLLAB_URL = 'http://localhost:8081';
const DEFAULT_API_KEY = 'demo-spatial-key-2026';

// Local standalone telemetry store so GitHub Pages visitors see real interactive log updates too
const localBeacons: ForensicEventItem[] = [
  {
    requestId: 'req-seed-101',
    timestamp: new Date(Date.now() - 240_000).toISOString(),
    channel: 'OPENAPI',
    actor: 'demo-spa...',
    eventType: 'API_CALL',
    httpMethod: 'GET',
    path: '/openapi/v1/features/geojson',
    operationName: '레이어 GeoJSON 조회',
    targetId: 'SENSOR',
    httpStatus: 200,
    durationMs: 14,
  },
  {
    requestId: 'req-seed-102',
    timestamp: new Date(Date.now() - 150_000).toISOString(),
    channel: 'OPENAPI',
    actor: 'unauth-bot',
    eventType: 'SECURITY_BLOCK',
    httpMethod: 'GET',
    path: '/openapi/v1/transform',
    operationName: '좌표계 변환 (CRS Transform)',
    targetId: '-',
    httpStatus: 401,
    durationMs: 2,
  },
  {
    requestId: 'req-seed-103',
    timestamp: new Date(Date.now() - 90_000).toISOString(),
    channel: 'OPENAPI',
    actor: 'spk_88ab...',
    eventType: 'SECURITY_BLOCK',
    httpMethod: 'GET',
    path: '/openapi/v1/features/nearby',
    operationName: '반경 공간피처 검색',
    targetId: 'LANDMARK',
    httpStatus: 429,
    durationMs: 1,
  },
  {
    requestId: 'req-seed-104',
    timestamp: new Date(Date.now() - 35_000).toISOString(),
    channel: 'WEB_VIEWER',
    actor: 'gis-operator',
    eventType: 'DWELL',
    httpMethod: 'POST',
    path: '/viewer/split-twin',
    operationName: '2D·3D 분할 관제 화면',
    targetId: 'EQ-01-0008',
    httpStatus: 200,
    durationMs: 42_000,
  },
];

export async function fetchWithTimeout(url: string, options: RequestInit = {}, timeoutMs = 1500): Promise<Response> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    window.clearTimeout(timer);
  }
}

export async function probeBackends(
  spatialUrl = DEFAULT_SPATIAL_URL,
  sqlLabUrl = DEFAULT_SQLLAB_URL
): Promise<BackendConnectionState> {
  let spatialOnline = false;
  let sqlLabOnline = false;
  let seededRows = 0;

  await Promise.all([
    fetchWithTimeout(`${spatialUrl}/api/v1/health`)
      .then((r) => {
        if (r.ok) spatialOnline = true;
      })
      .catch(() => {}),
    fetchWithTimeout(`${sqlLabUrl}/api/v1/benchmark/health`)
      .then(async (r) => {
        if (r.ok) {
          sqlLabOnline = true;
          const data = await r.json();
          seededRows = Number(data.seededRows || 0);
        }
      })
      .catch(() => {}),
  ]);

  return { spatialOnline, sqlLabOnline, seededRows };
}

export function gridToWgs84(x: number, z: number): [number, number] {
  const lon = Number((126.978 + x * 0.00012).toFixed(6));
  const lat = Number((37.5665 - z * 0.0001).toFixed(6));
  return [lon, lat];
}

const WGS84_R = 6378137.0;
const ANCHOR_LON = 126.978;
const ANCHOR_LAT = 37.5665;
const ANCHOR_MERCATOR_X = WGS84_R * ((ANCHOR_LON * Math.PI) / 180);
const ANCHOR_MERCATOR_Y = WGS84_R * Math.log(Math.tan(Math.PI / 4 + ((ANCHOR_LAT * Math.PI) / 180) / 2));

/**
 * Computes both 64-bit Relative-to-Center (RTC) local-origin coordinates and simulated GPU Float32
 * direct-upload coordinates (EPSG:3857 ~ 14.13M meters) to demonstrate WebGL float32 quantization jitter.
 */
export function computeLocalOriginPrecision(x: number, z: number, height: number): LocalOriginPrecision {
  // Scene grid unit = 1 meter around anchor; map onto Web Mercator meters at ~37.56N scale factor (1 / cos(lat) ≈ 1.26)
  const projectedX = ANCHOR_MERCATOR_X + x * 1.262;
  const projectedY = ANCHOR_MERCATOR_Y - z * 1.262;

  const lx = Number(x.toFixed(4));
  const ly = Number((height / 2).toFixed(4));
  const lz = Number(z.toFixed(4));

  // Direct GPU Float32 upload loses precision because float32 has only 23 mantissa bits (~1.0m step at 14.13M!)
  const f32WorldX = Math.fround(projectedX);
  const f32WorldY = Math.fround(projectedY);
  const quantizedX = (f32WorldX - Math.fround(ANCHOR_MERCATOR_X)) / 1.262;
  const quantizedZ = -(f32WorldY - Math.fround(ANCHOR_MERCATOR_Y)) / 1.262;

  const driftMeters = Math.hypot(quantizedX - x, quantizedZ - z);
  return {
    projectedX: Number(projectedX.toFixed(2)),
    projectedY: Number(projectedY.toFixed(2)),
    lx,
    ly,
    lz,
    quantizedX: Number(quantizedX.toFixed(4)),
    quantizedZ: Number(quantizedZ.toFixed(4)),
    driftMm: Number((driftMeters * 1000).toFixed(1)),
    directWorstStepMm: 1000.0,
    rtcWorstStepMm: 0.008,
  };
}

export async function querySpatialOpenApi(
  x: number,
  z: number,
  elevation = 2.0,
  spatialUrl = DEFAULT_SPATIAL_URL,
  apiKey = DEFAULT_API_KEY
): Promise<SpatialNodeInfo> {
  const [lon, lat] = gridToWgs84(x, z);
  const [txRes, rtcRes, metricsRes] = await Promise.all([
    fetchWithTimeout(
      `${spatialUrl}/openapi/v1/transform?x=${lon}&y=${lat}&from=EPSG:4326&to=EPSG:5179`,
      { headers: { 'X-API-Key': apiKey } },
      2500
    ).then((r) => r.json()),
    fetchWithTimeout(
      `${spatialUrl}/openapi/v1/transform/local-origin?lon=${lon}&lat=${lat}&elevation=${elevation}&crs=EPSG:3857`,
      { headers: { 'X-API-Key': apiKey } },
      2500
    )
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null),
    fetchWithTimeout(`${spatialUrl}/api/v1/metrics/summary`, {}, 2500).then((r) => r.json()),
  ]);

  return {
    wgs84: [lon, lat],
    utmkX: Number(txRes.x),
    utmkY: Number(txRes.y),
    rtcLx: rtcRes ? Number(rtcRes.lx) : undefined,
    rtcLz: rtcRes ? Number(rtcRes.lz) : undefined,
    directFloat32WorstStepMm: rtcRes ? Number(rtcRes.directFloat32WorstStepMm) : undefined,
    rtcFloat32WorstStepMm: rtcRes ? Number(rtcRes.rtcFloat32WorstStepMm) : undefined,
    totalOpenApiRequests: Number(metricsRes.totalRequests || 0),
    rowReductionPercent: Number(metricsRes.rowReductionPercent || 0),
  };
}

export async function querySqlTuningHistory(
  equipId: string,
  sqlLabUrl = DEFAULT_SQLLAB_URL
): Promise<SqlHistoryInfo> {
  const res = await fetchWithTimeout(
    `${sqlLabUrl}/api/v1/benchmark/equip-history?equipId=${encodeURIComponent(equipId)}`,
    {},
    3000
  );
  const d = await res.json();
  return {
    mappedAccountNo: d.mappedAccountNo,
    totalSeededRows: Number(d.totalSeededRows || 0),
    beforeMs: Number(d.beforeMs || 0),
    afterMs: Number(d.afterMs || 0),
    speedupFactor: Number(d.speedupFactor || 1),
    usesCompositeIndex: Boolean(d.usesCompositeIndex),
    ackCount: Number(d.ackCount || 0),
  };
}

export async function sendConcurrentAcks(
  equipId: string,
  concurrency = 8,
  mode: 'PESSIMISTIC' | 'OPTIMISTIC' = 'PESSIMISTIC',
  sqlLabUrl = DEFAULT_SQLLAB_URL
): Promise<number> {
  const calls = Array.from({ length: concurrency }, () =>
    fetchWithTimeout(
      `${sqlLabUrl}/api/v1/benchmark/ack?equipId=${encodeURIComponent(equipId)}&mode=${mode}`,
      { method: 'POST' },
      5000
    ).then((r) => r.json())
  );
  const results = await Promise.all(calls);
  return Math.max(...results.map((r) => Number(r.ackCount || 0)));
}

export async function emitUserBeacon(
  eventType: 'PAGE_VIEW' | 'CLICK' | 'DWELL' | 'EXPORT',
  screenName: string,
  targetLayer?: string,
  durationMs = 0,
  spatialOnline = false,
  spatialUrl = DEFAULT_SPATIAL_URL
): Promise<void> {
  const eventId = `evt-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  localBeacons.unshift({
    requestId: eventId,
    timestamp: new Date().toISOString(),
    channel: 'WEB_VIEWER',
    actor: 'twin-operator',
    eventType,
    httpMethod: 'POST',
    path: `/viewer/${screenName.toLowerCase().replace(/\s+/g, '-')}`,
    operationName: screenName,
    targetId: targetLayer || '-',
    httpStatus: 200,
    durationMs,
  });
  if (localBeacons.length > 150) {
    localBeacons.pop();
  }

  if (spatialOnline) {
    fetchWithTimeout(
      `${spatialUrl}/api/v1/monitor/beacon`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          eventId,
          eventType,
          screenName,
          targetLayer: targetLayer || '',
          durationMs,
          sessionUser: 'twin-operator',
        }),
      },
      1500
    ).catch(() => {});
  }
}

export async function fetchMonitorDashboard(
  filters: { channel: string; status: string; keyword: string },
  spatialOnline: boolean,
  spatialUrl = DEFAULT_SPATIAL_URL
): Promise<MonitorDashboardData> {
  if (spatialOnline) {
    try {
      const qs = new URLSearchParams();
      if (filters.channel && filters.channel !== 'ALL') qs.set('channel', filters.channel);
      if (filters.status && filters.status !== 'ALL') qs.set('status', filters.status);
      if (filters.keyword.trim()) qs.set('keyword', filters.keyword.trim());

      const res = await fetchWithTimeout(`${spatialUrl}/api/v1/monitor/dashboard?${qs.toString()}`, {}, 2500);
      if (res.ok) {
        const data = await res.json();
        return { ...data, liveSource: true };
      }
    } catch {
      // Gracefully fall through to standalone simulation if backend drops or times out
    }
  }

  // Standalone fallback computed over localBeacons + synthetic operational baseline
  const kw = filters.keyword.trim().toLowerCase();
  const filtered = localBeacons.filter((e) => {
    if (filters.channel !== 'ALL' && e.channel !== filters.channel) return false;
    if (filters.status === '2XX' && (e.httpStatus < 200 || e.httpStatus >= 300)) return false;
    if (filters.status === '4XX' && (e.httpStatus < 400 || e.httpStatus >= 500)) return false;
    if (filters.status === '5XX' && e.httpStatus < 500) return false;
    if (
      kw &&
      !`${e.requestId} ${e.actor} ${e.operationName} ${e.path} ${e.targetId}`.toLowerCase().includes(kw)
    ) {
      return false;
    }
    return true;
  });

  const baseHourly = [2, 1, 0, 0, 1, 2, 5, 9, 15, 22, 19, 16, 12, 18, 21, 14, 11, 7, 4, 2, 1, 1, 0, 0];
  const currentHour = new Date().getHours();
  baseHourly[currentHour] += localBeacons.length;

  const rawTotal = 480 + localBeacons.length;
  const retained = 120 + localBeacons.length;
  const prunePct = Number((((rawTotal - retained) / rawTotal) * 100).toFixed(1));

  return {
    totalRawEvents: rawTotal,
    retainedForensicEvents: retained,
    detailPrunePercent: prunePct,
    uniqueActors: 14,
    avgDwellSeconds: 36.4,
    securityBlockCount: localBeacons.filter((b) => b.httpStatus >= 400).length + 7,
    hourlyHistogram: baseHourly.map((c, h) => ({ label: `${String(h).padStart(2, '0')}시`, count: c })),
    statusDistribution: [
      { label: '2xx 정상', count: rawTotal - 9 },
      { label: '4xx 인증·쿼터 차단', count: 8 },
      { label: '5xx 서버 오류', count: 1 },
    ],
    topOperations: [
      { label: 'OGC WMS 2D 지도 타일/피처', count: 248 },
      { label: '좌표계 변환 (CRS Transform)', count: 92 },
      { label: '레이어 GeoJSON 조회', count: 64 },
      { label: '2D·3D 분할 관제 화면', count: 38 + localBeacons.length },
      { label: '반경 공간피처 검색', count: 26 },
      { label: '기타 (Other)', count: 12 },
    ],
    topSpatialTargets: [
      { label: 'SENSOR', count: 84 },
      { label: 'LANDMARK', count: 61 },
      { label: 'EQ-3D-NODE', count: 39 + localBeacons.length },
      { label: 'PARK', count: 22 },
      { label: '기타 (Other)', count: 15 },
    ],
    errorClusters: [
      {
        signature: '# OpenAPI Quota Exceeded for key [REDACTED_CREDENTIAL] by ***@***',
        count: 6,
        lastSeen: new Date(Date.now() - 90_000).toISOString(),
      },
      {
        signature: '# Invalid API Key on /openapi/v1/features/nearby?[REDACTED_CREDENTIAL]',
        count: 3,
        lastSeen: new Date(Date.now() - 210_000).toISOString(),
      },
    ],
    recentEvents: filtered,
    liveSource: false,
  };
}

export async function runArchivePruningSimulation(
  rows: number,
  sqlLabOnline: boolean,
  sqlLabUrl = DEFAULT_SQLLAB_URL
): Promise<PruningReportData> {
  if (sqlLabOnline) {
    try {
      const res = await fetchWithTimeout(
        `${sqlLabUrl}/api/v1/log-archive/simulate?rows=${rows}`,
        { method: 'POST' },
        8000
      );
      if (res.ok) {
        const data = await res.json();
        return { ...data, liveSource: true };
      }
    } catch {
      // Gracefully fall through to standalone simulation if backend drops or times out
    }
  }

  const pruned = Math.floor(rows * 0.75);
  const retained = rows - pruned;
  return {
    archiveDate: new Date(Date.now() - 86_400_000).toISOString().slice(0, 10),
    rawInsertedRows: rows,
    summaryRollupSlices: 32,
    rolledUpTotalCount: rows,
    retainedForensicRows: retained,
    prunedNoiseRows: pruned,
    detailReductionPercent: 75.0,
    elapsedMs: Number((rows * 0.0018).toFixed(2)),
    liveSource: false,
  };
}

/**
 * Exports forensic events to UTF-8 BOM CSV while neutralizing spreadsheet formula injection (=, +, -, @, \t, \r).
 */
export function exportForensicEventsCsv(events: ForensicEventItem[]): void {
  const sanitizeCell = (val: string | number): string => {
    const str = String(val ?? '');
    const safe = /^[=+\-@\t\r\n]/.test(str) ? `'${str}` : str;
    return `"${safe.replace(/"/g, '""')}"`;
  };

  const headers = [
    'RequestId',
    'Timestamp',
    'Channel',
    'Actor',
    'EventType',
    'Method',
    'OperationName',
    'Path',
    'TargetId',
    'HttpStatus',
    'DurationMs',
  ];
  const lines = [
    headers.join(','),
    ...events.map((e) =>
      [
        e.requestId,
        e.timestamp,
        e.channel,
        e.actor,
        e.eventType,
        e.httpMethod,
        e.operationName,
        e.path,
        e.targetId,
        e.httpStatus,
        e.durationMs,
      ]
        .map(sanitizeCell)
        .join(',')
    ),
  ];

  const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `activity-forensic-logs-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

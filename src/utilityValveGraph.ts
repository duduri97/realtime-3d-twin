export type UtilityNetworkKind = 'WATER' | 'GAS' | 'POWER';

export interface UtilityNode {
  id: string;
  label: string;
  kind: 'SOURCE' | 'VALVE' | 'JUNCTION' | 'BUILDING';
  x: number; // SVG schematic coordinates (0..520)
  y: number; // SVG schematic coordinates (0..220)
  households?: number;
}

export interface UtilityPipe {
  id: string;
  label: string;
  from: string;
  to: string;
  diameterMm: number;
  depthM: number;
}

export interface UtilityNetwork {
  kind: UtilityNetworkKind;
  nameKo: string;
  accentColor: string;
  valveTermKo: string;
  outageTermKo: string;
  nodes: UtilityNode[];
  pipes: UtilityPipe[];
}

export interface ValveIsolationResult {
  networkKind: UtilityNetworkKind;
  networkNameKo: string;
  brokenPipe: UtilityPipe;
  valvesToClose: UtilityNode[];
  isolatedPipes: UtilityPipe[];
  impactedBuildings: UtilityNode[];
  safeBuildings: UtilityNode[];
  affectedHouseholds: number;
  emergencyChecklist: string[];
}

export const UTILITY_NETWORKS: Record<UtilityNetworkKind, UtilityNetwork> = {
  WATER: {
    kind: 'WATER',
    nameKo: '상수관망 (Water)',
    accentColor: '#38bdf8',
    valveTermKo: '제수밸브',
    outageTermKo: '단수',
    nodes: [
      { id: 'W-SRC', label: '배수지 가압장', kind: 'SOURCE', x: 46, y: 110 },
      { id: 'V-W1', label: 'V-W1 간선밸브', kind: 'VALVE', x: 135, y: 110 },
      { id: 'W-J1', label: '분기 맨홀 #1', kind: 'JUNCTION', x: 220, y: 110 },
      { id: 'V-W2', label: 'V-W2 북측밸브', kind: 'VALVE', x: 300, y: 52 },
      { id: 'V-W3', label: 'V-W3 남측밸브', kind: 'VALVE', x: 300, y: 168 },
      { id: 'W-B1', label: '시청 별관', kind: 'BUILDING', x: 452, y: 36, households: 180 },
      { id: 'W-B2', label: '복합문화센터', kind: 'BUILDING', x: 452, y: 90, households: 120 },
      { id: 'W-B3', label: '중앙오피스텔', kind: 'BUILDING', x: 452, y: 146, households: 310 },
      { id: 'W-B4', label: '남부주상복합', kind: 'BUILDING', x: 452, y: 196, households: 240 },
    ],
    pipes: [
      { id: 'PW-1', label: 'PW-1 주간선 (D400)', from: 'W-SRC', to: 'V-W1', diameterMm: 400, depthM: 1.4 },
      { id: 'PW-2', label: 'PW-2 중계관 (D300)', from: 'V-W1', to: 'W-J1', diameterMm: 300, depthM: 1.3 },
      { id: 'PW-3', label: 'PW-3 북측분기 (D200)', from: 'W-J1', to: 'V-W2', diameterMm: 200, depthM: 1.2 },
      { id: 'PW-4', label: 'PW-4 남측분기 (D200)', from: 'W-J1', to: 'V-W3', diameterMm: 200, depthM: 1.2 },
      { id: 'PW-5', label: 'PW-5 별관지선 (D150)', from: 'V-W2', to: 'W-B1', diameterMm: 150, depthM: 1.1 },
      { id: 'PW-6', label: 'PW-6 센터지선 (D150)', from: 'V-W2', to: 'W-B2', diameterMm: 150, depthM: 1.1 },
      { id: 'PW-7', label: 'PW-7 오피스지선 (D150)', from: 'V-W3', to: 'W-B3', diameterMm: 150, depthM: 1.2 },
      { id: 'PW-8', label: 'PW-8 주상복합지선 (D150)', from: 'V-W3', to: 'W-B4', diameterMm: 150, depthM: 1.2 },
    ],
  },
  GAS: {
    kind: 'GAS',
    nameKo: '도시가스관망 (Gas)',
    accentColor: '#f59e0b',
    valveTermKo: '긴급차단밸브',
    outageTermKo: '가스공급중단',
    nodes: [
      { id: 'G-SRC', label: '지역 정압기', kind: 'SOURCE', x: 46, y: 110 },
      { id: 'V-G1', label: 'V-G1 중압차단', kind: 'VALVE', x: 138, y: 110 },
      { id: 'G-J1', label: '중압 분기점', kind: 'JUNCTION', x: 225, y: 110 },
      { id: 'V-G2', label: 'V-G2 상업구역', kind: 'VALVE', x: 308, y: 55 },
      { id: 'V-G3', label: 'V-G3 주거구역', kind: 'VALVE', x: 308, y: 165 },
      { id: 'G-B1', label: '업무타워 A', kind: 'BUILDING', x: 452, y: 40, households: 140 },
      { id: 'G-B2', label: '상가동 B', kind: 'BUILDING', x: 452, y: 92, households: 95 },
      { id: 'G-B3', label: '주거단지 1차', kind: 'BUILDING', x: 452, y: 148, households: 420 },
      { id: 'G-B4', label: '주거단지 2차', kind: 'BUILDING', x: 452, y: 196, households: 360 },
    ],
    pipes: [
      { id: 'PG-1', label: 'PG-1 정압인출 (D250)', from: 'G-SRC', to: 'V-G1', diameterMm: 250, depthM: 1.6 },
      { id: 'PG-2', label: 'PG-2 중압간선 (D200)', from: 'V-G1', to: 'G-J1', diameterMm: 200, depthM: 1.5 },
      { id: 'PG-3', label: 'PG-3 상업분기 (D150)', from: 'G-J1', to: 'V-G2', diameterMm: 150, depthM: 1.5 },
      { id: 'PG-4', label: 'PG-4 주거분기 (D150)', from: 'G-J1', to: 'V-G3', diameterMm: 150, depthM: 1.5 },
      { id: 'PG-5', label: 'PG-5 타워인입 (D100)', from: 'V-G2', to: 'G-B1', diameterMm: 100, depthM: 1.3 },
      { id: 'PG-6', label: 'PG-6 상가인입 (D100)', from: 'V-G2', to: 'G-B2', diameterMm: 100, depthM: 1.3 },
      { id: 'PG-7', label: 'PG-7 1차인입 (D100)', from: 'V-G3', to: 'G-B3', diameterMm: 100, depthM: 1.4 },
      { id: 'PG-8', label: 'PG-8 2차인입 (D100)', from: 'V-G3', to: 'G-B4', diameterMm: 100, depthM: 1.4 },
    ],
  },
  POWER: {
    kind: 'POWER',
    nameKo: '지중전력망 (Power)',
    accentColor: '#a855f7',
    valveTermKo: '지중개폐기',
    outageTermKo: '정전',
    nodes: [
      { id: 'P-SRC', label: '154kV 변전소', kind: 'SOURCE', x: 46, y: 110 },
      { id: 'SW-P1', label: 'SW-P1 주개폐기', kind: 'VALVE', x: 138, y: 110 },
      { id: 'P-J1', label: '전력구 접속함', kind: 'JUNCTION', x: 225, y: 110 },
      { id: 'SW-P2', label: 'SW-P2 데이터선로', kind: 'VALVE', x: 308, y: 55 },
      { id: 'SW-P3', label: 'SW-P3 일반선로', kind: 'VALVE', x: 308, y: 165 },
      { id: 'P-B1', label: '관제데이터센터', kind: 'BUILDING', x: 452, y: 40, households: 50 },
      { id: 'P-B2', label: '종합병원 별관', kind: 'BUILDING', x: 452, y: 92, households: 210 },
      { id: 'P-B3', label: '지하철 환승역', kind: 'BUILDING', x: 452, y: 148, households: 500 },
      { id: 'P-B4', label: '주거블록 C', kind: 'BUILDING', x: 452, y: 196, households: 290 },
    ],
    pipes: [
      { id: 'PP-1', label: 'PP-1 주배전선 (22.9kV)', from: 'P-SRC', to: 'SW-P1', diameterMm: 180, depthM: 1.9 },
      { id: 'PP-2', label: 'PP-2 전력구간선', from: 'SW-P1', to: 'P-J1', diameterMm: 150, depthM: 1.8 },
      { id: 'PP-3', label: 'PP-3 중요선로분기', from: 'P-J1', to: 'SW-P2', diameterMm: 120, depthM: 1.8 },
      { id: 'PP-4', label: 'PP-4 일반선로분기', from: 'P-J1', to: 'SW-P3', diameterMm: 120, depthM: 1.8 },
      { id: 'PP-5', label: 'PP-5 IDC 인입선', from: 'SW-P2', to: 'P-B1', diameterMm: 100, depthM: 1.7 },
      { id: 'PP-6', label: 'PP-6 병원 인입선', from: 'SW-P2', to: 'P-B2', diameterMm: 100, depthM: 1.7 },
      { id: 'PP-7', label: 'PP-7 환승역 인입선', from: 'SW-P3', to: 'P-B3', diameterMm: 100, depthM: 1.7 },
      { id: 'PP-8', label: 'PP-8 주거 인입선', from: 'SW-P3', to: 'P-B4', diameterMm: 100, depthM: 1.7 },
    ],
  },
};

/**
 * Simulates an underground pipe rupture via dual-pass BFS:
 * 1) Isolation BFS from both endpoints of the broken pipe stops at nearest operational valves.
 * 2) Downstream Reachability BFS from all SOURCE nodes excluding closed valves & broken pipe
 *    determines all buildings losing supply.
 */
export function simulatePipeBreak(networkKind: UtilityNetworkKind, brokenPipeId: string): ValveIsolationResult {
  const net = UTILITY_NETWORKS[networkKind];
  const nodeMap = new Map(net.nodes.map((n) => [n.id, n]));
  const adj = new Map<string, UtilityPipe[]>();
  for (const n of net.nodes) adj.set(n.id, []);
  for (const p of net.pipes) {
    adj.get(p.from)?.push(p);
    adj.get(p.to)?.push(p);
  }

  const brokenPipe = net.pipes.find((p) => p.id === brokenPipeId) ?? net.pipes[1];

  // Pass 1: Isolation zone BFS stopping at valves
  const valvesToCloseMap = new Map<string, UtilityNode>();
  const isolatedPipeIds = new Set<string>([brokenPipe.id]);
  const visitedNodes = new Set<string>();
  const queue: string[] = [];

  for (const endpointId of [brokenPipe.from, brokenPipe.to]) {
    const node = nodeMap.get(endpointId);
    if (!node) continue;
    if (node.kind === 'VALVE') {
      valvesToCloseMap.set(node.id, node);
    } else if (!visitedNodes.has(node.id)) {
      visitedNodes.add(node.id);
      queue.push(node.id);
    }
  }

  while (queue.length > 0) {
    const cur = queue.shift()!;
    for (const edge of adj.get(cur) ?? []) {
      isolatedPipeIds.add(edge.id);
      const nextId = edge.from === cur ? edge.to : edge.from;
      const nextNode = nodeMap.get(nextId);
      if (!nextNode) continue;
      if (nextNode.kind === 'VALVE') {
        valvesToCloseMap.set(nextNode.id, nextNode);
      } else if (!visitedNodes.has(nextId)) {
        visitedNodes.add(nextId);
        queue.push(nextId);
      }
    }
  }

  // Pass 2: Supply reachability BFS from SOURCE nodes after closing valves and isolating broken pipe
  const closedValveIds = new Set(valvesToCloseMap.keys());
  const reachable = new Set<string>();
  const supplyQueue: string[] = [];

  for (const n of net.nodes) {
    if (n.kind === 'SOURCE') {
      reachable.add(n.id);
      supplyQueue.push(n.id);
    }
  }

  while (supplyQueue.length > 0) {
    const cur = supplyQueue.shift()!;
    for (const edge of adj.get(cur) ?? []) {
      if (edge.id === brokenPipe.id) continue;
      const nextId = edge.from === cur ? edge.to : edge.from;
      if (closedValveIds.has(nextId) || reachable.has(nextId)) continue;
      reachable.add(nextId);
      supplyQueue.push(nextId);
    }
  }

  const buildings = net.nodes.filter((n) => n.kind === 'BUILDING');
  const impactedBuildings = buildings.filter((b) => !reachable.has(b.id));
  const safeBuildings = buildings.filter((b) => reachable.has(b.id));
  const affectedHouseholds = impactedBuildings.reduce((acc, b) => acc + (b.households ?? 0), 0);
  const valvesToClose = Array.from(valvesToCloseMap.values());
  const isolatedPipes = net.pipes.filter((p) => isolatedPipeIds.has(p.id));

  const emergencyChecklist = [
    `1. 긴급 차단: ${valvesToClose.map((v) => v.label).join(', ') || '상류 공급원 직접 차단'} (${net.valveTermKo} 잠금)`,
    `2. 격리 구간 확인: ${isolatedPipes.map((p) => p.id).join(', ')} (총 ${isolatedPipes.length}개 구간 감압)`,
    `3. ${net.outageTermKo} 영향 통보: ${impactedBuildings.map((b) => b.label).join(', ') || '영향 건물 없음'} (약 ${affectedHouseholds.toLocaleString()}세대/호)`,
    `4. 정상 공급 유지 확인: ${safeBuildings.map((b) => b.label).join(', ') || '전 구간 차단 (비상 우회 급수 필요)'}`,
  ];

  return {
    networkKind,
    networkNameKo: net.nameKo,
    brokenPipe,
    valvesToClose,
    isolatedPipes,
    impactedBuildings,
    safeBuildings,
    affectedHouseholds,
    emergencyChecklist,
  };
}

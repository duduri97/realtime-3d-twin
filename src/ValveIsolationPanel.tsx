import { useMemo, useState } from 'react';
import {
  UTILITY_NETWORKS,
  simulatePipeBreak,
  type UtilityNetworkKind,
} from './utilityValveGraph';

export function ValveIsolationPanel({ onClose }: { onClose: () => void }) {
  const [kind, setKind] = useState<UtilityNetworkKind>('WATER');
  const net = UTILITY_NETWORKS[kind];
  const [brokenPipeId, setBrokenPipeId] = useState<string>(net.pipes[4].id);

  const activePipeId = net.pipes.some((p) => p.id === brokenPipeId) ? brokenPipeId : net.pipes[4].id;
  const result = useMemo(() => simulatePipeBreak(kind, activePipeId), [kind, activePipeId]);

  const nodeMap = useMemo(() => new Map(net.nodes.map((n) => [n.id, n])), [net.nodes]);
  const closedValveSet = useMemo(() => new Set(result.valvesToClose.map((v) => v.id)), [result.valvesToClose]);
  const isolatedPipeSet = useMemo(() => new Set(result.isolatedPipes.map((p) => p.id)), [result.isolatedPipes]);
  const impactedBldgSet = useMemo(() => new Set(result.impactedBuildings.map((b) => b.id)), [result.impactedBuildings]);

  const handleDownloadJson = () => {
    const blob = new Blob([JSON.stringify(result, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `valve-isolation-${kind.toLowerCase()}-${result.brokenPipe.id.toLowerCase()}.json`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <div
      style={{
        marginTop: 8,
        padding: 10,
        borderRadius: 10,
        background: 'rgba(2, 6, 23, 0.92)',
        border: '1px solid rgba(129, 140, 248, 0.42)',
        display: 'grid',
        gap: 8,
      }}
      aria-label="지하관망 사고 밸브 차단 시뮬레이터"
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
        <strong style={{ fontSize: 12, color: '#a5b4fc' }}>🚨 지하관망 사고 · BFS 밸브 차단 시뮬레이터</strong>
        <button type="button" className="mini-btn ghost-btn" onClick={onClose}>
          닫기
        </button>
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
        {(['WATER', 'GAS', 'POWER'] as UtilityNetworkKind[]).map((k) => (
          <button
            key={k}
            type="button"
            className={kind === k ? 'mini-btn active' : 'mini-btn ghost-btn'}
            onClick={() => {
              setKind(k);
              setBrokenPipeId(UTILITY_NETWORKS[k].pipes[4].id);
            }}
          >
            {UTILITY_NETWORKS[k].nameKo}
          </button>
        ))}
      </div>

      <div style={{ fontSize: 11, color: '#94a3b8' }}>
        아래 도식에서 <strong>관로(선분)를 클릭</strong>해 파손 지점을 바꾸면 BFS 탐색으로 최근접 {net.valveTermKo}과 {net.outageTermKo} 피해 건물을 즉시 계산합니다.
      </div>

      <svg
        viewBox="0 0 520 225"
        style={{
          width: '100%',
          height: 175,
          background: 'rgba(15, 23, 42, 0.9)',
          borderRadius: 8,
          border: '1px solid rgba(148, 163, 184, 0.25)',
        }}
        role="img"
        aria-label="지하관망 밸브 차단 도식"
      >
        {net.pipes.map((pipe) => {
          const a = nodeMap.get(pipe.from);
          const b = nodeMap.get(pipe.to);
          if (!a || !b) return null;
          const isBroken = pipe.id === result.brokenPipe.id;
          const isIsolated = isolatedPipeSet.has(pipe.id);
          const stroke = isBroken ? '#f43f5e' : isIsolated ? '#f59e0b' : net.accentColor;
          const mx = (a.x + b.x) / 2;
          const my = (a.y + b.y) / 2;
          return (
            <g key={pipe.id} style={{ cursor: 'pointer' }} onClick={() => setBrokenPipeId(pipe.id)}>
              <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="transparent" strokeWidth={14} />
              <line
                x1={a.x}
                y1={a.y}
                x2={b.x}
                y2={b.y}
                stroke={stroke}
                strokeWidth={isBroken ? 5 : 3.2}
                strokeDasharray={isBroken ? '6 3' : undefined}
              />
              <text x={mx} y={my - 5} fill="#cbd5e1" fontSize="9" textAnchor="middle">
                {pipe.id}
              </text>
            </g>
          );
        })}

        {net.nodes.map((node) => {
          const isClosedValve = closedValveSet.has(node.id);
          const isImpactedBldg = impactedBldgSet.has(node.id);
          const fill =
            node.kind === 'SOURCE'
              ? '#38bdf8'
              : node.kind === 'VALVE'
                ? isClosedValve
                  ? '#f59e0b'
                  : '#475569'
                : node.kind === 'BUILDING'
                  ? isImpactedBldg
                    ? '#f43f5e'
                    : '#10b981'
                  : '#94a3b8';

          return (
            <g key={node.id}>
              {isClosedValve && (
                <circle cx={node.x} cy={node.y} r={12} fill="none" stroke="#f59e0b" strokeWidth={2} strokeDasharray="3 2" />
              )}
              {node.kind === 'BUILDING' ? (
                <rect x={node.x - 10} y={node.y - 8} width={20} height={16} rx={3} fill={fill} stroke="#f8fafc" strokeWidth={1.2} />
              ) : (
                <circle cx={node.x} cy={node.y} r={node.kind === 'VALVE' ? 7 : 6} fill={fill} stroke="#f8fafc" strokeWidth={1.2} />
              )}
              <text
                x={node.kind === 'BUILDING' ? node.x - 14 : node.x}
                y={node.kind === 'BUILDING' ? node.y + 3 : node.y + 18}
                fill={isImpactedBldg ? '#fda4af' : isClosedValve ? '#fde68a' : '#e2e8f0'}
                fontSize="9.5"
                textAnchor={node.kind === 'BUILDING' ? 'end' : 'middle'}
              >
                {node.label}
              </text>
            </g>
          );
        })}
      </svg>

      <div style={{ fontSize: 11, color: '#e2e8f0', display: 'grid', gap: 3 }}>
        <div>
          파손 관로: <strong style={{ color: '#fda4af' }}>{result.brokenPipe.label}</strong> (심도 {result.brokenPipe.depthM}m)
        </div>
        <div>
          차단 대상 {net.valveTermKo}:{' '}
          <strong style={{ color: '#fde68a' }}>{result.valvesToClose.map((v) => v.label).join(', ') || '공급원 차단'}</strong>
        </div>
        <div>
          {net.outageTermKo} 영향:{' '}
          <strong style={{ color: '#fda4af' }}>
            {result.impactedBuildings.length}개 건물 ({result.affectedHouseholds.toLocaleString()}세대)
          </strong>{' '}
          · 정상 공급 <strong style={{ color: '#6ee7b7' }}>{result.safeBuildings.length}개</strong>
        </div>
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
        <button type="button" className="mini-btn" onClick={handleDownloadJson}>
          비상 차단 리포트 JSON
        </button>
        <button
          type="button"
          className="mini-btn ghost-btn"
          onClick={() => setBrokenPipeId(net.pipes[1].id)}
        >
          주간선 파손 시나리오
        </button>
      </div>
    </div>
  );
}

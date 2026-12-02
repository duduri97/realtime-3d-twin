import {
  PRESET_EXCAVATION_LINE,
  PRESET_PARALLEL_TRENCH_LINE,
  type CrossSectionReport,
  type SectionLine,
} from './subsurfaceSection';

interface SubsurfaceSectionPanelProps {
  sectionLine: SectionLine;
  report: CrossSectionReport;
  excavationDepth: number;
  trenchHalfWidth: number;
  showSubsurface3D: boolean;
  onChangeExcavationDepth: (depth: number) => void;
  onChangeTrenchHalfWidth: (halfWidth: number) => void;
  onSelectPresetLine: (line: SectionLine) => void;
  onToggleSubsurface3D: (visible: boolean) => void;
  onClose: () => void;
}

export function SubsurfaceSectionPanel({
  sectionLine,
  report,
  excavationDepth,
  trenchHalfWidth,
  showSubsurface3D,
  onChangeExcavationDepth,
  onChangeTrenchHalfWidth,
  onSelectPresetLine,
  onToggleSubsurface3D,
  onClose,
}: SubsurfaceSectionPanelProps) {
  const svgW = 900;
  const svgH = 164;
  const padL = 56;
  const padR = 28;
  const padT = 20;
  const padB = 24;
  const plotW = svgW - padL - padR;
  const plotH = svgH - padT - padB;
  const safeSpan = Math.max(1, report.sectionLengthMeters || 1);
  const maxDepth = Math.max(4.2, excavationDepth + 1.1);

  const toX = (chainage: number) => padL + Math.min(1, Math.max(0, chainage / safeSpan)) * plotW;
  const toY = (depthM: number) => padT + Math.min(1, Math.max(0, depthM / maxDepth)) * plotH;

  const excavY = toY(excavationDepth);
  const bufferY = toY(Math.min(maxDepth, excavationDepth + report.safetyClearanceThresholdMeters));
  const quarterTicks = [0, 0.25, 0.5, 0.75, 1];
  const parallelHazards = report.parallelCorridorHazards ?? [];

  return (
    <section className="subsurface-dock" aria-label="지하 매설관로 2D 종단면도 및 굴착 안전이격 분석">
      <div className="subsurface-header">
        <div className="subsurface-title-group">
          <span className="dock-eyebrow">SUBSURFACE SECTION</span>
          <strong>{sectionLine.label}</strong>
          <span className="source-badge sim">{report.sourceLabel}</span>
          <span className="subsurface-meta">
            실거리 <code>{report.sectionLengthMeters}m</code> · Web Mercator{' '}
            <code>+{report.lengthDistortionPercentPrevented}%</code> 왜곡 보정
          </span>
        </div>

        <div className="subsurface-controls">
          <div className="seg-group" role="group" aria-label="단면 프리셋 전환">
            <button
              type="button"
              className={`seg-btn ${sectionLine.label === PRESET_EXCAVATION_LINE.label ? 'active' : ''}`}
              onClick={() => onSelectPresetLine(PRESET_EXCAVATION_LINE)}
            >
              사선 교차단면
            </button>
            <button
              type="button"
              className={`seg-btn ${sectionLine.label === PRESET_PARALLEL_TRENCH_LINE.label ? 'active' : ''}`}
              onClick={() => onSelectPresetLine(PRESET_PARALLEL_TRENCH_LINE)}
            >
              평행 근접굴착(denom=0)
            </button>
          </div>
          <label className="inline-slider">
            심도 <strong>-{excavationDepth.toFixed(2)}m</strong>
            <input
              aria-label="목표 굴착 심도"
              type="range"
              min={0.8}
              max={3.5}
              step={0.05}
              value={excavationDepth}
              onChange={(e) => onChangeExcavationDepth(Number(e.target.value))}
            />
          </label>
          <label className="inline-slider">
            트렌치 반폭 <strong>±{trenchHalfWidth.toFixed(1)}m</strong>
            <input
              aria-label="굴착 트렌치 반폭"
              type="range"
              min={0.4}
              max={3.0}
              step={0.1}
              value={trenchHalfWidth}
              onChange={(e) => onChangeTrenchHalfWidth(Number(e.target.value))}
            />
          </label>
          <label className="chk">
            <input
              type="checkbox"
              checked={showSubsurface3D}
              onChange={(e) => onToggleSubsurface3D(e.target.checked)}
            />
            3D 지하 투시
          </label>
          <button type="button" className="mini-btn ghost-btn" onClick={onClose}>
            닫기
          </button>
        </div>
      </div>

      <div className="subsurface-kpis">
        <span className="stat-chip">
          중심선 교차: <strong>{report.totalIntersections}개소</strong>
        </span>
        <span className="stat-chip">
          평행 복도 근접: <strong>{parallelHazards.length}건</strong>
        </span>
        <span className={`stat-chip ${report.warningOrCriticalCount > 0 ? 'chip-danger' : 'chip-ok'}`}>
          통합 이격 경보(&lt;{report.safetyClearanceThresholdMeters}m):{' '}
          <strong>{report.warningOrCriticalCount}건</strong>
        </span>
        <span className="stat-chip">
          최소 굴착 여유:{' '}
          <strong>
            {report.minClearanceFromExcavationMeters !== null
              ? `${report.minClearanceFromExcavationMeters}m`
              : parallelHazards.length > 0
                ? `측방 ${parallelHazards[0].minLateralWallClearanceMeters}m`
                : '-'}
          </strong>
        </span>
        <span className="stat-chip">
          관로 간 최소 이격:{' '}
          <strong>
            {report.minPipeToPipeClearanceMeters !== null
              ? `${report.minPipeToPipeClearanceMeters}m`
              : '-'}
          </strong>
        </span>
      </div>

      {parallelHazards.length > 0 && (
        <div className="parallel-hazard-banner" role="status">
          {parallelHazards.map((hz) => (
            <span key={hz.corridorId} className={`parallel-item ${hz.riskLevel !== 'SAFE' ? 'danger' : 'safe'}`}>
              <strong>[평행 복도 버퍼 감지]</strong> {hz.label} · 구간 {hz.overlapStartChainageMeters}m~
              {hz.overlapEndChainageMeters}m · 관정 GL -{hz.representativeCrownDepthMeters}m ·{' '}
              {hz.minLateralWallClearanceMeters <= 0
                ? `트렌치 내부 침범 (${hz.minLateralWallClearanceMeters}m)`
                : `측방 여유 ${hz.minLateralWallClearanceMeters}m`}
            </span>
          ))}
        </div>
      )}

      <div className="subsurface-svg-wrap">
        <svg
          viewBox={`0 0 ${svgW} ${svgH}`}
          className="subsurface-svg"
          role="img"
          aria-label="절단선 A-B 기준 지하 매설관로 심도 및 굴착 안전이격 프로파일"
        >
          <defs>
            <linearGradient id="soilGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#0b1528" />
              <stop offset="100%" stopColor="#050a14" />
            </linearGradient>
          </defs>
          <rect x={padL} y={padT} width={plotW} height={plotH} fill="url(#soilGrad)" rx={6} />
          <rect
            x={padL}
            y={padT}
            width={plotW}
            height={Math.max(0, excavY - padT)}
            fill="rgba(244, 63, 94, 0.12)"
          />
          <rect
            x={padL}
            y={excavY}
            width={plotW}
            height={Math.max(0, bufferY - excavY)}
            fill="rgba(245, 158, 11, 0.09)"
          />

          {[0, 1, 2, 3, 4].map((d) => {
            if (d > maxDepth) return null;
            const y = toY(d);
            return (
              <g key={d}>
                <line
                  x1={padL}
                  y1={y}
                  x2={padL + plotW}
                  y2={y}
                  stroke={d === 0 ? '#10b981' : '#1e293b'}
                  strokeWidth={d === 0 ? 2 : 1}
                />
                <text x={padL - 8} y={y + 4} textAnchor="end" fill="#94a3b8" fontSize="10">
                  {d === 0 ? 'GL 0m' : `-${d.toFixed(0)}m`}
                </text>
              </g>
            );
          })}

          {/* Parallel corridor longitudinal overlap bands */}
          {parallelHazards.map((hz) => {
            const x1 = toX(hz.overlapStartChainageMeters);
            const x2 = Math.max(x1 + 8, toX(hz.overlapEndChainageMeters));
            const yCrown = toY(hz.representativeCrownDepthMeters);
            const barH = Math.max(8, ((hz.diameterMm / 1000.0) / maxDepth) * plotH * 1.6);
            return (
              <g key={`par-${hz.corridorId}`}>
                <rect
                  x={x1}
                  y={yCrown}
                  width={x2 - x1}
                  height={barH}
                  rx={4}
                  fill={hz.colorHex}
                  fillOpacity={0.28}
                  stroke={hz.riskLevel === 'SAFE' ? '#34d399' : '#f43f5e'}
                  strokeWidth={1.6}
                  strokeDasharray="5 3"
                />
                <text x={(x1 + x2) / 2} y={yCrown - 5} textAnchor="middle" fill="#fda4af" fontSize="9.5" fontWeight="600">
                  평행 근접: {hz.label} (측방 {hz.minLateralWallClearanceMeters}m)
                </text>
              </g>
            );
          })}

          {quarterTicks.map((ratio) => {
            const dist = Math.round(safeSpan * ratio);
            const x = padL + ratio * plotW;
            const label = ratio === 0 ? 'A (0m)' : ratio === 1 ? `B (${report.sectionLengthMeters}m)` : `${dist}m`;
            const anchor = ratio === 0 ? 'start' : ratio === 1 ? 'end' : 'middle';
            return (
              <text key={ratio} x={x} y={svgH - 6} textAnchor={anchor} fill="#94a3b8" fontSize="9.5">
                {label}
              </text>
            );
          })}

          <line
            x1={padL}
            y1={excavY}
            x2={padL + plotW}
            y2={excavY}
            stroke="#fb7185"
            strokeWidth={1.8}
            strokeDasharray="6 4"
          />
          <text x={padL + plotW - 8} y={excavY - 5} textAnchor="end" fill="#fda4af" fontSize="10" fontWeight="600">
            굴착 바닥선 (GL -{excavationDepth.toFixed(2)}m · 반폭 ±{trenchHalfWidth.toFixed(1)}m)
          </text>

          {report.hits.map((hit, idx) => {
            const cx = toX(hit.chainageMeters);
            const cy = toY(hit.centerDepthMeters);
            const visualRadiusPx = Math.max(
              6,
              ((hit.diameterMm / 1000.0 / 2.0) / maxDepth) * plotH * 1.9
            );
            const isStrike = hit.riskLevel === 'CRITICAL_STRIKE';
            const isWarn = hit.riskLevel === 'WARNING_CLEARANCE';
            const ringColor = isStrike ? '#ef4444' : isWarn ? '#f59e0b' : '#34d399';
            const labelY = idx % 2 === 0 ? cy - visualRadiusPx - 6 : cy + visualRadiusPx + 11;

            return (
              <g key={`${hit.corridorId}-${hit.chainageMeters}`}>
                <line
                  x1={cx}
                  y1={padT}
                  x2={cx}
                  y2={cy}
                  stroke="#334155"
                  strokeWidth={1}
                  strokeDasharray="2 3"
                />
                {(isStrike || isWarn) && (
                  <circle
                    cx={cx}
                    cy={cy}
                    r={visualRadiusPx + 4}
                    fill="none"
                    stroke={ringColor}
                    strokeWidth={1.8}
                    strokeDasharray={isStrike ? undefined : '3 2'}
                  />
                )}
                <circle
                  cx={cx}
                  cy={cy}
                  r={visualRadiusPx}
                  fill={hit.colorHex}
                  fillOpacity={0.92}
                  stroke="#020617"
                  strokeWidth={1.8}
                />
                <text x={cx} y={labelY} textAnchor="middle" fill="#e2e8f0" fontSize="9.5" fontWeight="600">
                  #{idx + 1} D{hit.diameterMm}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      {report.hits.length > 0 && (
        <div className="pipe-hit-strip">
          {report.hits.map((hit, idx) => {
            const tag =
              hit.riskLevel === 'CRITICAL_STRIKE'
                ? '직접간섭'
                : hit.riskLevel === 'WARNING_CLEARANCE'
                  ? `주의 ${hit.clearanceFromExcavationMeters}m`
                  : `안전 +${hit.clearanceFromExcavationMeters}m`;
            return (
              <span key={`${hit.corridorId}-${idx}`} className={`pipe-pill risk-${hit.riskLevel.toLowerCase()}`}>
                <i style={{ background: hit.colorHex }} />
                #{idx + 1} D{hit.diameterMm} @{hit.chainageMeters}m (-{hit.centerDepthMeters}m · {tag})
              </span>
            );
          })}
        </div>
      )}
    </section>
  );
}

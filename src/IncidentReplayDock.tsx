import {
  REPLAY_INTENSITY_BARS,
  REPLAY_MAX_TICK,
  type ReplayTickSummary,
} from './incidentReplay';

interface IncidentReplayDockProps {
  tick: number;
  playing: boolean;
  summary: ReplayTickSummary;
  onChangeTick: (tick: number) => void;
  onTogglePlay: () => void;
  onClose: () => void;
}

export function IncidentReplayDock({
  tick,
  playing,
  summary,
  onChangeTick,
  onTogglePlay,
  onClose,
}: IncidentReplayDockProps) {
  return (
    <section className="replay-dock" aria-label="60틱 사고 리플레이 타임라인">
      <div className="replay-header">
        <div className="replay-title-group">
          <span className="dock-eyebrow replay-eyebrow">INCIDENT REPLAY</span>
          <strong>사고 리플레이 타임라인</strong>
          <button type="button" className="replay-play-button" onClick={onTogglePlay}>
            <span aria-hidden="true">{playing ? '⏸' : '▶'}</span>
            {playing ? '일시정지' : '리플레이 재생'}
          </button>
          <span className={`stat-chip ${summary.phaseTone === 'danger' ? 'chip-danger' : summary.phaseTone === 'warn' ? 'chip-warn' : 'chip-ok'}`}>
            {summary.phaseLabel} ({summary.timeLabel})
          </span>
          <span className="subsurface-meta">
            알람 <strong>{summary.alarmCount}대</strong> · 주의 <strong>{summary.warnCount}대</strong> · 확산 반경{' '}
            <code>{summary.radiusMeters}m</code>
          </span>
        </div>

        <div className="replay-controls">
          <button type="button" className="mini-btn ghost-btn" onClick={() => onChangeTick(0)}>
            ⏮ T-60s
          </button>
          <button type="button" className="mini-btn ghost-btn" onClick={() => onChangeTick(38)}>
            🔥 피크(38틱)
          </button>
          <button type="button" className="mini-btn ghost-btn" onClick={onClose}>
            닫기
          </button>
        </div>
      </div>

      <div className="replay-sparkline" aria-hidden="true">
        {REPLAY_INTENSITY_BARS.map((pct, idx) => (
          <div
            key={idx}
            className={`replay-bar ${idx <= tick ? 'active' : ''} ${pct > 75 ? 'peak' : ''}`}
            style={{ height: `${pct}%` }}
            onClick={() => onChangeTick(idx)}
          />
        ))}
      </div>

      <div className="replay-slider-row">
        <span>T-60s (0틱)</span>
        <input
          aria-label="사고 리플레이 틱 스크러버"
          type="range"
          min={0}
          max={REPLAY_MAX_TICK}
          step={1}
          value={tick}
          onChange={(e) => onChangeTick(Number(e.target.value))}
        />
        <span>T-00s ({tick}/{REPLAY_MAX_TICK}틱)</span>
      </div>
    </section>
  );
}

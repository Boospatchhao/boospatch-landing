'use client';

import { STAGE_TRACK, COPY } from '../_lib/constants';
import { buildTimeline } from '../_lib/stage';
import { STAGE_DURATIONS, todayYYMMDD } from '../_data/durations';
import type { BizType } from '../_lib/constants';
import type { ZoneProgress } from '../_lib/types';

interface Props {
  bizType: BizType;
  progress: ZoneProgress;
  color: string;
  rightsBaseDate?: string | null;
  /** 모드 C 구역: 상단 고정 배지 */
  transferRestricted?: boolean;
}

const CHECK_BG =
  "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='white' stroke-width='3.5' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpolyline points='4 12 10 18 20 6'/%3E%3C/svg%3E\")";

export default function StageTimeline({
  bizType, progress, color, rightsBaseDate, transferRestricted,
}: Props) {
  const track = STAGE_TRACK[bizType];
  const { steps, summary } = buildTimeline(track, progress, {
    rightsBaseDate,
    today: todayYYMMDD(),
    durations: STAGE_DURATIONS.transitions[bizType] ?? null,
  });

  const dotStyle = (dot: string, isCurrent: boolean): React.CSSProperties => {
    if (dot === 'done') {
      return {
        width: 16, height: 16, borderRadius: '50%', background: 'var(--color-gray-900)', flexShrink: 0,
        backgroundImage: CHECK_BG, backgroundSize: '9px', backgroundRepeat: 'no-repeat', backgroundPosition: 'center',
      };
    }
    if (dot === 'current') {
      return { width: 16, height: 16, borderRadius: '50%', background: '#ffffff', border: `4px solid ${color}`, boxSizing: 'border-box', flexShrink: 0 };
    }
    if (dot === 'diamond') {
      return { width: 10, height: 10, transform: 'rotate(45deg)', margin: 3, flexShrink: 0, background: isCurrent ? color : 'var(--color-gray-900)' };
    }
    return { width: 16, height: 16, borderRadius: '50%', background: '#ffffff', border: '2px solid var(--color-gray-300)', boxSizing: 'border-box', flexShrink: 0 };
  };

  return (
    <div style={{ padding: '16px 24px 18px', borderBottom: '1px solid var(--color-gray-100)' }}>
      {transferRestricted && (
        <div style={{
          display: 'flex', alignItems: 'center', gap: 6, marginBottom: 12, padding: '8px 10px',
          background: 'var(--tint-warning)', border: '1px solid #f0d9b8', borderRadius: 8,
          fontSize: 13, fontWeight: 700, color: 'var(--color-warning)', lineHeight: 1.4,
        }}>{COPY.transferRestricted}</div>
      )}

      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: 14 }}>
        <span style={{ fontSize: 15, fontWeight: 700 }}>진행단계</span>
        <span className="num" style={{ fontSize: 14, color: 'var(--fg-3)' }}>{summary}</span>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column' }}>
        {steps.map((t, i) => (
          <div key={`${t.label}-${i}`} style={{ display: 'flex', alignItems: 'stretch', gap: 12 }}>
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', width: 16, flexShrink: 0 }}>
              <div style={dotStyle(t.dot, t.isCurrent)} />
              <div style={t.last
                ? { display: 'none' }
                : { width: 2, flex: 1, minHeight: 14, background: t.lineDone ? 'var(--color-gray-900)' : 'var(--color-gray-200)' }} />
            </div>
            <div style={{ flex: 1, minWidth: 0, paddingBottom: t.last ? 0 : 14, marginTop: t.aux ? -3 : -1 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span style={{
                  fontSize: t.aux ? 15 : 16, lineHeight: 1.2,
                  color: t.isCurrent ? 'var(--fg-1)' : t.dot === 'done' ? 'var(--fg-2)' : 'var(--fg-4)',
                  fontWeight: t.isCurrent ? 700 : 500,
                  fontStyle: t.aux ? 'italic' : 'normal',
                }}>{t.label}</span>
                {t.isCurrent && (
                  <span style={{
                    fontSize: 13, fontWeight: 700, color: '#ffffff', background: color,
                    borderRadius: 4, padding: '1px 6px', flexShrink: 0,
                  }}>현재</span>
                )}
                <span className="num" style={{
                  fontSize: 14, color: t.isCurrent ? 'var(--fg-2)' : 'var(--fg-4)',
                  marginLeft: 'auto', fontWeight: t.isCurrent ? 700 : 500,
                }}>{t.date}</span>
              </div>
              {t.gapText && (
                <div className="num" style={{ fontSize: 13, color: 'var(--fg-4)', marginTop: 6 }}>{t.gapText}</div>
              )}
              {t.pace && (
                <div className="num" style={{
                  fontSize: 13, color: 'var(--fg-3)', marginTop: 6,
                }}>{t.pace}</div>
              )}
              {t.caption && (
                <div className="num" style={{
                  display: 'inline-block', marginTop: 6, fontSize: 12, fontWeight: 700,
                  color: 'var(--color-warning)', background: 'var(--tint-warning)',
                  borderRadius: 4, padding: '2px 6px',
                }}>{t.caption}</div>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

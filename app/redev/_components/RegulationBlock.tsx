'use client';

import { COPY } from '../_lib/constants';
import { ExternalIcon } from './icons';
import type { RegulationFlag, ZoneRegulations } from '../_lib/types';

interface Props {
  regulations?: ZoneRegulations;
}

/**
 * 규제는 틀리면 사람이 손해를 본다.
 * 수집 전 구역(regulations 없음)은 '없다' 고 말하지 않고 블록 자체를 숨긴다.
 */
export default function RegulationBlock({ regulations }: Props) {
  if (!regulations) return null;

  const lp = regulations.land_permit;
  const rows: { label: string; note: string; flag: RegulationFlag; muted: boolean }[] = [
    {
      label: COPY.regLandPermit,
      // 전역 지정은 이 구역의 특성이 아니라 서울 어디나 깔린 배경 조건이다.
      // 같은 무게로 보여주면 구역 단위 지정이 묻힌다.
      note: lp.scope === 'district' ? COPY.regLandPermitDistrict : COPY.regLandPermitNote,
      flag: lp,
      muted: lp.scope === 'district',
    },
    {
      label: COPY.regSpeculation, note: COPY.regSpeculationNote,
      flag: regulations.speculation_zone, muted: false,
    },
  ].filter((r) => r.flag.applies);

  return (
    <div style={{ padding: '18px 24px', borderBottom: '1px solid var(--color-gray-100)' }}>
      <div style={{ fontSize: 15, fontWeight: 700, marginBottom: 10 }}>규제</div>

      {rows.length === 0 && (
        <div style={{ fontSize: 14, color: 'var(--fg-3)' }}>{COPY.regNone}</div>
      )}

      {rows.map((r) => (
        <div key={r.label} style={{ marginBottom: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            <span style={{
              fontSize: 13, fontWeight: 700,
              color: r.muted ? 'var(--fg-3)' : 'var(--color-warning)',
              background: r.muted ? 'var(--color-gray-100)' : 'var(--tint-warning)',
              borderRadius: 4, padding: '2px 6px',
            }}>{r.label}</span>
            {r.flag.as_of && (
              <span className="num" style={{ fontSize: 13, color: 'var(--fg-4)' }}>{r.flag.as_of} 기준</span>
            )}
            {r.flag.source_url && (
              <a
                href={r.flag.source_url} target="_blank" rel="noopener noreferrer"
                style={{
                  display: 'inline-flex', alignItems: 'center', gap: 3, marginLeft: 'auto',
                  fontSize: 13, color: 'var(--fg-3)', textDecoration: 'none',
                }}
              >{COPY.regSource}<ExternalIcon /></a>
            )}
          </div>
          <div style={{ fontSize: 13, color: 'var(--fg-3)', marginTop: 4, lineHeight: 1.6 }}>{r.note}</div>
        </div>
      ))}
    </div>
  );
}

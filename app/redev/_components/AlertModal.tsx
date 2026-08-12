'use client';

import { useState } from 'react';
import { ALERT_ROWS } from '../_lib/constants';
import { CheckIcon } from './icons';

export default function AlertModal({ zoneName, onClose }: { zoneName: string; onClose: () => void }) {
  const [checks, setChecks] = useState<Record<string, boolean>>({ deal: true, py: false, stage: true });

  return (
    <div
      onClick={onClose}
      style={{
        position: 'fixed', inset: 0, background: 'rgba(26,30,35,0.4)', zIndex: 100,
        display: 'flex', alignItems: 'center', justifyContent: 'center',
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{ width: 380, background: '#ffffff', borderRadius: 16, boxShadow: 'var(--shadow-modal)', padding: 24 }}
      >
        <div style={{ fontSize: 20, fontWeight: 700 }}>실거래 알림</div>
        <div style={{ fontSize: 14, color: 'var(--fg-3)', marginTop: 4 }}>{zoneName} · 새 거래가 신고되면 알려드립니다</div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginTop: 16 }}>
          {ALERT_ROWS.map((r) => (
            <div
              key={r.key} className="rv-hover-gray50"
              onClick={() => setChecks((c) => ({ ...c, [r.key]: !c[r.key] }))}
              style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 8px', borderRadius: 8, cursor: 'pointer' }}
            >
              <span style={{
                width: 18, height: 18, borderRadius: 4, display: 'flex', alignItems: 'center',
                justifyContent: 'center', flexShrink: 0,
                background: checks[r.key] ? 'var(--color-primary-400)' : '#ffffff',
                border: `1px solid ${checks[r.key] ? 'var(--color-primary-400)' : 'var(--color-gray-300)'}`,
              }}><CheckIcon /></span>
              <span style={{ fontSize: 15, color: 'var(--fg-1)' }}>{r.label}</span>
            </div>
          ))}
        </div>
        <div style={{ display: 'flex', gap: 8, marginTop: 20 }}>
          <button
            type="button" onClick={onClose} className="rv-hover-gray100"
            style={{
              flex: 1, height: 42, border: '1px solid var(--border-1)', borderRadius: 8, background: '#ffffff',
              color: 'var(--fg-2)', fontSize: 16, fontWeight: 500, cursor: 'pointer', fontFamily: 'var(--font-sans)',
            }}
          >취소</button>
          <button
            type="button" onClick={onClose} className="rv-hover-primary-bg"
            style={{
              flex: 1, height: 42, border: 'none', borderRadius: 8, background: 'var(--color-primary-400)',
              color: '#ffffff', fontSize: 16, fontWeight: 700, cursor: 'pointer', fontFamily: 'var(--font-sans)',
            }}
          >확인</button>
        </div>
      </div>
    </div>
  );
}

'use client';

import { useEffect, useRef } from 'react';
import { STAGE_FILTERS, TYPE_FILTER_GROUPS } from '../_lib/constants';
import { ChevronDown, CheckIcon, ResetIcon } from './icons';

export type StageFilter = (typeof STAGE_FILTERS)[number];

interface Props {
  selTypes: string[];
  onToggleType: (label: string) => void;
  onAllTypes: () => void;
  stageFilter: StageFilter;
  onStageFilter: (s: StageFilter) => void;
  includeEst: boolean;
  onToggleEst: () => void;
  openMenu: 'type' | 'stage' | null;
  onOpenMenu: (m: 'type' | 'stage' | null) => void;
  onReset: () => void;
  cad: boolean;
  onCad: () => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
}

const filterBtn = (active: boolean): React.CSSProperties => ({
  display: 'flex', alignItems: 'center', gap: 6, height: 36, padding: '0 12px',
  border: `1px solid ${active ? 'var(--color-gray-900)' : 'var(--color-gray-200)'}`,
  borderRadius: 8, background: '#ffffff', fontSize: 15, fontWeight: active ? 700 : 500,
  color: 'var(--fg-1)', fontFamily: 'var(--font-sans)', cursor: 'pointer', boxShadow: 'var(--shadow-xs)',
});

export default function MapChrome({
  selTypes, onToggleType, onAllTypes, stageFilter, onStageFilter,
  includeEst, onToggleEst, openMenu, onOpenMenu, onReset, cad, onCad, onZoomIn, onZoomOut,
}: Props) {
  const barRef = useRef<HTMLDivElement | null>(null);
  const allSelected = selTypes.length === 0;

  useEffect(() => {
    if (!openMenu) return;
    const close = (e: MouseEvent) => {
      if (barRef.current && !barRef.current.contains(e.target as Node)) onOpenMenu(null);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [openMenu, onOpenMenu]);

  return (
    <>
      {/* 상단 필터 바 */}
      <div ref={barRef} style={{ position: 'absolute', top: 12, left: 12, display: 'flex', alignItems: 'center', gap: 8, zIndex: 5 }}>
        <button
          type="button" onClick={onReset} title="초기화" className="rv-hover-gray100"
          style={{
            width: 36, height: 36, display: 'flex', alignItems: 'center', justifyContent: 'center',
            border: '1px solid var(--border-1)', borderRadius: 8, background: '#ffffff',
            cursor: 'pointer', boxShadow: 'var(--shadow-xs)',
          }}
        ><ResetIcon /></button>

        {/* 사업유형 */}
        <div style={{ position: 'relative' }}>
          <button
            type="button" onClick={() => onOpenMenu(openMenu === 'type' ? null : 'type')}
            style={filterBtn(!allSelected)}
          >
            {allSelected ? '사업유형' : selTypes.length === 1 ? selTypes[0] : `사업유형 ${selTypes.length}`}
            <ChevronDown />
          </button>
          {openMenu === 'type' && (
            <div style={{
              position: 'absolute', top: 42, left: 0, background: '#ffffff',
              border: '1px solid var(--border-1)', borderRadius: 8, boxShadow: 'var(--shadow-lg)',
              padding: '14px 16px 16px', width: 320,
            }}>
              <div
                onClick={onAllTypes}
                style={{
                  display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer',
                  paddingBottom: 12, borderBottom: '1px solid var(--color-gray-100)',
                }}
              >
                <span style={{
                  width: 18, height: 18, borderRadius: 4, display: 'flex', alignItems: 'center',
                  justifyContent: 'center', flexShrink: 0,
                  background: allSelected ? 'var(--color-primary-400)' : '#ffffff',
                  border: `1px solid ${allSelected ? 'var(--color-primary-400)' : 'var(--color-gray-300)'}`,
                }}><CheckIcon /></span>
                <span style={{ fontSize: 15, fontWeight: allSelected ? 700 : 500, color: 'var(--fg-1)' }}>전체</span>
              </div>
              {TYPE_FILTER_GROUPS.map((g) => (
                <div key={g.name} style={{ marginTop: 12 }}>
                  <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--fg-3)', marginBottom: 8 }}>{g.name}</div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                    {g.items.map((it) => {
                      const sel = selTypes.includes(it.label);
                      return (
                        <button
                          key={it.label} type="button" onClick={() => onToggleType(it.label)}
                          style={{
                            display: 'inline-flex', alignItems: 'center', gap: 6, height: 28, padding: '0 10px',
                            borderRadius: 6, border: `1px solid ${sel ? it.c : 'var(--color-gray-200)'}`,
                            background: sel ? `${it.c}14` : '#ffffff', fontSize: 14, fontWeight: sel ? 700 : 500,
                            color: 'var(--fg-1)', fontFamily: 'var(--font-sans)', cursor: 'pointer',
                            letterSpacing: '-0.01em', transition: 'all 120ms',
                          }}
                        >
                          <span style={{ width: 8, height: 8, borderRadius: '50%', background: it.c, flexShrink: 0 }} />
                          {it.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* 진행단계 */}
        <div style={{ position: 'relative' }}>
          <button
            type="button" onClick={() => onOpenMenu(openMenu === 'stage' ? null : 'stage')}
            style={filterBtn(stageFilter !== '전체 단계')}
          >
            {stageFilter === '전체 단계' ? '진행단계' : stageFilter}
            <ChevronDown />
          </button>
          {openMenu === 'stage' && (
            <div style={{
              position: 'absolute', top: 42, left: 0, background: '#ffffff',
              border: '1px solid var(--border-1)', borderRadius: 8, boxShadow: 'var(--shadow-lg)',
              padding: 4, minWidth: 150,
            }}>
              {STAGE_FILTERS.map((t) => (
                <div
                  key={t} className="rv-hover-gray50"
                  onClick={() => { onStageFilter(t); onOpenMenu(null); }}
                  style={{
                    display: 'flex', alignItems: 'center', gap: 8, padding: '8px 12px', borderRadius: 6,
                    fontSize: 15, cursor: 'pointer', fontWeight: stageFilter === t ? 700 : 500, color: 'var(--fg-1)',
                  }}
                >{t}</div>
              ))}
            </div>
          )}
        </div>

        {/* 경계 추정 포함 */}
        <div
          onClick={onToggleEst}
          style={{
            display: 'flex', alignItems: 'center', gap: 7, height: 36, padding: '0 12px',
            border: '1px solid var(--border-1)', borderRadius: 8, background: '#ffffff',
            cursor: 'pointer', boxShadow: 'var(--shadow-xs)',
          }}
        >
          <span style={{ fontSize: 15, color: 'var(--fg-2)' }}>경계 추정 포함</span>
          <div style={{
            width: 32, height: 18, borderRadius: 9, position: 'relative', flexShrink: 0,
            background: includeEst ? 'var(--color-primary-400)' : 'var(--color-gray-300)',
            transition: 'background 120ms',
          }}>
            <div style={{
              position: 'absolute', top: 2, left: includeEst ? 16 : 2, width: 14, height: 14,
              borderRadius: '50%', background: '#ffffff', boxShadow: '0 1px 2px rgba(26,30,35,0.2)',
              transition: 'left 120ms',
            }} />
          </div>
        </div>
      </div>

      {/* 우상단 컨트롤 */}
      <div style={{
        position: 'absolute', top: 12, right: 12, display: 'flex', flexDirection: 'column',
        alignItems: 'flex-end', gap: 8, zIndex: 5,
      }}>
        <div style={{
          display: 'flex', flexDirection: 'column', background: '#ffffff',
          border: '1px solid var(--border-1)', borderRadius: 8, boxShadow: 'var(--shadow-xs)', overflow: 'hidden',
        }}>
          <button type="button" onClick={onZoomIn} aria-label="확대" className="rv-hover-gray100"
            style={{ width: 36, height: 36, border: 'none', background: '#ffffff', fontSize: 20, color: 'var(--fg-2)', cursor: 'pointer', fontFamily: 'var(--font-sans)' }}>+</button>
          <div style={{ height: 1, background: 'var(--border-1)' }} />
          <button type="button" onClick={onZoomOut} aria-label="축소" className="rv-hover-gray100"
            style={{ width: 36, height: 36, border: 'none', background: '#ffffff', fontSize: 20, color: 'var(--fg-2)', cursor: 'pointer', fontFamily: 'var(--font-sans)' }}>−</button>
        </div>
        <button
          type="button" onClick={onCad}
          style={{
            padding: '8px 12px', borderRadius: 8, fontSize: 14, fontFamily: 'var(--font-sans)',
            cursor: 'pointer', boxShadow: 'var(--shadow-xs)', transition: 'all 120ms',
            border: `1px solid ${cad ? 'var(--color-gray-900)' : 'var(--color-gray-200)'}`,
            background: cad ? '#1a1e23' : '#ffffff',
            color: cad ? '#ffffff' : 'var(--color-gray-700)', fontWeight: cad ? 700 : 500,
          }}
        >지적편집도</button>
      </div>

      {/* 좌하단 범례 */}
      <div style={{
        position: 'absolute', left: 16, bottom: 16, background: '#ffffff',
        border: '1px solid var(--border-1)', borderRadius: 8, padding: '12px 14px',
        fontSize: 13, color: 'var(--fg-2)', zIndex: 5,
      }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'auto auto', gap: '5px 14px' }}>
          {[
            ['#D93843', '신통기획'], ['#E8963A', '지역주택'],
            ['#2F9E5B', '모아타운'], ['#A96A00', '역세권'],
            ['#3B6FD4', '재건축'], ['#7A5FD0', '가로주택'],
          ].map(([c, label]) => (
            <div key={label} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <span style={{ width: 10, height: 10, borderRadius: 2, background: c }} />{label}
            </div>
          ))}
        </div>
        <div style={{ height: 1, background: 'var(--border-1)', margin: '9px 0' }} />
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 5 }}>
          <span style={{ width: 14, borderTop: '2px dashed var(--color-gray-400)' }} />고시 전 경계 추정
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <span style={{
            width: 8, height: 8, borderRadius: '50%', background: 'var(--color-info)',
            border: '2px solid #ffffff', boxShadow: '0 0 0 1px var(--border-1)',
          }} />최근 12개월 실거래
        </div>
      </div>
    </>
  );
}

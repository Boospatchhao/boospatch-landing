'use client';

import { BIZ_TYPE, BIZ_TYPE_SHORT, COPY } from '../_lib/constants';
import { areaM2, households, persons } from '../_lib/format';
import BizBrief from './BizBrief';
import ListingsTab from './ListingsTab';
import RegulationBlock from './RegulationBlock';
import StageTimeline from './StageTimeline';
import TradeTable from './TradeTable';
import { CloseIcon } from './icons';
import type { Zone, ZoneBrief, ZoneListing, ZoneTrade } from '../_lib/types';

interface Props {
  zone: Zone;
  trades: ZoneTrade[] | undefined;
  brief: ZoneBrief | null;
  listings: ZoneListing[];
  collectedAt: string | null;
  loadingTrades: boolean;
  loadingBrief: boolean;
  loadingListings: boolean;
  isMember: boolean;
  onClose: () => void;
  onOpenBriefModal: () => void;
  onOpenAlert: () => void;
  onOpenAnalyzer: () => void;
}

export default function ZoneDetailPanel({
  zone, trades, brief, listings, collectedAt,
  loadingTrades, loadingBrief, loadingListings, isMember,
  onClose, onOpenBriefModal, onOpenAlert, onOpenAnalyzer,
}: Props) {
  const t = BIZ_TYPE[zone.biz_type];
  const est = zone.boundary_kind === 'estimated';
  const cur = zone.progress.current_status;

  return (
    <div
      data-screen-label="구역 상세"
      style={{
        position: 'absolute', top: 0, right: 0, width: 420, height: '100%', background: '#ffffff',
        boxShadow: '-8px 0 24px rgba(26,30,35,0.10)', zIndex: 20, display: 'flex', flexDirection: 'column',
        animation: 'redevPanelIn 320ms cubic-bezier(0.16,1,0.3,1)',
      }}
    >
      <div style={{ padding: '20px 24px 16px', borderBottom: '1px solid var(--border-1)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{
            fontSize: 13, fontWeight: 700, color: '#ffffff', background: t.color,
            borderRadius: 4, padding: '2px 6px', flexShrink: 0,
          }}>{BIZ_TYPE_SHORT[zone.biz_type]}</span>
          <span style={{ fontSize: 20, fontWeight: 700, flex: 1 }}>{zone.name}</span>
          <button
            type="button" onClick={onClose} aria-label="닫기" className="rv-hover-gray100"
            style={{
              width: 28, height: 28, display: 'flex', alignItems: 'center', justifyContent: 'center',
              border: 'none', background: 'none', cursor: 'pointer', borderRadius: 6,
            }}
          ><CloseIcon /></button>
        </div>
        <div className="num" style={{ fontSize: 14, color: 'var(--fg-3)', marginTop: 4 }}>
          {cur.label}{cur.date ? ` · ${cur.date}` : ''}{est ? ` · ${COPY.estBoundary}` : ''}
        </div>
      </div>

      <div className="rv-scroll">
        <div style={{
          display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', padding: '16px 24px',
          borderBottom: '1px solid var(--color-gray-100)',
        }}>
          {[
            ['구역면적', areaM2(zone.summary.area_m2, est)],
            ['토지등소유자', persons(zone.summary.owners)],
            ['공급세대', households(zone.summary.supply)],
          ].map(([k, v]) => (
            <div key={k}>
              <div style={{ fontSize: 13, color: 'var(--fg-3)' }}>{k}</div>
              <div className="num" style={{ fontSize: 16, fontWeight: 700, marginTop: 3 }}>{v}</div>
            </div>
          ))}
        </div>

        <StageTimeline
          bizType={zone.biz_type}
          progress={zone.progress}
          color={t.color}
          rightsBaseDate={zone.summary.rights_base_date}
          transferRestricted={brief?.mode === 'C' && brief.confirmed?.transfer_restricted}
        />

        <RegulationBlock regulations={zone.regulations} />

        <TradeTable trades={trades ?? []} loading={loadingTrades} onAlert={onOpenAlert} />

        <BizBrief brief={brief} loading={loadingBrief} onOpenModal={onOpenBriefModal} />

        <ListingsTab
          items={listings}
          collectedAt={collectedAt}
          loading={loadingListings}
          isMember={isMember}
          onOpenAnalyzer={onOpenAnalyzer}
          onOpenBrief={onOpenBriefModal}
          onAlert={onOpenAlert}
        />
      </div>
    </div>
  );
}

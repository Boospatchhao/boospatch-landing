'use client';
/* 임대료 관리 화면 (다음 작업 [5]): 제보 검수 + 현장조사 입력
   · 제보 검수: 대기 중인 제보를 보고, 전용면적·구분·조사일을 넣어 반영하거나 반려해요
   · 현장조사 입력: 건물을 찾아 층·면적·보증금·월세·관리비·구분·조사일·조사 방식을 넣어요
   · 넣은 값은 상세 화면 임대료 블록에 바로 반영되고, 지도 동 통계는 다음 매일 수집 때 반영돼요 */
/* eslint-disable @typescript-eslint/no-explicit-any */
import { useCallback, useEffect, useState } from 'react';
import { monthly, rentPpy, won } from '../../_lib/format';

type Band = 'B' | '1' | '2' | '3+';
const BAND: Record<Band, string> = { B: '지하', '1': '1층', '2': '2층', '3+': '3층 이상' };
const BAND_ORDER: Band[] = ['B', '1', '2', '3+'];   // 객체 키 순서는 숫자 키가 먼저라 따로 둔다
const METHODS = ['현장 방문', '중개사 확인', '임차인 확인'];
const T = {
  title: '임대료 관리', login: '관리자 토큰', enter: '들어가기', wrong: '토큰이 맞지 않아요', locked: '여러 번 틀려서 15분 동안 잠겼어요. 잠시 뒤 다시 해 주세요', logout: '나가기',
  tabReports: '제보 검수', tabSurvey: '현장조사 입력',
  status: { pending: '대기', applied: '반영', rejected: '반려' } as Record<string, string>,
  noReports: '이 상태의 제보가 없어요',
  reportLine: (r: any) => [BAND[r.floor_band as Band], r.deposit != null ? `보증금 ${won(r.deposit)}` : null, `월세 ${monthly(r.rent)}`,
    r.fee != null ? `관리비 ${monthly(r.fee)}` : null, r.contract_ym ? `계약 ${r.contract_ym}` : null].filter(Boolean).join(' · '),
  received: (iso: string) => `접수 ${iso.slice(0, 10)}`,
  area: '전용면적 (㎡)', basis: '구분', contract: '실계약', asking: '호가', surveyDate: '조사일', surveyor: '확인한 사람',
  apply: '반영', reject: '반려', confirmReject: '이 제보를 반려할까요. 되돌릴 수 없어요',
  applyNote: '제보에는 면적이 없어서, 전용면적을 확인해 넣어야 평당 월세를 계산할 수 있어요',
  search: '지번, 건물명, 도로명', none: '찾는 건물이 없어요',
  band: '층', deposit: '보증금 (만 원)', rent: '월세 (만 원)', fee: '관리비 (만 원)', method: '조사 방식', contractYm: '계약 시기',
  save: '넣기', saved: '넣었어요', remove: '지우기', confirmRemove: '이 조사를 지울까요',
  recent: '최근 넣은 조사', thisBuilding: '이 건물 조사', noSurveys: '아직 넣은 조사가 없어요',
  ppy: (v: number) => `평당 ${rentPpy(v)}`,
  reflect: '상세 화면 임대료에는 바로, 지도 동 통계에는 다음 매일 수집 때 반영돼요',
  fail: (f: string) => `넣지 못했어요 (${FIELD[f] ?? f})`,
};
const FIELD: Record<string, string> = {
  area: '전용면적', rent: '월세', deposit: '보증금', fee: '관리비', basis: '구분', surveyDate: '조사일', method: '조사 방식',
  contractYm: '계약 시기', surveyor: '확인한 사람', band: '층', buildingId: '건물', report: '이미 처리한 제보',
};
const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
const addr = (b: any) => (b ? `${b.jibun_addr ?? b.jibun}${b.name ? ` · ${b.name}` : ''}` : '건물 정보 없음');

export default function RentAdmin({ authed: initial }: { authed: boolean }) {
  const [authed, setAuthed] = useState(initial);
  const [token, setToken] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [tab, setTab] = useState<'reports' | 'survey'>('reports');

  if (!authed) {
    return (
      <main className="office-root o-admin">
        <h1 className="o-lg o-b7">{T.title}</h1>
        <form className="o-col" style={{ gap: 'var(--space-2)', maxWidth: 360, marginTop: 'var(--space-4)' }} onSubmit={async (e) => {
          e.preventDefault();
          const r = await fetch('/api/office/admin/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token }) });
          if (r.ok) { setAuthed(true); setErr(null); } else setErr(r.status === 429 ? T.locked : T.wrong);
        }}>
          <label className="o-xs o-b6" htmlFor="tok">{T.login}</label>
          <input id="tok" className="o-input" type="password" autoComplete="off" value={token} onChange={(e) => setToken(e.target.value)} />
          <button type="submit" className="o-btn dark">{T.enter}</button>
          {err && <p className="o-sm" role="alert" style={{ color: 'var(--destructive)' }}>{err}</p>}
        </form>
      </main>
    );
  }
  return (
    <main className="office-root o-admin">
      <div className="o-row o-between"><h1 className="o-lg o-b7">{T.title}</h1>
        <button type="button" className="o-link" onClick={async () => { await fetch('/api/office/admin/login', { method: 'DELETE' }); setAuthed(false); }}>{T.logout}</button></div>
      <p className="o-xs o-mf" style={{ marginTop: 'var(--space-2)' }}>{T.reflect}</p>
      <span className="o-seg" role="group" aria-label={T.title} style={{ marginTop: 'var(--space-4)' }}>
        <button type="button" aria-pressed={tab === 'reports'} onClick={() => setTab('reports')}>{T.tabReports}</button>
        <button type="button" aria-pressed={tab === 'survey'} onClick={() => setTab('survey')}>{T.tabSurvey}</button>
      </span>
      {tab === 'reports' ? <Reports /> : <SurveyInput />}
    </main>
  );
}

function Reports() {
  const [status, setStatus] = useState('pending');
  const [data, setData] = useState<{ counts: Record<string, number>; reports: any[] } | null>(null);
  const [open, setOpen] = useState<number | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const load = useCallback(() => {
    fetch(`/api/office/admin/rent?view=reports&status=${status}`).then((r) => r.json()).then(setData).catch(() => {});
  }, [status]);
  useEffect(load, [load]);

  const post = async (body: object) => {
    const r = await fetch('/api/office/admin/rent', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    if (!r.ok) { setErr(T.fail((await r.json().catch(() => ({}))).error ?? String(r.status))); return false; }
    setErr(null); setOpen(null); load(); return true;
  };
  return (
    <section style={{ marginTop: 'var(--space-4)' }}>
      <span className="o-seg">
        {(['pending', 'applied', 'rejected'] as const).map((s) => (
          <button key={s} type="button" aria-pressed={status === s} onClick={() => { setStatus(s); setOpen(null); }}>
            {T.status[s]} {data?.counts?.[s] ?? 0}
          </button>
        ))}
      </span>
      {err && <p className="o-sm" role="alert" style={{ color: 'var(--destructive)', marginTop: 'var(--space-2)' }}>{err}</p>}
      {!data ? null : !data.reports.length ? <p className="o-sm o-mf" style={{ marginTop: 'var(--space-4)' }}>{T.noReports}</p> : (
        <ul className="o-admin-rows">
          {data.reports.map((r) => (
            <li key={r.id}>
              <div className="o-row o-between" style={{ gap: 'var(--space-3)', alignItems: 'flex-start' }}>
                <div style={{ minWidth: 0 }}>
                  <a className="o-b6 o-sm" href={`/office/b/${r.building_id}`} target="_blank" rel="noreferrer">{addr(r.building)}</a>
                  <p className="o-sm">{T.reportLine(r)}</p>
                  <p className="o-xs o-mf">{T.received(r.created_at)} · #{r.id}</p>
                </div>
                {status === 'pending' && open !== r.id && (
                  <div className="o-row" style={{ gap: 'var(--space-2)', flexShrink: 0 }}>
                    <button type="button" className="o-btn dark" onClick={() => setOpen(r.id)}>{T.apply}</button>
                    <button type="button" className="o-btn" onClick={() => { if (window.confirm(T.confirmReject)) post({ action: 'reject', reportId: r.id }); }}>{T.reject}</button>
                  </div>
                )}
              </div>
              {open === r.id && (
                <form className="o-admin-form" onSubmit={(e) => {
                  e.preventDefault();
                  const f = new FormData(e.currentTarget);
                  post({ action: 'apply', reportId: r.id, area: f.get('area'), basis: f.get('basis'), surveyDate: f.get('surveyDate'), surveyor: f.get('surveyor') });
                }}>
                  <p className="o-xs o-mf" style={{ gridColumn: '1 / -1' }}>{T.applyNote}</p>
                  <label>{T.area}<input name="area" className="o-input" inputMode="decimal" required /></label>
                  <label>{T.surveyDate}<input name="surveyDate" type="date" className="o-input" defaultValue={today()} required /></label>
                  <fieldset><legend>{T.basis}</legend>
                    <label><input type="radio" name="basis" value="contract" defaultChecked /> {T.contract}</label>
                    <label><input type="radio" name="basis" value="asking" /> {T.asking}</label>
                  </fieldset>
                  <label>{T.surveyor}<input name="surveyor" className="o-input" maxLength={40} required /></label>
                  <div className="o-row" style={{ gap: 'var(--space-2)', gridColumn: '1 / -1' }}>
                    <button type="submit" className="o-btn dark">{T.apply}</button>
                    <button type="button" className="o-btn" onClick={() => setOpen(null)}>×</button>
                  </div>
                </form>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function SurveyInput() {
  const [q, setQ] = useState('');
  const [items, setItems] = useState<any[]>([]);
  const [sel, setSel] = useState<{ id: number; label: string } | null>(null);
  const [rows, setRows] = useState<any[]>([]);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [n, setN] = useState(0);
  useEffect(() => {
    if (q.trim().length < 2) return;
    const ac = new AbortController();
    const t = setTimeout(() => fetch(`/api/office/admin/rent?q=${encodeURIComponent(q)}`, { signal: ac.signal }).then((r) => r.json()).then((d) => setItems(d.items ?? [])).catch(() => {}), 200);
    return () => { clearTimeout(t); ac.abort(); };
  }, [q]);
  useEffect(() => {
    fetch(`/api/office/admin/rent?view=surveys${sel ? `&buildingId=${sel.id}` : ''}`).then((r) => r.json()).then((d) => setRows(d.surveys ?? [])).catch(() => {});
  }, [sel, n]);

  const save = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!sel) return;
    const form = e.currentTarget;
    const f = Object.fromEntries(new FormData(form).entries());
    const r = await fetch('/api/office/admin/rent', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'survey', buildingId: sel.id, ...f }) });
    if (!r.ok) { setMsg({ ok: false, text: T.fail((await r.json().catch(() => ({}))).error ?? String(r.status)) }); return; }
    setMsg({ ok: true, text: T.saved });
    // 같은 건물의 다른 층을 이어서 넣기 쉽게 숫자 칸만 비운다 (조사일·방식·확인한 사람은 그대로)
    for (const k of ['area', 'deposit', 'rent', 'fee', 'contractYm']) {
      const el = form.elements.namedItem(k);
      if (el instanceof HTMLInputElement) el.value = '';
    }
    setN((x) => x + 1);
  };
  const remove = async (id: number) => {
    if (!window.confirm(T.confirmRemove)) return;
    await fetch(`/api/office/admin/rent?id=${id}`, { method: 'DELETE' });
    setN((x) => x + 1);
  };
  return (
    <section style={{ marginTop: 'var(--space-4)' }}>
      {!sel && (
        <>
          <label className="o-sr" htmlFor="q">{T.search}</label>
          <input id="q" className="o-input" placeholder={T.search} value={q} onChange={(e) => setQ(e.target.value)} />
          {q.trim().length >= 2 && (
            <ul className="o-admin-list">
              {items.length ? items.map((it) => (
                <li key={it.buildingId ?? it.label}><button type="button" onClick={() => { if (it.buildingId) { setSel({ id: it.buildingId, label: it.label }); setQ(''); setMsg(null); } }}>
                  <b>{it.label}</b>{it.sub && <span className="o-xs o-mf"> {it.sub}</span>}</button></li>
              )) : <li className="o-sm o-mf" style={{ padding: 'var(--space-2) var(--space-3)' }}>{T.none}</li>}
            </ul>
          )}
        </>
      )}
      {sel && (
        <>
          <div className="o-row o-between"><h2 className="o-base o-b7">{sel.label} <span className="o-xs o-mf">#{sel.id}</span></h2>
            <button type="button" className="o-link" onClick={() => { setSel(null); setMsg(null); }}>×</button></div>
          <form className="o-admin-form" onSubmit={save}>
            <fieldset style={{ gridColumn: '1 / -1', flexWrap: 'wrap' }}><legend>{T.band}</legend>
              {BAND_ORDER.map((b) => <label key={b}><input type="radio" name="band" value={b} defaultChecked={b === '1'} /> {BAND[b]}</label>)}
            </fieldset>
            <label>{T.area}<input name="area" className="o-input" inputMode="decimal" required /></label>
            <label>{T.deposit}<input name="deposit" className="o-input" inputMode="numeric" /></label>
            <label>{T.rent}<input name="rent" className="o-input" inputMode="numeric" required /></label>
            <label>{T.fee}<input name="fee" className="o-input" inputMode="numeric" /></label>
            <fieldset><legend>{T.basis}</legend>
              <label><input type="radio" name="basis" value="contract" defaultChecked /> {T.contract}</label>
              <label><input type="radio" name="basis" value="asking" /> {T.asking}</label>
            </fieldset>
            <label>{T.contractYm}<input name="contractYm" type="month" className="o-input" /></label>
            <label>{T.surveyDate}<input name="surveyDate" type="date" className="o-input" defaultValue={today()} required /></label>
            <label>{T.method}<select name="method" className="o-input" defaultValue={METHODS[0]}>{METHODS.map((m) => <option key={m}>{m}</option>)}</select></label>
            <label>{T.surveyor}<input name="surveyor" className="o-input" maxLength={40} required /></label>
            <div className="o-row" style={{ gap: 'var(--space-3)', gridColumn: '1 / -1', alignItems: 'center' }}>
              <button type="submit" className="o-btn dark">{T.save}</button>
              {msg && <span className="o-sm" role={msg.ok ? 'status' : 'alert'} style={{ color: msg.ok ? 'var(--primary)' : 'var(--destructive)' }}>{msg.text}</span>}
            </div>
          </form>
        </>
      )}
      <h3 className="o-sm o-b7" style={{ marginTop: 'var(--space-5)' }}>{sel ? T.thisBuilding : T.recent}</h3>
      {!rows.length ? <p className="o-sm o-mf" style={{ marginTop: 'var(--space-2)' }}>{T.noSurveys}</p> : (
        <ul className="o-admin-rows">
          {rows.map((s) => (
            <li key={s.id} className="o-row o-between" style={{ gap: 'var(--space-3)', alignItems: 'flex-start' }}>
              <div style={{ minWidth: 0 }}>
                {!sel && <a className="o-b6 o-sm" href={`/office/b/${s.building_id}`} target="_blank" rel="noreferrer">{addr(s.building)}</a>}
                <p className="o-sm">
                  {BAND[s.floor_band as Band]} · {s.area}㎡ · {s.deposit != null ? `보증금 ${won(s.deposit)} · ` : ''}월세 {monthly(s.rent)}
                  {s.fee != null ? ` · 관리비 ${monthly(s.fee)}` : ''} · <b>{T.ppy(s.rent_ppy)}</b>
                </p>
                <p className="o-xs o-mf">
                  {s.basis === 'contract' ? T.contract : T.asking} · {s.survey_date} · {s.method}{s.contract_ym ? ` · 계약 ${s.contract_ym}` : ''} · {s.surveyor}{s.report_id ? ` · 제보 #${s.report_id}` : ''}
                </p>
              </div>
              <button type="button" className="o-link" style={{ flexShrink: 0 }} onClick={() => remove(s.id)}>{T.remove}</button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

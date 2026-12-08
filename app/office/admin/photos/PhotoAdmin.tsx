'use client';
/* 건물 사진 관리 화면 (기획서 13-2): 건물 검색 → 이미지 올리기(여러 장) → 대표 사진 고르기 */
import { useEffect, useState } from 'react';

interface Item { label: string; sub: string | null; buildingId: number | null }
interface Photo {
  id: number; thumbUrl: string; detailUrl: string; shotDate: string | null; source: 'field' | 'map_service';
  sourceNote: string | null; isFront: boolean; isPrimary: boolean; uploader: string; createdAt: string;
}
const T = {
  title: '건물 사진 관리', login: '관리자 토큰', enter: '들어가기', wrong: '토큰이 맞지 않아요', locked: '여러 번 틀려서 15분 동안 잠겼어요. 잠시 뒤 다시 해 주세요', logout: '나가기',
  search: '지번, 건물명, 도로명', none: '찾는 건물이 없어요',
  file: '이미지 (JPG, PNG, WebP, 15MB 이하)', date: '촬영 또는 캡처 날짜', source: '출처 구분', field: '현장 촬영', map: '지도 서비스 화면',
  note: '출처 표기 (지도 서비스 화면이면 서비스 이름)', front: '정문이 보이는 사진', uploader: '등록자', upload: '올리기', uploading: '올리는 중',
  primary: '대표 사진', makePrimary: '대표로', remove: '지우기', confirmRemove: '이 사진을 지울까요',
  empty: '아직 올린 사진이 없어요', fail: (e: string) => `올리지 못했어요 (${e})`,
  rule: '지도 서비스(거리뷰 등) 화면은 이용약관에서 허용되는 범위를 확인한 뒤에만 올려 주세요. 이 화면은 자동으로 캡처하거나 수집하지 않아요',
};

export default function PhotoAdmin({ authed: initial }: { authed: boolean }) {
  const [authed, setAuthed] = useState(initial);
  const [token, setToken] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [items, setItems] = useState<Item[]>([]);
  const [sel, setSel] = useState<{ id: number; label: string } | null>(null);
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [busy, setBusy] = useState(false);
  const [n, setN] = useState(0);

  useEffect(() => {
    if (!authed || q.trim().length < 2) return;
    const ac = new AbortController();
    const t = setTimeout(() => fetch(`/api/office/admin/photos?q=${encodeURIComponent(q)}`, { signal: ac.signal }).then((r) => r.json()).then((d) => setItems(d.items ?? [])).catch(() => {}), 200);
    return () => { clearTimeout(t); ac.abort(); };
  }, [q, authed]);
  useEffect(() => {
    if (!sel) return;
    fetch(`/api/office/admin/photos?buildingId=${sel.id}`).then((r) => r.json()).then((d) => setPhotos(d.photos ?? [])).catch(() => {});
  }, [sel, n]);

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

  const shown = q.trim().length >= 2 ? items : [];
  const upload = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!sel) return;
    const fd = new FormData(e.currentTarget);
    fd.set('buildingId', String(sel.id));
    fd.set('isFront', fd.get('isFront') ? '1' : '0');
    setBusy(true); setErr(null);
    const r = await fetch('/api/office/admin/photos', { method: 'POST', body: fd });
    setBusy(false);
    if (!r.ok) { setErr(T.fail((await r.json().catch(() => ({}))).error ?? r.status)); return; }
    (e.target as HTMLFormElement).reset();
    setN((x) => x + 1);
  };
  const act = async (id: number, how: 'primary' | 'remove') => {
    if (how === 'remove' && !window.confirm(T.confirmRemove)) return;
    await fetch(`/api/office/admin/photos/${id}`, how === 'primary'
      ? { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ primary: true }) } : { method: 'DELETE' });
    setN((x) => x + 1);
  };

  return (
    <main className="office-root o-admin">
      <div className="o-row o-between"><h1 className="o-lg o-b7">{T.title}</h1>
        <button type="button" className="o-link" onClick={async () => { await fetch('/api/office/admin/login', { method: 'DELETE' }); setAuthed(false); }}>{T.logout}</button></div>
      <p className="o-xs o-mf" style={{ marginTop: 'var(--space-2)' }}>{T.rule}</p>
      <label className="o-sr" htmlFor="q">{T.search}</label>
      <input id="q" className="o-input" placeholder={T.search} value={q} onChange={(e) => setQ(e.target.value)} style={{ marginTop: 'var(--space-4)' }} />
      {q.trim().length >= 2 && !sel && (
        <ul className="o-admin-list">
          {shown.length ? shown.map((it) => (
            <li key={it.buildingId}><button type="button" onClick={() => { if (it.buildingId) { setSel({ id: it.buildingId, label: it.label }); setQ(''); } }}>
              <b>{it.label}</b>{it.sub && <span className="o-xs o-mf"> {it.sub}</span>}</button></li>
          )) : <li className="o-sm o-mf">{T.none}</li>}
        </ul>
      )}
      {sel && (
        <section style={{ marginTop: 'var(--space-5)' }}>
          <div className="o-row o-between"><h2 className="o-base o-b7">{sel.label} <span className="o-xs o-mf">#{sel.id}</span></h2>
            <button type="button" className="o-link" onClick={() => { setSel(null); setPhotos([]); }}>×</button></div>
          <form className="o-admin-form" onSubmit={upload}>
            <label>{T.file}<input name="file" type="file" accept="image/jpeg,image/png,image/webp" required /></label>
            <label>{T.date}<input name="shotDate" type="date" className="o-input" /></label>
            <fieldset><legend>{T.source}</legend>
              <label><input type="radio" name="source" value="field" defaultChecked /> {T.field}</label>
              <label><input type="radio" name="source" value="map_service" /> {T.map}</label>
            </fieldset>
            <label>{T.note}<input name="sourceNote" className="o-input" maxLength={80} /></label>
            <label className="o-row" style={{ gap: 6 }}><input name="isFront" type="checkbox" defaultChecked /> {T.front}</label>
            <label>{T.uploader}<input name="uploader" className="o-input" maxLength={40} required /></label>
            <button type="submit" className="o-btn dark" disabled={busy}>{busy ? T.uploading : T.upload}</button>
            {err && <p className="o-sm" role="alert" style={{ color: 'var(--destructive)' }}>{err}</p>}
          </form>
          {!photos.length ? <p className="o-sm o-mf" style={{ marginTop: 'var(--space-4)' }}>{T.empty}</p> : (
            <ul className="o-admin-photos">
              {photos.map((p) => (
                <li key={p.id} className={p.isPrimary ? 'primary' : undefined}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={p.detailUrl} alt="" />
                  <div className="o-xs">
                    {p.isPrimary && <b>{T.primary} · </b>}{p.source === 'field' ? T.field : T.map}{p.sourceNote ? ` (${p.sourceNote})` : ''}
                    {p.shotDate ? ` · ${p.shotDate}` : ''}{p.isFront ? ' · 정문' : ''} · {p.uploader}
                  </div>
                  <div className="o-row" style={{ gap: 'var(--space-3)' }}>
                    {!p.isPrimary && <button type="button" className="o-link" onClick={() => act(p.id, 'primary')}>{T.makePrimary}</button>}
                    <button type="button" className="o-link" onClick={() => act(p.id, 'remove')}>{T.remove}</button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </main>
  );
}

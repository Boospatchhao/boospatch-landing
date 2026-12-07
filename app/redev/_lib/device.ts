'use client';
/* 기기 ID — 계정이 없어(기획서 공개 정책) 알림 구독·가정값 저장의 주인은 브라우저다.
   난수 하나를 localStorage 에 두고 서버에는 그 값만 보낸다. 개인정보가 아니다. */
const KEY = 'redev.device';

export function deviceId(): string {
  try {
    const have = window.localStorage.getItem(KEY);
    if (have) return have;
    const id = (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`).replace(/[^A-Za-z0-9_-]/g, '').slice(0, 48);
    window.localStorage.setItem(KEY, id);
    return id;
  } catch {
    return 'anonymous';
  }
}

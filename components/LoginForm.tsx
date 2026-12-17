'use client';
import { useTenantPresentation } from '@/components/taas/TenantPresentation';
import { useState } from 'react';
import { canAccessPortal, loginDestination, type LoginPortal } from '@/utils/loginPortal';
import { purgeLocalCaches } from '@/utils/cockpitClientAuth';

export function LoginForm({
  initialPortal = 'driver',
  allowDevQuickLogin = false,
}: {
  initialPortal?: LoginPortal;
  allowDevQuickLogin?: boolean;
}) {
  const brand = useTenantPresentation();
  const role: LoginPortal = initialPortal;
  const [needsMfa, setNeedsMfa] = useState(false);
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [secret, setSecret] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const isHq = role === 'hq' || role === 'representative';

  async function handleQuickLogin(target: 'driver' | 'admin') {
    if (loading || brand || !allowDevQuickLogin || target !== (isHq ? 'admin' : 'driver')) return;
    setLoading(true);
    setError('');
    const targetPortal: LoginPortal = target === 'driver' ? 'driver' : role;

    try {
      const res = await fetch('/api/auth/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'dev_switch', target }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error || '개발용 빠른 로그인을 사용할 수 없습니다.');
      purgeLocalCaches();
      if (!canAccessPortal(data.session || {}, targetPortal)) {
        throw new Error('선택한 로그인 권한을 확인해 주세요.');
      }
      const next = new URLSearchParams(window.location.search).get('next');
      window.location.assign(loginDestination(data.session, next));
    } catch (err) {
      setError(err instanceof Error ? err.message : '로그인 연결에 실패했습니다.');
    } finally {
      setLoading(false);
    }
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    // The tenant password/MFA API is not released. Never post tenant credentials to legacy auth.
    if (loading || brand) return;
    setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/auth/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password: secret, ...(needsMfa ? { code } : {}), portal: role }),
      });
      const data = await res.json();
      if (res.status === 403 && data.code === 'MFA_REQUIRED') {
        setNeedsMfa(true);
        setCode('');
        setError('인증 앱의 6자리 번호를 입력해 주세요.');
        return;
      }
      if (!res.ok || !data.ok) throw new Error(data.error || '로그인에 실패했습니다.');
      purgeLocalCaches();
      if (!canAccessPortal(data.session || {}, role)) throw new Error('선택한 로그인 권한을 확인해 주세요.');
      const next = new URLSearchParams(window.location.search).get('next');
      window.location.assign(loginDestination(data.session, next));
    } catch (err) {
      setError(err instanceof Error ? err.message : '로그인 연결에 실패했습니다.');
    } finally {
      setLoading(false);
    }
  }

  const inputClass =
    'mt-2 h-12 w-full rounded-xl border border-slate-200 bg-white px-4 outline-none focus:border-[#1E60F3] focus:ring-2 focus:ring-blue-100';

  return (
    <main className="m-auto w-full max-w-md px-6 py-12">
      <p className="mb-3 text-xs font-bold tracking-widest text-[#1E60F3]">{brand?.displayName ?? 'VIP LIMOUSINE KOREA'}</p>

      {brand && <img src={brand.iconUrl} alt={brand.displayName} className="mb-5 size-14 rounded-[14px] object-contain" />}
      {!brand && allowDevQuickLogin && (
        <div className="mb-6 rounded-2xl border border-blue-100 bg-blue-50/70 p-4">
          <div className="mb-2.5 flex items-center justify-between">
            <span className="text-xs font-bold text-[#1E60F3]">⚡ 빠른 선택 로그인 (로컬 개발 전용)</span>
            <span className="text-[11px] font-medium text-slate-500">DEV_AUTH_ENABLED</span>
          </div>
          <button
            type="button"
            onClick={() => handleQuickLogin(isHq ? 'admin' : 'driver')}
            disabled={loading}
            className="w-full rounded-xl border border-slate-200 bg-white py-3 text-xs font-bold text-slate-800 disabled:opacity-50"
          >
            {isHq ? '관리자 바로 로그인' : '기사 바로 로그인'}
          </button>
        </div>
      )}
      <h1 className="mb-2 text-2xl font-bold tracking-tight">
        {brand ? brand.appName : isHq ? '본사 관리자 로그인' : 'Driver Cockpit'}
      </h1>
      <p className="mb-6 text-sm text-slate-500">
        {brand ? '등록된 계정으로 로그인해 주세요.' : isHq
          ? '관리자 계정으로 로그인해 주세요.'
          : '등록된 기사 계정으로 로그인해 주세요.'}
      </p>

      {/* 3. 계정 직접 입력 폼 */}
      {brand && <p role="status" className="mb-4 text-sm text-slate-500">업체 로그인 연동 준비 중입니다.</p>}
      <form onSubmit={submit} className="space-y-4">
        <fieldset disabled={!!brand} className="space-y-4">
        <label className="block text-sm font-bold">
          계정 이메일
          <input
            type="email"
            autoComplete="username"
            value={email}
            onChange={(e) => { setEmail(e.target.value); setNeedsMfa(false); setCode(''); setError(''); }}
            disabled={loading}
            required
            className={inputClass}
          />
        </label>
        <label className="block text-sm font-bold">
          비밀번호
          <input
            type="password"
            autoComplete="current-password"
            value={secret}
            onChange={(e) => { setSecret(e.target.value); setNeedsMfa(false); setCode(''); setError(''); }}
            disabled={loading}
            required
            className={inputClass}
          />
        </label>
        {needsMfa && <label className="block text-sm font-bold">
          인증 앱 번호
          <input
            inputMode="numeric"
            autoComplete="one-time-code"
            autoFocus
            required
            pattern="[0-9]{6}"
            disabled={loading}
            maxLength={6}
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
            className={inputClass}
          />
        </label>}
        {error && (
          <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">
            {error}
          </p>
        )}
        <button
          type="submit"
          disabled={loading || !!brand}
          className="h-12 w-full rounded-xl bg-[#1E60F3] text-sm font-bold text-white disabled:opacity-50 cursor-pointer"
        >
          {loading ? '로그인 중…' : brand ? '로그인' : `${isHq ? '관리자' : '기사'} 로그인`}
        </button>
        </fieldset>
      </form>
    </main>
  );
}

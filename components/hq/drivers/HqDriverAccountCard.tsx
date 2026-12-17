'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { KeyRound, UserPlus, Copy, Check, ShieldOff, ShieldCheck } from 'lucide-react';
import { HqBadge, HqButton, HqFieldHint, HqFieldLabel, HqInput } from '@/components/hq/ui';
import { HqModal } from '@/components/hq/ui/HqModal';
import { HqInlineFeedback } from '@/components/hq/ui/HqInlineFeedback';
import { formatDriverLoginShareText, MIN_PASSWORD_LENGTH } from '@/utils/driverAccountPassword';

interface DriverAccountStatus {
  hasAccount: boolean;
  email?: string;
  disabled?: boolean;
  lastSignInAt?: string | null;
  suggestedEmail?: string;
}

interface IssuedCredential {
  email: string;
  password: string;
  isReset: boolean;
}

export function HqDriverAccountCard({
  driverId,
  driverName,
}: {
  driverId: string;
  driverName: string;
}) {
  const [status, setStatus] = useState<DriverAccountStatus | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState('');

  const [modalMode, setModalMode] = useState<'create' | 'reset_password' | null>(null);
  const [emailInput, setEmailInput] = useState('');
  const [customPassword, setCustomPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [actionError, setActionError] = useState('');

  const [issued, setIssued] = useState<IssuedCredential | null>(null);
  const [copied, setCopied] = useState(false);
  const [toggling, setToggling] = useState(false);

  const fetchAccountStatus = useCallback(async () => {
    if (!/^[0-9a-f-]{36}$/i.test(driverId)) {
      setStatus(null);
      return;
    }
    setLoading(true);
    setLoadError('');
    try {
      const res = await fetch(`/api/hq/drivers/${encodeURIComponent(driverId)}/account`, {
        cache: 'no-store',
        credentials: 'include',
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        setLoadError(data.error || '계정 상태를 불러오지 못했습니다.');
        setStatus(null);
        return;
      }
      setStatus({
        hasAccount: Boolean(data.hasAccount),
        email: data.email || '',
        disabled: Boolean(data.disabled),
        lastSignInAt: data.lastSignInAt || null,
        suggestedEmail: data.suggestedEmail || '',
      });
    } catch {
      setLoadError('계정 상태 조회 중 네트워크 오류가 발생했습니다.');
    } finally {
      setLoading(false);
    }
  }, [driverId]);

  useEffect(() => {
    setIssued(null);
    setCopied(false);
    setActionError('');
    setModalMode(null);
    void fetchAccountStatus();
  }, [fetchAccountStatus]);

  const openModal = (mode: 'create' | 'reset_password') => {
    setActionError('');
    setCustomPassword('');
    setIssued(null);
    setCopied(false);
    if (mode === 'create') {
      setEmailInput(status?.suggestedEmail || '');
    }
    setModalMode(mode);
  };

  const handleSubmitModal = async () => {
    if (!modalMode || submitting) return;
    setActionError('');
    setSubmitting(true);
    try {
      const payload =
        modalMode === 'create'
          ? { action: 'create', email: emailInput.trim(), password: customPassword.trim() || undefined }
          : { action: 'reset_password', password: customPassword.trim() || undefined };

      const res = await fetch(`/api/hq/drivers/${encodeURIComponent(driverId)}/account`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        setActionError(data.error || '처리에 실패했습니다.');
        return;
      }

      setIssued({
        email: data.email || status?.email || emailInput.trim(),
        password: data.temporaryPassword,
        isReset: modalMode === 'reset_password',
      });
      setModalMode(null);
      await fetchAccountStatus();
    } catch {
      setActionError('네트워크 오류가 발생했습니다. 다시 시도해 주세요.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleDisabled = async () => {
    if (!status?.hasAccount || toggling) return;
    setToggling(true);
    setLoadError('');
    try {
      const nextDisabled = !status.disabled;
      const res = await fetch(`/api/hq/drivers/${encodeURIComponent(driverId)}/account`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ action: 'toggle_disabled', disabled: nextDisabled }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        setLoadError(data.error || '로그인 상태 변경에 실패했습니다.');
        return;
      }
      await fetchAccountStatus();
    } catch {
      setLoadError('네트워크 오류가 발생했습니다.');
    } finally {
      setToggling(false);
    }
  };

  const handleCopyShareText = async () => {
    if (!issued) return;
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const text = formatDriverLoginShareText({
      driverName,
      email: issued.email,
      password: issued.password,
      loginUrl: `${origin}/login`,
      isReset: issued.isReset,
    });
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="border-t border-[#EEF1F5] pt-3 space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[12px] font-bold text-[#17233B] flex items-center gap-1.5">
          <KeyRound className="size-3.5 text-[#1E60F3]" />
          기사 앱 로그인 계정
        </span>
        {loading ? (
          <HqBadge tone="neutral">확인 중…</HqBadge>
        ) : status?.hasAccount ? (
          status.disabled ? (
            <HqBadge tone="critical">로그인 중지</HqBadge>
          ) : (
            <HqBadge tone="selected">계정 연결됨</HqBadge>
          )
        ) : (
          <HqBadge tone="warning">계정 미발급</HqBadge>
        )}
      </div>

      {loadError && <HqInlineFeedback tone="error" message={loadError} />}

      {status?.hasAccount ? (
        <div className="space-y-2">
          <div className="rounded-xl bg-[#F7F9FC] px-3 py-2 text-[12px] text-[#4D607C] space-y-0.5">
            <div className="font-mono font-semibold text-[#17233B] break-all">{status.email}</div>
            <div className="text-[11px] text-[#7A8BA3]">
              최근 로그인:{' '}
              {status.lastSignInAt
                ? new Date(status.lastSignInAt).toLocaleString('ko-KR')
                : '아직 로그인 기록 없음'}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <HqButton variant="secondary" size="sm" onClick={() => openModal('reset_password')}>
              <KeyRound className="size-3.5" />
              임시 비밀번호 재설정
            </HqButton>
            <HqButton
              variant={status.disabled ? 'primary' : 'subtle'}
              size="sm"
              loading={toggling}
              onClick={handleToggleDisabled}
            >
              {status.disabled ? (
                <>
                  <ShieldCheck className="size-3.5" />
                  로그인 허용
                </>
              ) : (
                <>
                  <ShieldOff className="size-3.5" />
                  로그인 중지
                </>
              )}
            </HqButton>
          </div>
        </div>
      ) : (
        <div className="space-y-2">
          <p className="text-[12px] text-[#60728B] leading-relaxed">
            기사 앱 로그인 계정을 바로 발급하고 초기 비밀번호를 전달할 수 있습니다.
          </p>
          <HqButton variant="primary" size="sm" onClick={() => openModal('create')}>
            <UserPlus className="size-3.5" />
            기사 앱 계정 발급
          </HqButton>
        </div>
      )}

      {issued && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 space-y-2">
          <div className="text-[12px] font-bold text-emerald-800">
            {issued.isReset ? '새 임시 비밀번호가 발급되었습니다 (1회 표시)' : '계정이 발급되었습니다 (1회 표시)'}
          </div>
          <div className="rounded-lg bg-white px-2.5 py-2 text-[12px] font-mono text-[#17233B] space-y-0.5 border border-emerald-100">
            <div>이메일: {issued.email}</div>
            <div>비밀번호: {issued.password}</div>
          </div>
          <div className="flex items-center gap-2">
            <HqButton variant="primary" size="sm" onClick={handleCopyShareText}>
              {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
              {copied ? '안내 문구 복사됨' : '기사 전달용 문구 복사'}
            </HqButton>
            <HqButton variant="subtle" size="sm" onClick={() => setIssued(null)}>
              닫기
            </HqButton>
          </div>
        </div>
      )}

      <HqModal
        isOpen={modalMode !== null}
        title={modalMode === 'create' ? '기사 앱 로그인 계정 발급' : '임시 비밀번호 재설정'}
        subtitle={`${driverName} 기사님 계정의 로그인 정보를 설정합니다.`}
        onClose={() => {
          if (!submitting) {
            setModalMode(null);
            setActionError('');
          }
        }}
        footer={
          <>
            <HqButton
              variant="subtle"
              disabled={submitting}
              onClick={() => {
                setModalMode(null);
                setActionError('');
              }}
            >
              취소
            </HqButton>
            <HqButton variant="primary" loading={submitting} onClick={handleSubmitModal}>
              {modalMode === 'create' ? '계정 발급' : '비밀번호 재설정'}
            </HqButton>
          </>
        }
      >
        <div className="space-y-3.5">
          {modalMode === 'create' && (
            <div className="space-y-1">
              <HqFieldLabel>로그인 이메일</HqFieldLabel>
              <HqInput
                type="email"
                value={emailInput}
                onChange={(e) => setEmailInput(e.target.value)}
                placeholder="driver@viplimousine.kr"
              />
              <HqFieldHint>
                기사님이 앱 로그인 시 입력할 이메일입니다. 실제 수신 이메일이 아니어도 로그인 ID로 사용할 수 있습니다.
              </HqFieldHint>
            </div>
          )}

          <div className="space-y-1">
            <HqFieldLabel>
              {modalMode === 'create' ? '초기 비밀번호 (비워두면 자동 생성)' : '새 임시 비밀번호 (비워두면 자동 생성)'}
            </HqFieldLabel>
            <HqInput
              type="text"
              value={customPassword}
              onChange={(e) => setCustomPassword(e.target.value)}
              placeholder={`비워두면 안전한 임시 비밀번호 자동 생성 (${MIN_PASSWORD_LENGTH}자 이상)`}
            />
            <HqFieldHint>
              기사님은 로그인 후 앱 내 프로필 설정에서 본인이 원하는 비밀번호로 언제든 직접 변경할 수 있습니다.
            </HqFieldHint>
          </div>

          {actionError && <HqInlineFeedback tone="error" message={actionError} />}
        </div>
      </HqModal>
    </div>
  );
}

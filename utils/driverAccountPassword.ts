export const MIN_PASSWORD_LENGTH = 8;
export const MAX_PASSWORD_LENGTH = 128;

const TEMP_PASSWORD_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/**
 * Generates a cryptographically random, mobile-friendly temporary password
 * (avoids visually ambiguous characters like 0/O/1/I).
 */
export function generateTemporaryDriverPassword(): string {
  const bytes = new Uint8Array(8);
  globalThis.crypto.getRandomValues(bytes);
  let raw = '';
  for (let i = 0; i < 8; i++) {
    raw += TEMP_PASSWORD_ALPHABET[bytes[i] % TEMP_PASSWORD_ALPHABET.length];
  }
  return `Vip!${raw.slice(0, 4)}-${raw.slice(4, 8)}`;
}

export function validateNewPassword(
  newPassword: unknown,
  options?: { currentPassword?: string; confirmPassword?: unknown }
): { ok: true; value: string } | { ok: false; error: string } {
  if (typeof newPassword !== 'string') {
    return { ok: false, error: '새 비밀번호를 입력해 주세요.' };
  }
  if (newPassword.length < MIN_PASSWORD_LENGTH) {
    return { ok: false, error: `비밀번호는 최소 ${MIN_PASSWORD_LENGTH}자 이상이어야 합니다.` };
  }
  if (newPassword.length > MAX_PASSWORD_LENGTH) {
    return { ok: false, error: `비밀번호는 ${MAX_PASSWORD_LENGTH}자 이하로 입력해 주세요.` };
  }
  if (/^\s+$/.test(newPassword)) {
    return { ok: false, error: '공백만으로 된 비밀번호는 사용할 수 없습니다.' };
  }
  if (
    options?.confirmPassword !== undefined &&
    options.confirmPassword !== newPassword
  ) {
    return { ok: false, error: '새 비밀번호와 비밀번호 확인이 일치하지 않습니다.' };
  }
  if (
    typeof options?.currentPassword === 'string' &&
    options.currentPassword.length > 0 &&
    options.currentPassword === newPassword
  ) {
    return { ok: false, error: '현재 비밀번호와 다른 새 비밀번호를 입력해 주세요.' };
  }
  return { ok: true, value: newPassword };
}

export function normalizeDriverEmail(raw: unknown): { ok: true; value: string } | { ok: false; error: string } {
  if (typeof raw !== 'string') {
    return { ok: false, error: '로그인 이메일을 입력해 주세요.' };
  }
  const email = raw.trim().toLowerCase();
  if (!email || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { ok: false, error: '올바른 이메일 형식을 입력해 주세요.' };
  }
  return { ok: true, value: email };
}

export function suggestDriverAccountEmail(
  driverId: string,
  phone?: string | null,
  domain: string = 'viplimousine.kr'
): string {
  const digits = String(phone || '').replace(/\D/g, '');
  const last4 = digits.length >= 4 ? digits.slice(-4) : driverId.replace(/[^a-z0-9]/gi, '').slice(0, 6).toLowerCase();
  return `driver.${last4}@${domain}`;
}

export function formatDriverLoginShareText(params: {
  driverName: string;
  email: string;
  password: string;
  loginUrl: string;
  isReset?: boolean;
}): string {
  const header = params.isReset
    ? `[VIP 리무진 기사앱] ${params.driverName} 기사님 임시 비밀번호 안내`
    : `[VIP 리무진 기사앱] ${params.driverName} 기사님 로그인 안내`;
  return [
    header,
    `• 접속 링크: ${params.loginUrl}`,
    `• 이메일: ${params.email}`,
    `• 비밀번호: ${params.password}`,
    '로그인 후 우측 상단 프로필(설정)에서 원하시는 비밀번호로 바로 변경하실 수 있습니다.',
  ].join('\n');
}

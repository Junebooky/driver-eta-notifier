import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  formatDriverLoginShareText,
  generateTemporaryDriverPassword,
  normalizeDriverEmail,
  suggestDriverAccountEmail,
  validateNewPassword,
} from './driverAccountPassword';

test('generateTemporaryDriverPassword creates unique, strong, unambiguous mobile-friendly passwords', () => {
  const seen = new Set<string>();
  for (let i = 0; i < 20; i++) {
    const pw = generateTemporaryDriverPassword();
    assert.match(pw, /^Vip![A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/);
    seen.add(pw);
  }
  assert.equal(seen.size, 20);
});

test('validateNewPassword rejects weak, mismatched, or unchanged passwords and accepts valid ones', () => {
  assert.equal(validateNewPassword('short').ok, false);
  assert.equal(validateNewPassword('        ').ok, false);
  assert.equal(validateNewPassword('StrongPass1', { confirmPassword: 'Different1' }).ok, false);
  assert.equal(validateNewPassword('SamePass1', { currentPassword: 'SamePass1', confirmPassword: 'SamePass1' }).ok, false);

  const ok = validateNewPassword('NewStrong99!', {
    currentPassword: 'OldPassword1',
    confirmPassword: 'NewStrong99!',
  });
  assert.equal(ok.ok, true);
  if (ok.ok) assert.equal(ok.value, 'NewStrong99!');
});

test('normalizeDriverEmail and suggestDriverAccountEmail format emails cleanly', () => {
  const valid = normalizeDriverEmail('  Kim.Seungjun@VipLimousine.kr ');
  assert.deepEqual(valid, { ok: true, value: 'kim.seungjun@viplimousine.kr' });
  assert.equal(normalizeDriverEmail('not-an-email').ok, false);

  assert.equal(
    suggestDriverAccountEmail('75724607-4ed1-4fba-86f1-816b61ea3cc6', '010-4526-1797'),
    'driver.1797@viplimousine.kr'
  );
  assert.equal(
    suggestDriverAccountEmail('75724607-4ed1-4fba-86f1-816b61ea3cc6', ''),
    'driver.757246@viplimousine.kr'
  );
});

test('formatDriverLoginShareText includes login link, email, password, and self-change guidance', () => {
  const msg = formatDriverLoginShareText({
    driverName: '김승준',
    email: 'kim.seungjun@viplimousine.kr',
    password: 'Vip!ABCD-2345',
    loginUrl: 'https://example.com/login',
  });
  assert.match(msg, /김승준 기사님 로그인 안내/);
  assert.match(msg, /https:\/\/example\.com\/login/);
  assert.match(msg, /kim\.seungjun@viplimousine\.kr/);
  assert.match(msg, /Vip!ABCD-2345/);
  assert.match(msg, /비밀번호로 바로 변경/);
});

test('Password change and HQ driver account APIs uphold security and UI wiring contracts', () => {
  const root = process.cwd();

  const pwRoute = fs.readFileSync(path.join(root, 'app/api/auth/password/route.ts'), 'utf8');
  assert.match(pwRoute, /origin && origin !== new URL\(req\.url\)\.origin/);
  assert.match(pwRoute, /verifyServerAuth\(req\)/);
  assert.match(pwRoute, /signInWithPassword/);
  assert.match(pwRoute, /updateUserById/);

  const hqAccountRoute = fs.readFileSync(path.join(root, 'app/api/hq/drivers/[id]/account/route.ts'), 'utf8');
  assert.match(hqAccountRoute, /requireHqAdmin\(req\)/);
  assert.match(hqAccountRoute, /origin && origin !== new URL\(req\.url\)\.origin/);
  assert.match(hqAccountRoute, /org: auth\.session\.org/);
  assert.match(hqAccountRoute, /cockpit_role: 'driver'/);
  assert.match(hqAccountRoute, /driver_id: driver\.id/);

  const profileModal = fs.readFileSync(path.join(root, 'components/ProfileModal.tsx'), 'utf8');
  assert.match(profileModal, /\/api\/auth\/password/);
  assert.match(profileModal, /비밀번호 변경/);

  const splitView = fs.readFileSync(path.join(root, 'components/hq/drivers/HqDriverDetailSplitView.tsx'), 'utf8');
  assert.match(splitView, /HqDriverAccountCard/);
});

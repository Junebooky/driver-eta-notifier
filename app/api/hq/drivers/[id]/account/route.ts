import { NextRequest, NextResponse } from 'next/server';
import type { User } from '@supabase/supabase-js';
import { supabaseAdmin } from '@/lib/supabase/server';
import { requireHqAdmin } from '@/lib/auth/serverAuth';
import {
  generateTemporaryDriverPassword,
  normalizeDriverEmail,
  suggestDriverAccountEmail,
  validateNewPassword,
} from '@/utils/driverAccountPassword';

export const dynamic = 'force-dynamic';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function noStoreJson(body: Record<string, unknown>, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: { 'Cache-Control': 'no-store' },
  });
}

async function findDriverAuthUser(org: string, driverId: string): Promise<User | null> {
  const perPage = 200;
  for (let page = 1; page <= 25; page++) {
    const res = await supabaseAdmin.auth.admin.listUsers({ page, perPage });
    if (res.error) throw new Error(res.error.message || '계정 목록을 조회하지 못했습니다.');
    const users = res.data?.users || [];
    const matched = users.find((u) => {
      const meta = (u.app_metadata || {}) as Record<string, unknown>;
      return (
        meta.org === org &&
        meta.cockpit_role === 'driver' &&
        meta.driver_id === driverId
      );
    });
    if (matched) return matched;
    if (users.length < perPage) break;
  }
  return null;
}

async function loadDriverRow(driverId: string) {
  const res = await supabaseAdmin
    .from('drivers')
    .select('id, driver_name, phone, driver_meta')
    .eq('id', driverId)
    .maybeSingle();
  if (res.error) throw new Error(res.error.message || '기사 정보를 조회하지 못했습니다.');
  return res.data;
}

/**
 * GET /api/hq/drivers/[id]/account
 * Inspects whether a driver has a linked Supabase Auth login account.
 */
export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireHqAdmin(req);
    if (!auth.ok || !auth.session) {
      return noStoreJson({ ok: false, error: auth.error }, auth.statusCode || 401);
    }

    const { id: driverId } = await context.params;
    if (!UUID_REGEX.test(driverId)) {
      return noStoreJson({ ok: false, error: '유효한 기사 UUID가 아닙니다.' }, 400);
    }

    const driver = await loadDriverRow(driverId);
    if (!driver) {
      return noStoreJson({ ok: false, error: '등록된 기사를 찾을 수 없습니다.' }, 404);
    }

    const authUser = await findDriverAuthUser(auth.session.org, driverId);
    const suggestedEmail = suggestDriverAccountEmail(driver.id, driver.phone);

    if (!authUser) {
      return noStoreJson({
        ok: true,
        hasAccount: false,
        suggestedEmail,
        driverName: driver.driver_name,
      });
    }

    const appMeta = (authUser.app_metadata || {}) as Record<string, unknown>;
    return noStoreJson({
      ok: true,
      hasAccount: true,
      email: authUser.email || '',
      disabled: appMeta.disabled === true,
      createdAt: authUser.created_at || null,
      lastSignInAt: authUser.last_sign_in_at || null,
      suggestedEmail,
      driverName: driver.driver_name,
    });
  } catch (err: any) {
    console.error('[HQ Driver Account GET] Error:', err);
    return noStoreJson({ ok: false, error: err?.message || '계정 상태 조회에 실패했습니다.' }, 500);
  }
}

/**
 * POST /api/hq/drivers/[id]/account
 * HQ Admin self-service driver account lifecycle:
 * - action: 'create' -> Provision a personal driver login account with initial password
 * - action: 'reset_password' -> Issue a new temporary password for an existing driver account
 * - action: 'toggle_disabled' -> Immediately suspend or resume driver login access
 */
export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const origin = req.headers.get('origin');
    if (origin && origin !== new URL(req.url).origin) {
      return noStoreJson({ ok: false, error: '허용되지 않은 요청입니다.' }, 403);
    }

    const auth = await requireHqAdmin(req);
    if (!auth.ok || !auth.session) {
      return noStoreJson({ ok: false, error: auth.error }, auth.statusCode || 401);
    }

    const { id: driverId } = await context.params;
    if (!UUID_REGEX.test(driverId)) {
      return noStoreJson({ ok: false, error: '유효한 기사 UUID가 아닙니다.' }, 400);
    }

    const driver = await loadDriverRow(driverId);
    if (!driver) {
      return noStoreJson({ ok: false, error: '등록된 기사를 찾을 수 없습니다.' }, 404);
    }

    const body = await req.json().catch(() => ({}));
    const action = typeof body.action === 'string' ? body.action : '';

    const existingUser = await findDriverAuthUser(auth.session.org, driverId);

    if (action === 'create') {
      if (existingUser) {
        return noStoreJson(
          { ok: false, error: `이미 발급된 계정이 있습니다 (${existingUser.email}). 비밀번호 재설정을 이용해 주세요.` },
          409
        );
      }
      if (driver.driver_meta?.status === 'inactive') {
        return noStoreJson(
          { ok: false, error: '비활성(등록 해제) 상태의 기사에게는 계정을 발급할 수 없습니다.' },
          400
        );
      }

      const emailCheck = normalizeDriverEmail(body.email);
      if (!emailCheck.ok) {
        return noStoreJson({ ok: false, error: emailCheck.error }, 400);
      }

      const rawPassword = typeof body.password === 'string' ? body.password.trim() : '';
      let initialPassword: string;
      if (rawPassword) {
        const pwCheck = validateNewPassword(rawPassword);
        if (!pwCheck.ok) return noStoreJson({ ok: false, error: pwCheck.error }, 400);
        initialPassword = pwCheck.value;
      } else {
        initialPassword = generateTemporaryDriverPassword();
      }

      const created = await supabaseAdmin.auth.admin.createUser({
        email: emailCheck.value,
        password: initialPassword,
        email_confirm: true,
        app_metadata: {
          org: auth.session.org,
          cockpit_role: 'driver',
          driver_id: driver.id,
        },
        user_metadata: {
          name: driver.driver_name,
          displayName: driver.driver_name,
          email_verified: true,
        },
      });

      if (created.error || !created.data.user) {
        const msg = created.error?.message?.toLowerCase().includes('already')
          ? '이미 사용 중인 이메일입니다. 다른 이메일을 입력해 주세요.'
          : created.error?.message || '기사 계정 생성에 실패했습니다.';
        return noStoreJson({ ok: false, error: msg }, 400);
      }

      return noStoreJson({
        ok: true,
        action: 'create',
        email: emailCheck.value,
        temporaryPassword: initialPassword,
        message: '기사 앱 로그인 계정이 발급되었습니다.',
      });
    }

    if (action === 'reset_password') {
      if (!existingUser) {
        return noStoreJson(
          { ok: false, error: '연결된 기사 계정이 없습니다. 먼저 계정을 발급해 주세요.' },
          404
        );
      }

      const rawPassword = typeof body.password === 'string' ? body.password.trim() : '';
      let nextPassword: string;
      if (rawPassword) {
        const pwCheck = validateNewPassword(rawPassword);
        if (!pwCheck.ok) return noStoreJson({ ok: false, error: pwCheck.error }, 400);
        nextPassword = pwCheck.value;
      } else {
        nextPassword = generateTemporaryDriverPassword();
      }

      const updated = await supabaseAdmin.auth.admin.updateUserById(existingUser.id, {
        password: nextPassword,
      });
      if (updated.error) {
        return noStoreJson(
          { ok: false, error: updated.error.message || '임시 비밀번호 재설정에 실패했습니다.' },
          500
        );
      }

      return noStoreJson({
        ok: true,
        action: 'reset_password',
        email: existingUser.email || '',
        temporaryPassword: nextPassword,
        message: '임시 비밀번호가 재설정되었습니다.',
      });
    }

    if (action === 'toggle_disabled') {
      if (!existingUser) {
        return noStoreJson(
          { ok: false, error: '연결된 기사 계정이 없습니다.' },
          404
        );
      }
      const nextDisabled = Boolean(body.disabled);
      const nextAppMeta = {
        ...(existingUser.app_metadata || {}),
        org: auth.session.org,
        cockpit_role: 'driver',
        driver_id: driver.id,
        disabled: nextDisabled,
      };

      const updated = await supabaseAdmin.auth.admin.updateUserById(existingUser.id, {
        app_metadata: nextAppMeta,
      });
      if (updated.error) {
        return noStoreJson(
          { ok: false, error: updated.error.message || '계정 상태 변경에 실패했습니다.' },
          500
        );
      }

      return noStoreJson({
        ok: true,
        action: 'toggle_disabled',
        disabled: nextDisabled,
        message: nextDisabled ? '기사 앱 로그인이 중지되었습니다.' : '기사 앱 로그인이 다시 허용되었습니다.',
      });
    }

    return noStoreJson({ ok: false, error: '지원하지 않는 계정 관리 작업입니다.' }, 400);
  } catch (err: any) {
    console.error('[HQ Driver Account POST] Error:', err);
    return noStoreJson({ ok: false, error: err?.message || '계정 처리 중 오류가 발생했습니다.' }, 500);
  }
}

import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase/server';
import { createUserAuthClient } from '@/lib/auth/userAuthClient';
import { parseAndVerifyToken, verifyServerAuth } from '@/lib/auth/serverAuth';
import { validateNewPassword } from '@/utils/driverAccountPassword';

export const dynamic = 'force-dynamic';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const cookieOptions = () => ({
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  path: '/',
  sameSite: 'lax' as const,
});

function noStoreJson(body: Record<string, unknown>, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: { 'Cache-Control': 'no-store' },
  });
}

/**
 * POST /api/auth/password
 * Self-service password change for any authenticated personal Supabase Auth user
 * (driver or HQ admin). Verifies current password before updating and refreshes
 * the session cookies seamlessly so the user stays signed in.
 */
export async function POST(req: NextRequest) {
  try {
    const origin = req.headers.get('origin');
    if (origin && origin !== new URL(req.url).origin) {
      return noStoreJson({ ok: false, error: '허용되지 않은 요청입니다.' }, 403);
    }

    const auth = await verifyServerAuth(req);
    if (!auth.ok || !auth.session) {
      return noStoreJson({ ok: false, error: auth.error || '로그인이 필요합니다.' }, auth.statusCode || 401);
    }

    if (auth.session.reportDevice) {
      return noStoreJson(
        { ok: false, error: '전용 링크 기기에서는 비밀번호를 변경할 수 없습니다. 개인 계정으로 로그인해 주세요.' },
        403
      );
    }

    if (!UUID_REGEX.test(auth.session.userId)) {
      return noStoreJson(
        { ok: false, error: '개발용 임시 계정에서는 비밀번호를 변경할 수 없습니다.' },
        400
      );
    }

    const body = await req.json().catch(() => ({}));
    const currentPassword = typeof body.currentPassword === 'string' ? body.currentPassword : '';
    if (!currentPassword) {
      return noStoreJson({ ok: false, error: '현재 비밀번호를 입력해 주세요.' }, 400);
    }

    const passwordCheck = validateNewPassword(body.newPassword, {
      currentPassword,
      confirmPassword: body.confirmPassword,
    });
    if (!passwordCheck.ok) {
      return noStoreJson({ ok: false, error: passwordCheck.error }, 400);
    }

    const userLookup = await supabaseAdmin.auth.admin.getUserById(auth.session.userId);
    const email = userLookup.data?.user?.email;
    if (userLookup.error || !email) {
      return noStoreJson({ ok: false, error: '계정 정보를 확인할 수 없습니다.' }, 404);
    }

    // Verify current password against Supabase Auth before allowing mutation
    const verifyClient = createUserAuthClient();
    const verifyRes = await verifyClient.auth.signInWithPassword({
      email,
      password: currentPassword,
    });
    if (verifyRes.error || !verifyRes.data.session) {
      return noStoreJson({ ok: false, error: '현재 비밀번호가 올바르지 않습니다.' }, 401);
    }
    await supabaseAdmin.auth.admin.signOut(verifyRes.data.session.access_token, 'local').catch(() => {});

    // Update password via service-role admin API
    const updated = await supabaseAdmin.auth.admin.updateUserById(auth.session.userId, {
      password: passwordCheck.value,
    });
    if (updated.error) {
      return noStoreJson(
        { ok: false, error: '비밀번호를 변경하지 못했습니다. 잠시 후 다시 시도해 주세요.' },
        500
      );
    }

    // Re-issue a fresh session with the new password so the user stays logged in
    const refreshed = await createUserAuthClient().auth.signInWithPassword({
      email,
      password: passwordCheck.value,
    });

    const response = noStoreJson({
      ok: true,
      message: '비밀번호가 성공적으로 변경되었습니다.',
    });

    if (!refreshed.error && refreshed.data.session) {
      const verifiedSession = await parseAndVerifyToken(refreshed.data.session.access_token);
      if (verifiedSession) {
        const remaining = Math.max(1, verifiedSession.expiresAt - Math.floor(Date.now() / 1000));
        response.cookies.set('cockpit_session', refreshed.data.session.access_token, {
          ...cookieOptions(),
          maxAge: remaining,
        });
        response.cookies.set('cockpit_refresh', refreshed.data.session.refresh_token, {
          ...cookieOptions(),
          maxAge: 60 * 60 * 24 * 7,
        });
      }
    }

    return response;
  } catch (err: any) {
    console.error('[Auth Password POST] Error:', err);
    return noStoreJson({ ok: false, error: '비밀번호 변경 처리 중 오류가 발생했습니다.' }, 500);
  }
}

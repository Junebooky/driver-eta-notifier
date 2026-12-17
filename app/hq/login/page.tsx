import { LoginForm } from '@/components/LoginForm';
import { isDevAuthAllowed } from '@/lib/auth/serverAuth';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'HQ 관리자 로그인 | VIP Limousine Korea',
  robots: { index: false, follow: false },
};

export default function HqLoginPage() {
  return <LoginForm initialPortal="hq" allowDevQuickLogin={isDevAuthAllowed()} />;
}

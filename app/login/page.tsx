import { LoginForm } from '@/components/LoginForm';
import { isDevAuthAllowed } from '@/lib/auth/serverAuth';

export const dynamic = 'force-dynamic';

export default function LoginPage() {
  return <LoginForm initialPortal="driver" allowDevQuickLogin={isDevAuthAllowed()} />;
}

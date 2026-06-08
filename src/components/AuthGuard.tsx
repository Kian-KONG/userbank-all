import { isDevAuthEnabled } from '@/features/auth/dev-auth-config';
import { DevAuthGuard } from '@/components/DevAuthGuard';
import { LogtoAuthGuard } from '@/components/LogtoAuthGuard';

export function AuthGuard() {
  if (isDevAuthEnabled) {
    return <DevAuthGuard />;
  }

  return <LogtoAuthGuard />;
}

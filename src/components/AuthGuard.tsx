import type { ReactNode } from 'react';
import { isDevAuthEnabled } from '@/features/auth/dev-auth-config';
import { DevAuthGuard } from './DevAuthGuard';
import { LogtoAuthGuard, LogtoRuntime } from './LogtoAuthGuard';

export function AuthRuntime({ children }: { children: ReactNode }) {
  if (isDevAuthEnabled) {
    return children;
  }

  return <LogtoRuntime>{children}</LogtoRuntime>;
}

export function AuthGuard() {
  if (isDevAuthEnabled) {
    return <DevAuthGuard />;
  }

  return <LogtoAuthGuard />;
}

import type { ReactNode } from 'react';
import { SessionAuthGuard } from '@/components/SessionAuthGuard';

export function AuthRuntime({ children }: { children: ReactNode }) {
  return children;
}

export function AuthGuard() {
  return <SessionAuthGuard />;
}

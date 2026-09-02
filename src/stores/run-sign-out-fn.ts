export function runSignOutFn(signOutFn: unknown): void {
  if (typeof signOutFn !== 'function') return;
  const result = (signOutFn as () => unknown)();
  if (typeof result === 'function') {
    (result as () => void)();
  }
}

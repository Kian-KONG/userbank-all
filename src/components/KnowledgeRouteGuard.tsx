export function KnowledgeRouteGuard({ children }: { children: React.ReactNode }) {
  // Knowledge library is always browseable; only file upload is restricted.
  // This guard is kept as a no-op wrapper so the route config doesn't need to change.
  return <>{children}</>;
}

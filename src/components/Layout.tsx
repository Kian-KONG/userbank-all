import { Outlet, useLocation } from 'react-router-dom';
import { Sidebar } from './Sidebar';

const SECONDARY_PATHS = [
  /^\/persona\/chat/,
  /^\/persona\/management$/,
  /^\/persona\/management\/.+/,
  /^\/persona\/edit\/.+/,
  /^\/product\/new/,
  /^\/product\/test\/.+/,
  /^\/knowledge\/chunks\/.+/,
];

function hideSidebar(path: string): boolean {
  return SECONDARY_PATHS.some((r) => r.test(path));
}

export function Layout() {
  const { pathname } = useLocation();
  const isSecondary = hideSidebar(pathname);

  return (
    <div className="flex flex-col h-dvh">
      <div className="h-[6px] shrink-0 bg-brand-strip" />
      <div className="flex flex-1 overflow-hidden">
        {!isSecondary && <Sidebar />}
        <div className="flex-1 overflow-hidden">
          <Outlet />
        </div>
      </div>
    </div>
  );
}

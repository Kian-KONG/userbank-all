import { Outlet } from 'react-router-dom';
import { useEffect } from 'react';
import { APP_WATERMARK_SRC } from '@/constants';
import { useWorkspaceTitle } from '@/features/auth/hooks/useOrgFeatures';
import { AppNavSidebar } from './AppNavSidebar';

function WorkspaceDocumentTitle() {
  const title = useWorkspaceTitle();
  useEffect(() => {
    document.title = title;
  }, [title]);
  return null;
}

export function Layout() {
  return (
    <div className="flex flex-col h-dvh bg-background">
      <WorkspaceDocumentTitle />
      <div className="flex flex-1 overflow-hidden">
        <AppNavSidebar />
        <div className="flex-1 min-w-0 overflow-hidden">
          <Outlet />
        </div>
      </div>
      <img
        src={APP_WATERMARK_SRC}
        alt=""
        aria-hidden="true"
        className="pointer-events-none fixed bottom-4 right-4 z-40 h-4 w-[85px] select-none object-contain"
      />
    </div>
  );
}

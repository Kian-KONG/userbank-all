import { Outlet } from 'react-router-dom';
import { AppNavSidebar } from './AppNavSidebar';

export function Layout() {
  return (
    <div className="flex flex-col h-dvh">
      <div className="h-[6px] shrink-0 bg-brand-strip" />
      <div className="flex flex-1 overflow-hidden">
        <AppNavSidebar />
        <div className="flex-1 min-w-0 overflow-hidden">
          <Outlet />
        </div>
      </div>
    </div>
  );
}

import { Outlet } from 'react-router-dom';
import { APP_WATERMARK_SRC } from '@/constants';
import { AppNavSidebar } from './AppNavSidebar';

export function Layout() {
  return (
    <div className="flex flex-col h-dvh bg-gradient-to-r from-[#fce7f3]/40 via-[#dbeafe]/40 to-[#fef9c3]/30">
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
        className="pointer-events-none fixed bottom-4 right-4 z-40 h-14 w-auto select-none opacity-20 sm:h-16"
      />
    </div>
  );
}

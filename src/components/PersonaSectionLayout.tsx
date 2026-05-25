import { Outlet } from 'react-router-dom';

export function PersonaSectionLayout() {
  return (
    <div className="flex flex-col h-full">
      <div className="flex-1 min-h-0 overflow-hidden">
        <Outlet />
      </div>
    </div>
  );
}

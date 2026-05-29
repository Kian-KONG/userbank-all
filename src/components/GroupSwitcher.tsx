import { useState } from 'react';
import { useAuthStore } from '../stores/auth';
import { Users, Plus, UserPlus, ChevronDown } from 'lucide-react';
import { cn } from '../lib/utils';

export function GroupSwitcher() {
  const { user, groups, switchGroup, createGroup, joinGroup } = useAuthStore();
  const [open, setOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [joining, setJoining] = useState(false);
  const [name, setName] = useState('');
  const [joinId, setJoinId] = useState('');

  const activeGroup = groups.find((g) => g.groupId === user?.activeGroupId);
  const activeName = activeGroup?.groupName || 'Personal';

  if (groups.length === 0 && !creating) {
    return (
      <div className="border-t border-border p-3">
        <p className="text-xs text-muted-foreground mb-2">No group yet</p>
        <div className="flex gap-1">
          <button
            onClick={() => setCreating(true)}
            className="flex-1 px-2 py-1 text-xs border rounded"
          >
            Create
          </button>
          <button
            onClick={() => setJoining(true)}
            className="flex-1 px-2 py-1 text-xs border rounded"
          >
            Join
          </button>
        </div>
        {creating && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (name.trim()) {
                createGroup(name.trim());
                setName('');
                setCreating(false);
              }
            }}
            className="mt-2 flex gap-1"
          >
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Group name"
              className="flex-1 px-2 py-1 text-xs border rounded"
              autoFocus
            />
            <button type="submit" className="px-2 py-1 text-xs bg-bosch-blue text-white rounded">OK</button>
          </form>
        )}
        {joining && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (joinId.trim()) {
                joinGroup(joinId.trim());
                setJoinId('');
                setJoining(false);
              }
            }}
            className="mt-2 flex gap-1"
          >
            <input
              value={joinId}
              onChange={(e) => setJoinId(e.target.value)}
              placeholder="Group ID"
              className="flex-1 px-2 py-1 text-xs border rounded"
              autoFocus
            />
            <button type="submit" className="px-2 py-1 text-xs bg-bosch-blue text-white rounded">Join</button>
          </form>
        )}
      </div>
    );
  }

  return (
    <div className="border-t border-border p-3">
      <button
        onClick={() => setOpen(!open)}
        className="flex items-center justify-between w-full text-left"
      >
        <div className="flex items-center gap-2 min-w-0">
          <Users className="h-4 w-4 shrink-0 text-muted-foreground" />
          <span className="text-sm font-medium truncate">{activeName}</span>
        </div>
        <ChevronDown className={cn('h-4 w-4 shrink-0 transition-transform', open && 'rotate-180')} />
      </button>
      {open && (
        <div className="mt-2 space-y-1">
          {groups.map((g) => (
            <button
              key={g.groupId}
              onClick={() => {
                switchGroup(g.groupId);
                setOpen(false);
              }}
              className={cn(
                'w-full text-left px-2 py-1 text-xs rounded',
                g.groupId === user?.activeGroupId ? 'bg-primary text-primary-foreground' : 'hover:bg-muted',
              )}
            >
              {g.groupName}
            </button>
          ))}
          <div className="flex gap-1 pt-1 border-t border-border mt-1">
            <button
              onClick={() => { setCreating(true); setJoining(false); }}
              className="flex items-center gap-1 px-2 py-1 text-xs text-muted-foreground hover:text-primary rounded"
            >
              <Plus className="h-3 w-3" /> Create
            </button>
            <button
              onClick={() => { setJoining(true); setCreating(false); }}
              className="flex items-center gap-1 px-2 py-1 text-xs text-muted-foreground hover:text-primary rounded"
            >
              <UserPlus className="h-3 w-3" /> Join
            </button>
          </div>
          {creating && (
            <form onSubmit={(e) => { e.preventDefault(); if (name.trim()) { createGroup(name.trim()); setName(''); setCreating(false); } }} className="flex gap-1">
              <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Group name" className="flex-1 px-2 py-1 text-xs border rounded" autoFocus />
              <button type="submit" className="px-2 py-1 text-xs bg-bosch-blue text-white rounded">OK</button>
            </form>
          )}
          {joining && (
            <form onSubmit={(e) => { e.preventDefault(); if (joinId.trim()) { joinGroup(joinId.trim()); setJoinId(''); setJoining(false); } }} className="flex gap-1">
              <input value={joinId} onChange={(e) => setJoinId(e.target.value)} placeholder="Group ID" className="flex-1 px-2 py-1 text-xs border rounded" autoFocus />
              <button type="submit" className="px-2 py-1 text-xs bg-bosch-blue text-white rounded">Join</button>
            </form>
          )}
        </div>
      )}
    </div>
  );
}

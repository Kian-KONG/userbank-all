import { useEffect, useState } from 'react';
import { useAuthStore } from '../stores/auth';
import { BlockBar } from '../features/chat/components/BlockBar';

interface GroupInfo {
  id: string;
  name: string;
  createdBy: string;
  createdAt: string;
}

interface Member {
  id: string;
  email: string;
  name: string;
  role: string;
}

async function adminApi(path: string, init?: RequestInit) {
  const state = useAuthStore.getState();
  const res = await fetch(`/api${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${state.token}`,
      ...((init?.headers as Record<string, string>) ?? {}),
    },
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(text);
  }
  if (res.status === 204) return null;
  return res.json();
}

export function AdminPage() {
  const user = useAuthStore(s => s.user);
  const [groups, setGroups] = useState<GroupInfo[]>([]);
  const [members, setMembers] = useState<Record<string, Member[]>>({});
  const [loading, setLoading] = useState(true);
  const [newGroupName, setNewGroupName] = useState('');
  const [addUserId, setAddUserId] = useState('');
  const [selectedGroup, setSelectedGroup] = useState<string | null>(null);

  useEffect(() => {
    loadGroups();
  }, []);

  async function loadGroups() {
    setLoading(true);
    try {
      const list: GroupInfo[] = await adminApi('/admin/groups');
      setGroups(list);
      const memberMap: Record<string, Member[]> = {};
      for (const g of list) {
        try {
          memberMap[g.id] = await adminApi(`/admin/groups/${g.id}/members`);
        } catch {
          memberMap[g.id] = [];
        }
      }
      setMembers(memberMap);
    } catch {
      // handled silently
    }
    setLoading(false);
  }

  async function createNewGroup() {
    if (!newGroupName.trim()) return;
    await adminApi('/admin/groups', {
      method: 'POST',
      body: JSON.stringify({ name: newGroupName.trim() }),
    });
    setNewGroupName('');
    loadGroups();
  }

  async function deleteOneGroup(id: string) {
    if (!confirm('Delete this group? All members will be unassigned.')) return;
    await adminApi(`/admin/groups/${id}`, { method: 'DELETE' });
    loadGroups();
  }

  async function addMember(groupId: string) {
    if (!addUserId.trim()) return;
    await adminApi(`/admin/groups/${groupId}/members`, {
      method: 'PUT',
      body: JSON.stringify({ userId: addUserId.trim() }),
    });
    setAddUserId('');
    loadGroups();
  }

  async function removeOneMember(groupId: string, userId: string) {
    await adminApi(`/admin/groups/${groupId}/members/${userId}`, { method: 'DELETE' });
    loadGroups();
  }

  if (user?.role !== 'admin') {
    return <div className="flex items-center justify-center h-full text-muted">Access denied</div>;
  }

  if (loading) {
    return <div className="flex items-center justify-center h-full"><BlockBar /></div>;
  }

  return (
    <div className="p-6 max-w-3xl mx-auto overflow-auto">
      <h1 className="text-xl font-bold mb-4">Group Management</h1>

      <div className="flex gap-2 mb-6">
        <input
          value={newGroupName}
          onChange={e => setNewGroupName(e.target.value)}
          placeholder="New group name"
          className="flex-1 px-3 py-2 border rounded text-sm"
          onKeyDown={e => e.key === 'Enter' && createNewGroup()}
        />
        <button onClick={createNewGroup} className="px-4 py-2 bg-bosch-blue text-white rounded text-sm">Create</button>
      </div>

      {groups.map(g => (
        <div key={g.id} className="mb-4 border rounded">
          <button
            onClick={() => setSelectedGroup(selectedGroup === g.id ? null : g.id)}
            className="w-full flex items-center justify-between px-4 py-3 text-left hover:bg-muted/50"
          >
            <span className="font-medium">{g.name}</span>
            <span className="text-xs text-muted">
              {members[g.id]?.length ?? 0} member(s) · {g.id === 'seed-admin' ? 'default' : ''}
            </span>
          </button>
          {selectedGroup === g.id && (
            <div className="border-t px-4 py-3">
              <div className="flex gap-2 mb-3">
                <input
                  value={addUserId}
                  onChange={e => setAddUserId(e.target.value)}
                  placeholder="User ID to add"
                  className="flex-1 px-2 py-1 border rounded text-xs"
                />
                <button onClick={() => addMember(g.id)} className="px-3 py-1 bg-bosch-blue text-white rounded text-xs">Add</button>
              </div>
              <div className="space-y-1">
                {members[g.id]?.map(m => (
                  <div key={m.id} className="flex items-center justify-between text-sm py-1">
                    <div>
                      <span className="font-medium">{m.name}</span>
                      <span className="text-muted-foreground ml-2 text-xs">{m.email}</span>
                      <span className={m.role === 'admin' ? 'text-bosch-blue ml-1 text-xs' : 'text-muted ml-1 text-xs'}>
                        · {m.role}
                      </span>
                    </div>
                    <button onClick={() => removeOneMember(g.id, m.id)} className="text-destructive text-xs hover:underline">
                      Remove
                    </button>
                  </div>
                ))}
                {(!members[g.id] || members[g.id].length === 0) && (
                  <p className="text-muted text-xs">No members</p>
                )}
              </div>
              {g.id !== 'seed-admin' && (
                <button onClick={() => deleteOneGroup(g.id)} className="mt-3 text-destructive text-xs hover:underline">
                  Delete group
                </button>
              )}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

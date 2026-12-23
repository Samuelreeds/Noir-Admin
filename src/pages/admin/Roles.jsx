// @ts-nocheck
// Roles & permissions: the roles staff can be given, how many people have each, and the full
// list of permissions a role can include (formerly the separate Permissions page).
import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { Shield, Edit, Trash2, Plus, ChevronDown, ChevronRight, ShieldAlert } from 'lucide-react';
import { useAdminAccess } from '@/lib/useAdminAccess';
import { toast } from '@/components/ui/use-toast';

export default function Roles() {
  const queryClient = useQueryClient();
  const { hasPermission, isLoading: permsLoading } = useAdminAccess();
  const canRead = hasPermission('roles', 'read') || hasPermission('roles', 'manage');
  const canManage = hasPermission('roles', 'manage');
  const [showPermissions, setShowPermissions] = useState(false);
  const [deleting, setDeleting] = useState(null);

  // Keys start with 'admin-roles' so the role editor's refresh also updates this page
  const { data: roles = [], isLoading } = useQuery({
    queryKey: ['admin-roles', 'overview'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('admin_roles')
        .select('*, admin_role_permissions(count)')
        .order('created_at', { ascending: true });
      if (error) throw error;
      return data || [];
    },
    enabled: canRead,
  });

  // People per role (only readable with users:read; otherwise the count is hidden)
  const { data: usage } = useQuery({
    queryKey: ['admin-roles', 'usage'],
    queryFn: async () => {
      const { data, error } = await supabase.from('admin_user_roles').select('role_id');
      if (error) throw error;
      const counts = {};
      (data || []).forEach((r) => { counts[r.role_id] = (counts[r.role_id] || 0) + 1; });
      return counts;
    },
    enabled: canRead,
    retry: false,
  });

  const { data: permissions = [], isLoading: permissionsLoading, isError: permissionsError } = useQuery({
    queryKey: ['admin-permissions'],
    queryFn: async () => {
      const { data, error } = await supabase.from('admin_permissions').select('*').order('resource').order('action');
      if (error) throw error;
      return data || [];
    },
    enabled: canRead && showPermissions,
  });
  const grouped = useMemo(() => permissions.reduce((acc, p) => { (acc[p.resource] ||= []).push(p); return acc; }, {}), [permissions]);

  const deleteMutation = useMutation({
    mutationFn: async (id) => {
      const { data, error } = await supabase.from('admin_roles').delete().eq('id', id).select('id');
      if (error) throw error;
      if (!data?.length) throw new Error('Your role cannot delete roles.');
    },
    onSuccess: () => {
      toast({ title: 'Role deleted' });
      setDeleting(null);
      queryClient.invalidateQueries({ queryKey: ['admin-roles'] });
    },
    onError: (err) => { toast({ variant: 'destructive', title: 'Role not deleted', description: err.message }); setDeleting(null); },
  });

  if (permsLoading || (canRead && isLoading)) return <div className="p-8 text-slate-500">Loading roles…</div>;

  if (!canRead) {
    return (
      <div className="bg-red-50 border border-red-200 text-red-800 px-6 py-4 rounded-lg flex items-center gap-3">
        <ShieldAlert size={20} />
        <strong>Access Denied:</strong> You do not have permission to view roles.
      </div>
    );
  }

  return (
    <div className="w-full max-w-6xl space-y-6">
      <div className="flex flex-col sm:flex-row sm:justify-between sm:items-end gap-4">
        <div>
          <h1 className="text-2xl md:text-3xl font-bold font-display uppercase tracking-tight text-slate-900">Roles &amp; permissions</h1>
          <p className="text-sm text-slate-500 mt-1">A role is a set of permissions. Give staff a role on the <Link to="/users" className="underline">Staff accounts</Link> page.</p>
        </div>
        {canManage && (
          <Link to="/roles/create" className="bg-slate-900 text-white px-4 py-2.5 rounded-md flex items-center justify-center gap-2 hover:bg-slate-800 text-sm font-medium w-full sm:w-auto">
            <Plus size={16} /> Create role
          </Link>
        )}
      </div>

      <div className="space-y-3">
        {roles.map((role) => {
          const people = usage ? usage[role.id] || 0 : null;
          const protectedRole = role.name === 'SUPER_ADMIN';
          return (
            <div key={role.id} className="bg-white border border-slate-200 rounded-xl p-4 md:p-5 flex flex-col sm:flex-row sm:items-center gap-4 shadow-sm">
              <div className="flex items-center gap-4 flex-1 min-w-0">
                <div className="w-10 h-10 md:w-12 md:h-12 rounded-full bg-slate-100 flex items-center justify-center shrink-0">
                  <Shield className="text-slate-500" size={20} strokeWidth={1.5} />
                </div>
                <div className="flex-1 min-w-0">
                  <h2 className="text-base md:text-lg font-bold text-slate-900 uppercase truncate">{role.name}</h2>
                  <p className="text-xs md:text-sm text-slate-500 truncate mt-0.5">{role.description || 'No description.'}</p>
                  <div className="flex flex-wrap items-center gap-2 mt-2.5">
                    <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase ${role.is_active ? 'bg-slate-800 text-white' : 'bg-slate-200 text-slate-600'}`}>
                      {role.is_active ? 'Active' : 'Inactive'}
                    </span>
                    <span className="text-xs font-medium text-slate-500">{role.admin_role_permissions?.[0]?.count || 0} permissions</span>
                    {people !== null && <span className="text-xs font-medium text-slate-500">{people} {people === 1 ? 'person' : 'people'}</span>}
                  </div>
                </div>
              </div>
              {canManage && (
                <div className="flex items-center gap-2 sm:ml-4 shrink-0 pt-3 sm:pt-0 border-t sm:border-t-0 border-slate-100 w-full sm:w-auto justify-end">
                  <Link to={`/roles/${role.id}`} className="p-2 bg-slate-100 text-slate-600 rounded hover:bg-slate-200" title="Edit role" aria-label={`Edit ${role.name}`}>
                    <Edit size={16} />
                  </Link>
                  {!protectedRole && (
                    <button onClick={() => setDeleting({ ...role, people })} className="p-2 bg-slate-100 text-red-600 rounded hover:bg-red-50" title="Delete role" aria-label={`Delete ${role.name}`}>
                      <Trash2 size={16} />
                    </button>
                  )}
                </div>
              )}
            </div>
          );
        })}
        {roles.length === 0 && <p className="text-slate-500">No roles yet.</p>}
      </div>

      <section className="bg-white border border-slate-200 rounded-xl shadow-sm">
        <button onClick={() => setShowPermissions((s) => !s)} className="w-full flex items-center justify-between px-5 py-4 text-left">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">All permissions</h2>
            <p className="text-xs text-slate-500">Everything a role can include. Pick them when you create or edit a role.</p>
          </div>
          {showPermissions ? <ChevronDown size={18} className="text-slate-400" /> : <ChevronRight size={18} className="text-slate-400" />}
        </button>
        {showPermissions && (
          <div className="px-5 pb-5 space-y-4">
            {Object.entries(grouped).map(([resource, perms]) => (
              <div key={resource}>
                <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500 mb-2">{resource}</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                  {perms.map((p) => (
                    <div key={p.id} className="border border-slate-200 rounded-lg px-3 py-2">
                      <p className="text-sm font-medium text-slate-900 capitalize">{String(p.action).replace(/_/g, ' ')} {resource}</p>
                      {p.description && <p className="text-xs text-slate-500 mt-0.5">{p.description}</p>}
                    </div>
                  ))}
                </div>
              </div>
            ))}
            {!permissions.length && (
              <p className="text-sm text-slate-500">
                {permissionsLoading ? 'Loading…' : permissionsError ? 'Could not load permissions.' : 'No permissions found.'}
              </p>
            )}
          </div>
        )}
      </section>

      {deleting && (
        <div className="fixed inset-0 !mt-0 z-[80] flex items-center justify-center p-4 bg-slate-900/50">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-sm p-6">
            <h2 className="text-base font-bold text-slate-900">Delete the {deleting.name} role?</h2>
            <p className="text-sm text-slate-600 mt-2">
              {deleting.people
                ? `${deleting.people} ${deleting.people === 1 ? 'person has' : 'people have'} this role. Give them another role on the Staff accounts page first.`
                : 'This cannot be undone.'}
            </p>
            <div className="flex gap-2 mt-6">
              <button onClick={() => setDeleting(null)} className="flex-1 border border-slate-300 text-slate-700 px-4 py-2.5 rounded-lg text-sm font-medium hover:bg-slate-50">Cancel</button>
              <button
                onClick={() => deleteMutation.mutate(deleting.id)}
                disabled={!!deleting.people || deleteMutation.isPending}
                className="flex-1 bg-red-600 text-white px-4 py-2.5 rounded-lg text-sm font-medium hover:bg-red-700 disabled:opacity-50"
              >
                {deleteMutation.isPending ? 'Deleting…' : 'Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

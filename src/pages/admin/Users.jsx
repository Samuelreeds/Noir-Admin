// @ts-nocheck
// Staff accounts: who can sign in to the admin portal and with which role.
// Invite by email (the person sets their own password), change roles with a confirmation,
// suspend instead of delete. Server-side work: admin-users function + admin_set_user_role().
import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { Plus, X, ShieldAlert, Search, ChevronRight, Mail, ShieldCheck, ShieldOff, UserX, UserCheck, Trash2, Info } from 'lucide-react';
import { useAuth } from '@/lib/AuthContext';
import { useAdminAccess } from '@/lib/useAdminAccess';
import { toast } from '@/components/ui/use-toast';
import { adminUsers, setUserRole, timeAgo } from '@/lib/staff-api';

const inputCls = 'w-full border border-slate-300 rounded-lg px-3 py-2.5 text-sm outline-none focus:border-slate-500 bg-white disabled:bg-slate-50';
const btnDark = 'inline-flex items-center justify-center gap-2 bg-slate-900 text-white px-4 py-2.5 rounded-lg text-sm font-medium hover:bg-slate-800 disabled:opacity-50';
const btnLight = 'inline-flex items-center justify-center gap-2 border border-slate-300 text-slate-700 px-4 py-2.5 rounded-lg text-sm font-medium hover:bg-slate-50 disabled:opacity-50';

const STATUS_STYLE = {
  active: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  invited: 'bg-amber-50 text-amber-700 border-amber-200',
  suspended: 'bg-red-50 text-red-700 border-red-200',
};
const STATUS_LABEL = { active: 'Active', invited: 'Invited', suspended: 'Suspended' };

export default function Users() {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const me = (user?.email ? user : user?.user)?.id;

  const { hasPermission, isLoading: permsLoading } = useAdminAccess();
  const canRead = hasPermission('users', 'read');
  const canCreate = hasPermission('users', 'create');
  const canUpdate = hasPermission('users', 'update');
  const canDelete = hasPermission('users', 'delete');
  // admin_user_roles needs users:assign_role (RLS) and roles:manage (role guard trigger)
  const canAssignRole = hasPermission('users', 'assign_role') && hasPermission('roles', 'manage');

  const [search, setSearch] = useState('');
  const [openId, setOpenId] = useState(null);
  const [inviting, setInviting] = useState(false);

  const { data: roles = [] } = useQuery({
    queryKey: ['admin-roles'],
    queryFn: async () => {
      const { data, error } = await supabase.from('admin_roles').select('*').order('name');
      if (error) throw error;
      return data || [];
    },
    enabled: canRead,
  });

  // Staff = anyone with a role assignment, plus profiles marked 'admin' with no role yet
  const { data: staff = [], isLoading: staffLoading } = useQuery({
    queryKey: ['admin-users'],
    queryFn: async () => {
      const [{ data: profiles, error: pErr }, { data: assignments, error: aErr }] = await Promise.all([
        supabase.from('profiles').select('*').order('created_at', { ascending: false }),
        supabase.from('admin_user_roles').select('user_id, role_id'),
      ]);
      if (pErr) throw pErr;
      if (aErr) throw aErr;
      const byUser = new Map();
      (assignments || []).forEach((a) => byUser.set(a.user_id, a.role_id));
      return (profiles || [])
        .filter((p) => byUser.has(p.id) || p.role?.toLowerCase() === 'admin')
        .map((p) => ({ ...p, role_id: byUser.get(p.id) || '' }));
    },
    enabled: canRead,
  });

  // Last sign-in, invite and 2FA state live in Supabase Auth: read through the admin-users function
  const ids = staff.map((s) => s.id);
  const { data: authInfo, isError: authInfoMissing } = useQuery({
    queryKey: ['admin-users-auth', ids.join(',')],
    queryFn: async () => (await adminUsers('list', { user_ids: ids })).users || {},
    enabled: canRead && ids.length > 0,
    retry: false,
    staleTime: 60 * 1000,
  });

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return staff
      .map((s) => {
        const a = authInfo?.[s.id];
        const status = String(s.status ?? '').toLowerCase() === 'blocked' || a?.suspended ? 'suspended' : a?.invited ? 'invited' : 'active';
        return { ...s, auth: a, status, roleName: roles.find((r) => r.id === s.role_id)?.name || '' };
      })
      .filter((s) => !q || `${s.full_name || ''} ${s.email || ''} ${s.roleName}`.toLowerCase().includes(q));
  }, [staff, authInfo, roles, search]);

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ['admin-users'] });
    queryClient.invalidateQueries({ queryKey: ['admin-users-auth'] });
    queryClient.invalidateQueries({ queryKey: ['admin-roles', 'usage'] });
  };

  if (permsLoading || (canRead && staffLoading)) return <div className="p-8 text-slate-500">Loading staff…</div>;

  if (!canRead) {
    return (
      <div className="bg-red-50 border border-red-200 text-red-800 px-6 py-4 rounded-lg flex items-center gap-3">
        <ShieldAlert size={20} />
        <strong>Access Denied:</strong> You do not have permission to view staff accounts.
      </div>
    );
  }

  const open = rows.find((r) => r.id === openId) || null;

  return (
    <div className="max-w-6xl space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl md:text-3xl font-bold font-display uppercase tracking-tight text-slate-900">Staff accounts</h1>
          <p className="text-slate-500 text-sm mt-1">People who can sign in to this admin portal, and what their role lets them do.</p>
        </div>
        {canCreate && (
          <button onClick={() => setInviting(true)} className={btnDark}>
            <Plus size={16} /> Invite staff
          </button>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px] max-w-md">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search by name, email or role" className={`${inputCls} pl-9`} />
        </div>
        <span className="text-xs text-slate-500">{rows.length} of {staff.length} staff</span>
      </div>

      {authInfoMissing && (
        <p className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-4 py-2.5 flex items-center gap-2">
          <Info size={14} className="shrink-0" /> Last sign-in, invite and two-factor details appear once the admin-users function is deployed.
        </p>
      )}

      <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm whitespace-nowrap">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
              <tr>
                <th className="px-5 py-3">Person</th>
                <th className="px-5 py-3">Role</th>
                <th className="px-5 py-3">Status</th>
                <th className="px-5 py-3">Two-factor</th>
                <th className="px-5 py-3">Last sign-in</th>
                <th className="px-3 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((u) => (
                <tr key={u.id} onClick={() => setOpenId(u.id)} className="hover:bg-slate-50 cursor-pointer">
                  <td className="px-5 py-3">
                    <div className="font-semibold text-slate-900 flex items-center gap-2">
                      {u.full_name || '—'}
                      {u.id === me && <span className="text-[10px] font-bold uppercase bg-slate-900 text-white px-1.5 py-0.5 rounded">You</span>}
                    </div>
                    <div className="text-xs text-slate-500">{u.email}</div>
                  </td>
                  <td className="px-5 py-3">
                    {u.roleName
                      ? <span className="px-2.5 py-1 bg-slate-100 text-slate-700 rounded text-xs font-semibold uppercase border border-slate-200">{u.roleName}</span>
                      : <span className="text-xs text-slate-400">No role (no access)</span>}
                  </td>
                  <td className="px-5 py-3">
                    <span className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border ${STATUS_STYLE[u.status]}`}>{STATUS_LABEL[u.status]}</span>
                  </td>
                  <td className="px-5 py-3 text-xs">
                    {!u.auth ? <span className="text-slate-400">—</span>
                      : u.auth.two_factor ? <span className="text-emerald-700 inline-flex items-center gap-1"><ShieldCheck size={14} /> On</span>
                      : <span className="text-slate-500 inline-flex items-center gap-1"><ShieldOff size={14} /> Off</span>}
                  </td>
                  <td className="px-5 py-3 text-xs text-slate-500">{u.auth ? timeAgo(u.auth.last_sign_in_at) : '—'}</td>
                  <td className="px-3 py-3 text-slate-400"><ChevronRight size={16} /></td>
                </tr>
              ))}
              {rows.length === 0 && (
                <tr><td colSpan={6} className="px-6 py-10 text-center text-slate-500">{search ? 'No staff match your search.' : 'No staff yet.'}</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {open && (
        <StaffPanel
          person={open}
          me={me}
          roles={roles}
          perms={{ canUpdate, canDelete, canAssignRole }}
          onClose={() => setOpenId(null)}
          onChanged={refresh}
          onDeleted={() => { setOpenId(null); refresh(); }}
        />
      )}

      {inviting && (
        <InviteDialog roles={roles} canAssignRole={canAssignRole} onClose={() => setInviting(false)} onInvited={() => { setInviting(false); refresh(); }} />
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------- detail panel
function StaffPanel({ person, me, roles, perms, onClose, onChanged, onDeleted }) {
  const isMe = person.id === me;
  const [name, setName] = useState(person.full_name || '');
  const [roleId, setRoleId] = useState(person.role_id || '');
  const [confirm, setConfirm] = useState(null); // { title, body, action, danger, label }

  const run = (fn, done) => ({
    mutationFn: fn,
    onSuccess: (msg) => { toast({ title: msg }); setConfirm(null); done?.(); },
    onError: (err) => { toast({ variant: 'destructive', title: 'Not saved', description: err.message }); setConfirm(null); },
  });

  const saveName = useMutation(run(async () => {
    const { data, error } = await supabase.from('profiles').update({ full_name: name.trim() }).eq('id', person.id).select('id');
    if (error) throw error;
    if (!data?.length) throw new Error('Your role cannot edit this person.');
    return 'Name saved';
  }, onChanged));

  const saveRole = useMutation(run(async () => {
    await setUserRole(person.id, roleId || null);
    return roleId ? 'Role changed' : 'Role removed: they can no longer use the admin portal';
  }, onChanged));

  const suspend = useMutation(run(async () => { await adminUsers('suspend', { user_id: person.id }); return 'Account suspended'; }, onChanged));
  const reactivate = useMutation(run(async () => { await adminUsers('reactivate', { user_id: person.id }); return 'Account reactivated'; }, onChanged));
  const remove = useMutation(run(async () => { await adminUsers('delete', { user_id: person.id }); return 'Account deleted'; }, onDeleted));

  const busy = [saveName, saveRole, suspend, reactivate, remove].some((m) => m.isPending);
  const newRoleName = roles.find((r) => r.id === roleId)?.name;

  return (
    <div className="fixed inset-0 !mt-0 z-[70]">
      <div className="absolute inset-0 bg-slate-900/40" onClick={onClose} />
      <aside className="absolute right-0 top-0 h-full w-full max-w-md bg-white shadow-2xl flex flex-col">
        <header className="flex items-start justify-between gap-3 px-5 py-4 border-b border-slate-200">
          <div className="min-w-0">
            <h2 className="text-lg font-bold text-slate-900 truncate">{person.full_name || person.email}</h2>
            <p className="text-xs text-slate-500 truncate">{person.email}</p>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-full hover:bg-slate-100 text-slate-500" aria-label="Close"><X size={18} /></button>
        </header>

        <div className="flex-1 overflow-y-auto p-5 space-y-6">
          <dl className="grid grid-cols-2 gap-3 text-sm">
            <Info2 label="Status" value={<span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border ${STATUS_STYLE[person.status]}`}>{STATUS_LABEL[person.status]}</span>} />
            <Info2 label="Two-factor" value={!person.auth ? '—' : person.auth.two_factor ? 'On' : 'Off'} />
            <Info2 label="Last sign-in" value={person.auth ? timeAgo(person.auth.last_sign_in_at) : '—'} />
            <Info2 label="Added" value={person.created_at ? new Date(person.created_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '—'} />
          </dl>

          {isMe && (
            <p className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg p-3">
              This is your account. Someone else has to change your role or access. Manage your two-factor sign-in on the{' '}
              <Link to="/security" className="underline font-medium">Security</Link> page.
            </p>
          )}

          <section className="space-y-2">
            <label className="block text-xs font-semibold text-slate-700">Name</label>
            <div className="flex gap-2">
              <input value={name} onChange={(e) => setName(e.target.value)} disabled={!perms.canUpdate && !isMe} className={inputCls} />
              {(perms.canUpdate || isMe) && name.trim() !== (person.full_name || '') && (
                <button onClick={() => saveName.mutate()} disabled={busy} className={btnDark}>Save</button>
              )}
            </div>
          </section>

          <section className="space-y-2">
            <label className="block text-xs font-semibold text-slate-700">Role</label>
            {perms.canAssignRole && !isMe ? (
              <>
                <div className="flex gap-2">
                  <select value={roleId} onChange={(e) => setRoleId(e.target.value)} className={inputCls}>
                    <option value="">No role (no admin access)</option>
                    {roles.map((r) => <option key={r.id} value={r.id}>{r.name}{r.is_active ? '' : ' (inactive)'}</option>)}
                  </select>
                  {roleId !== (person.role_id || '') && (
                    <button
                      disabled={busy}
                      className={btnDark}
                      onClick={() => setConfirm({
                        title: roleId ? `Change role to ${newRoleName}?` : 'Remove their role?',
                        body: roleId
                          ? `${person.full_name || person.email} will get exactly what the ${newRoleName} role allows, starting from their next page load.`
                          : `${person.full_name || person.email} will no longer be able to use the admin portal.`,
                        label: roleId ? 'Change role' : 'Remove role',
                        danger: !roleId,
                        action: () => saveRole.mutate(),
                      })}
                    >
                      Save
                    </button>
                  )}
                </div>
                <p className="text-[11px] text-slate-500">What each role can do is set under <Link to="/roles" className="underline">Roles &amp; permissions</Link>.</p>
              </>
            ) : (
              <p className="text-sm text-slate-800">{person.roleName || 'No role (no admin access)'}</p>
            )}
          </section>

          {!isMe && (perms.canUpdate || perms.canDelete) && (
            <section className="space-y-3 pt-4 border-t border-slate-100">
              <h3 className="text-xs font-semibold text-slate-700">Access</h3>
              {perms.canUpdate && (person.status === 'suspended' ? (
                <button
                  disabled={busy}
                  className={`${btnLight} w-full`}
                  onClick={() => setConfirm({
                    title: 'Reactivate this account?',
                    body: 'They can sign in again with their current role.',
                    label: 'Reactivate',
                    action: () => reactivate.mutate(),
                  })}
                >
                  <UserCheck size={16} /> Reactivate account
                </button>
              ) : (
                <button
                  disabled={busy}
                  className={`${btnLight} w-full`}
                  onClick={() => setConfirm({
                    title: 'Suspend this account?',
                    body: 'They are signed out and cannot sign in until you reactivate them. Their name stays on past orders and in the activity log.',
                    label: 'Suspend',
                    danger: true,
                    action: () => suspend.mutate(),
                  })}
                >
                  <UserX size={16} /> Suspend account
                </button>
              ))}
              {perms.canDelete && (
                <button
                  disabled={busy}
                  className="w-full inline-flex items-center justify-center gap-2 text-sm text-red-600 hover:text-red-700 py-2"
                  onClick={() => setConfirm({
                    title: 'Delete this account permanently?',
                    body: 'This removes their login for good and cannot be undone. Suspending is usually better: it keeps their history.',
                    label: 'Delete permanently',
                    danger: true,
                    confirmText: person.email,
                    action: () => remove.mutate(),
                  })}
                >
                  <Trash2 size={14} /> Delete permanently
                </button>
              )}
            </section>
          )}
        </div>
      </aside>

      {confirm && <ConfirmDialog {...confirm} busy={busy} onCancel={() => setConfirm(null)} />}
    </div>
  );
}

const Info2 = ({ label, value }) => (
  <div className="bg-slate-50 border border-slate-100 rounded-lg px-3 py-2">
    <dt className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">{label}</dt>
    <dd className="mt-1 text-slate-800">{value}</dd>
  </div>
);

// ---------------------------------------------------------------------------- dialogs
function ConfirmDialog({ title, body, label, danger, confirmText, action, onCancel, busy }) {
  const [typed, setTyped] = useState('');
  const blocked = confirmText && typed.trim().toLowerCase() !== confirmText.toLowerCase();
  return (
    <div className="fixed inset-0 !mt-0 z-[80] flex items-center justify-center p-4 bg-slate-900/50">
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-sm p-6">
        <h2 className="text-base font-bold text-slate-900">{title}</h2>
        <p className="text-sm text-slate-600 mt-2">{body}</p>
        {confirmText && (
          <div className="mt-4">
            <label className="block text-xs text-slate-600 mb-1">Type <span className="font-mono font-semibold">{confirmText}</span> to confirm</label>
            <input value={typed} onChange={(e) => setTyped(e.target.value)} className={inputCls} autoFocus />
          </div>
        )}
        <div className="flex gap-2 mt-6">
          <button onClick={onCancel} disabled={busy} className={`${btnLight} flex-1`}>Cancel</button>
          <button
            onClick={action}
            disabled={busy || blocked}
            className={`flex-1 inline-flex items-center justify-center px-4 py-2.5 rounded-lg text-sm font-medium text-white disabled:opacity-50 ${danger ? 'bg-red-600 hover:bg-red-700' : 'bg-slate-900 hover:bg-slate-800'}`}
          >
            {busy ? 'Working…' : label}
          </button>
        </div>
      </div>
    </div>
  );
}

function InviteDialog({ roles, canAssignRole, onClose, onInvited }) {
  const [form, setForm] = useState({ full_name: '', email: '', role_id: '' });
  const set = (patch) => setForm((f) => ({ ...f, ...patch }));
  const invite = useMutation({
    mutationFn: () => adminUsers('invite', { ...form, role_id: form.role_id || null, redirect_to: `${window.location.origin}/set-password` }),
    onSuccess: () => { toast({ title: 'Invitation sent', description: `${form.email} will get an email to set their password.` }); onInvited(); },
    onError: (err) => toast({ variant: 'destructive', title: 'Invitation not sent', description: err.message }),
  });
  const valid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim()) && (!canAssignRole || form.role_id);

  return (
    <div className="fixed inset-0 !mt-0 z-[70] flex items-center justify-center p-4 bg-slate-900/50">
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-md">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
          <h2 className="text-lg font-bold text-slate-900">Invite staff</h2>
          <button onClick={onClose} className="p-1.5 rounded-full hover:bg-slate-100 text-slate-500" aria-label="Close"><X size={18} /></button>
        </div>
        <form className="p-6 space-y-4" onSubmit={(e) => { e.preventDefault(); if (valid) invite.mutate(); }}>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Full name</label>
            <input value={form.full_name} onChange={(e) => set({ full_name: e.target.value })} className={inputCls} placeholder="e.g. Sokha Chan" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Email *</label>
            <div className="relative">
              <Mail size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input type="email" required value={form.email} onChange={(e) => set({ email: e.target.value })} className={`${inputCls} pl-9`} placeholder="name@example.com" />
            </div>
          </div>
          {canAssignRole && (
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Role *</label>
              <select value={form.role_id} onChange={(e) => set({ role_id: e.target.value })} className={inputCls}>
                <option value="">Choose a role…</option>
                {roles.filter((r) => r.is_active).map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
              </select>
            </div>
          )}
          <p className="text-xs text-slate-500">They get an email with a link to choose their own password. Until they do, they show as Invited.</p>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={onClose} className={btnLight}>Cancel</button>
            <button type="submit" disabled={!valid || invite.isPending} className={btnDark}>{invite.isPending ? 'Sending…' : 'Send invitation'}</button>
          </div>
        </form>
      </div>
    </div>
  );
}

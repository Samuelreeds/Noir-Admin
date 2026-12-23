// @ts-nocheck
// Account actions for the Staff accounts and Customers pages.
// Invite / suspend / reactivate / delete run in the `admin-users` Edge Function (they need the
// service key); role changes use the admin_set_user_role() database function (release 9).
import { supabase } from '@/lib/supabase';

export const FUNCTION_MISSING =
  'This action needs the admin-users function. Deploy it in Supabase (supabase functions deploy admin-users) and try again.';
export const RELEASE9_MISSING =
  'Role changes need database release 9. Run sql/release9-staff-access.sql in Supabase and try again.';

/** Calls the admin-users function. Resolves with its JSON, or throws an Error with a readable message. */
export async function adminUsers(action, payload = {}) {
  const { data, error } = await supabase.functions.invoke('admin-users', { body: { action, ...payload } });
  if (!error) return data;
  // The function answered with an error message
  const res = error.context;
  if (res && typeof res.json === 'function') {
    if (res.status === 404) throw new Error(FUNCTION_MISSING);
    const body = await res.json().catch(() => null);
    throw new Error(body?.error || error.message);
  }
  // Could not reach it at all (not deployed, or offline)
  throw new Error(FUNCTION_MISSING);
}

/** Gives a person a role (or removes it with roleId = null) in one step, with the database's checks. */
export async function setUserRole(userId, roleId) {
  const { error } = await supabase.rpc('admin_set_user_role', { p_user_id: userId, p_role_id: roleId || null });
  if (!error) return;
  if (error.code === 'PGRST202' || /admin_set_user_role/.test(error.message || '')) throw new Error(RELEASE9_MISSING);
  throw new Error(error.message);
}

/** "3 days ago", "Never" … */
export function timeAgo(iso) {
  if (!iso) return 'Never';
  const s = Math.round((Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return 'Just now';
  const m = Math.round(s / 60); if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60); if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24); if (d < 30) return `${d} day${d === 1 ? '' : 's'} ago`;
  return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

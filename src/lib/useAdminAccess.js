// @ts-nocheck
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/AuthContext';

// Staff access comes only from active role assignments in admin_user_roles.
// Email lists, user_metadata.role and profiles.role are NOT trusted.
// The database (RLS + has_permission) is the real enforcement; this only drives the UI.

export const adminAccessKey = (userId) => ['admin-access', userId];

const NO_ACCESS = { isStaff: false, roleNames: [], permissions: [] };

export async function fetchAdminAccess(userId) {
  if (!userId) return NO_ACCESS;

  // A blocked profile has no staff access (the database's has_permission applies the same rule)
  const { data: profile, error: profileError } = await supabase
    .from('profiles')
    .select('status')
    .eq('id', userId)
    .maybeSingle();
  if (profileError) throw profileError;
  if (String(profile?.status ?? '').toLowerCase() === 'blocked') return NO_ACCESS;

  const { data, error } = await supabase
    .from('admin_user_roles')
    .select(`
      admin_roles!inner (
        name,
        is_active,
        admin_role_permissions (
          admin_permissions ( resource, action )
        )
      )
    `)
    .eq('user_id', userId)
    .eq('admin_roles.is_active', true);

  if (error) throw error;

  const roles = (data || []).map((row) => row.admin_roles).filter(Boolean);
  const permissions = new Set();
  roles.forEach((role) => {
    (role.admin_role_permissions || []).forEach((rp) => {
      const p = rp.admin_permissions;
      if (p?.resource && p?.action) permissions.add(`${p.resource}:${p.action}`);
    });
  });

  return {
    isStaff: roles.length > 0,
    roleNames: roles.map((r) => r.name),
    permissions: [...permissions],
  };
}

export function useAdminAccess() {
  const { user } = useAuth();
  const actualUser = user?.email ? user : user?.user;
  const userId = actualUser?.id;

  const query = useQuery({
    queryKey: adminAccessKey(userId),
    queryFn: () => fetchAdminAccess(userId),
    enabled: !!userId,
    staleTime: 60 * 1000,
    retry: 1,
  });

  const access = query.data || NO_ACCESS;
  const hasPermission = (resource, action = 'read') =>
    access.permissions.includes(`${resource}:${action}`);

  return {
    userId,
    isStaff: access.isStaff,
    roleNames: access.roleNames,
    permissions: access.permissions,
    hasPermission,
    isLoading: !!userId && query.isLoading,
    isError: query.isError,
    refetch: query.refetch,
  };
}

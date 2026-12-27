// admin-users: staff and customer account actions that need the service key.
// Called by the admin portal (Staff accounts and Customers pages) with the signed-in
// staff member's token. Every action re-checks that person's permissions here.
//
// Actions (POST JSON { action, ... }):
//   list                                  -> sign-in details for staff (users:read)
//   invite      { email, full_name, role_id, redirect_to }   (users:create)
//   create_customer { full_name, phone?, email? }  add a customer by hand (customers:update or users:create)
//   suspend     { user_id }   block sign-in              (users:update, or customers:update for customers)
//   reactivate  { user_id }   allow sign-in again        (same)
//   delete      { user_id }   delete the login for good  (users:delete, or customers:delete for customers)
//
// Role changes go through the admin_set_user_role() database function with the caller's
// token, so the database's own role checks and audit log apply.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? ''
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
const ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY') ?? ''
const SUSPEND_FOR = '876000h' // ~100 years; 'none' lifts it
// Customers added without an email get a unique address here. It can't receive mail,
// and the admin Customers page shows it as "No email".
const NO_EMAIL_DOMAIN = 'no-email.local'

class HttpError extends Error {
  status: number
  constructor(status: number, message: string) { super(message); this.status = status }
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })

// Same rules as the admin app's useAdminAccess: active role assignments, blocked profiles have none
async function permissionsOf(admin: any, userId: string): Promise<Set<string>> {
  const { data: profile } = await admin.from('profiles').select('status').eq('id', userId).maybeSingle()
  if (String(profile?.status ?? '').toLowerCase() === 'blocked') return new Set()
  const { data, error } = await admin
    .from('admin_user_roles')
    .select('admin_roles!inner(is_active, admin_role_permissions(admin_permissions(resource, action)))')
    .eq('user_id', userId)
    .eq('admin_roles.is_active', true)
  if (error) throw error
  const perms = new Set<string>()
  for (const row of data ?? []) {
    for (const rp of row.admin_roles?.admin_role_permissions ?? []) {
      const p = rp.admin_permissions
      if (p?.resource && p?.action) perms.add(`${p.resource}:${p.action}`)
    }
  }
  return perms
}

async function isStaff(admin: any, userId: string) {
  const { count } = await admin.from('admin_user_roles').select('user_id', { count: 'exact', head: true }).eq('user_id', userId)
  return (count ?? 0) > 0
}

// True when userId is the only active, unblocked SUPER_ADMIN
async function isLastSuperAdmin(admin: any, userId: string) {
  const { data: role } = await admin.from('admin_roles').select('id').eq('name', 'SUPER_ADMIN').maybeSingle()
  if (!role) return false
  const { data: rows } = await admin.from('admin_user_roles').select('user_id').eq('role_id', role.id)
  const holders = [...new Set((rows ?? []).map((r: any) => r.user_id))] as string[]
  if (!holders.includes(userId)) return false
  const others = holders.filter((id) => id !== userId)
  if (!others.length) return true
  const { data: profiles } = await admin.from('profiles').select('id, status').in('id', others)
  return !(profiles ?? []).some((p: any) => String(p.status ?? '').toLowerCase() !== 'blocked')
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405)

  try {
    const authHeader = req.headers.get('Authorization') ?? ''
    if (!authHeader.startsWith('Bearer ')) throw new HttpError(401, 'Not signed in.')

    const admin = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } })
    // Acts as the signed-in staff member (database permission checks and audit log apply)
    const asCaller = createClient(SUPABASE_URL, ANON_KEY, {
      global: { headers: { Authorization: authHeader } },
      auth: { persistSession: false },
    })

    const { data: { user: caller }, error: callerError } = await admin.auth.getUser(authHeader.slice(7))
    if (callerError || !caller) throw new HttpError(401, 'Not signed in.')
    const perms = await permissionsOf(admin, caller.id)
    const can = (p: string) => perms.has(p)

    const body = await req.json().catch(() => ({}))
    const action = String(body.action ?? '')

    // audit_logs only accepts a fixed list of actions, so account events are stored as
    // SECURITY_UPDATE with the event name in the details.
    const logEvent = async (event: string, details: Record<string, unknown>) => {
      try { await asCaller.rpc('log_admin_event', { p_action: 'SECURITY_UPDATE', p_table: 'auth.users', p_details: { event, ...details } }) } catch { /* logging is best effort */ }
    }

    // ------------------------------------------------------------------ list
    if (action === 'list') {
      if (!can('users:read')) throw new HttpError(403, 'You do not have permission to view staff.')
      const ids = new Set<string>(Array.isArray(body.user_ids) ? body.user_ids.map(String) : [])
      const out: Record<string, unknown> = {}
      for (let page = 1; page <= 50; page++) {
        const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 1000 })
        if (error) throw error
        for (const u of data.users) {
          if (ids.size && !ids.has(u.id)) continue
          out[u.id] = {
            last_sign_in_at: u.last_sign_in_at ?? null,
            invited: !!u.invited_at && !u.last_sign_in_at,
            suspended: !!u.banned_until && new Date(u.banned_until) > new Date(),
            two_factor: (u.factors ?? []).some((f: any) => f.status === 'verified'),
          }
        }
        if (data.users.length < 1000) break
      }
      // The bulk user list does not reliably include MFA factors, so ask per person.
      // Only for the requested ids (the staff page sends its staff), which keeps this small.
      if (ids.size) {
        await Promise.all(Object.keys(out).map(async (id) => {
          const { data, error } = await admin.auth.admin.mfa.listFactors({ userId: id })
          if (error) return // keep what the bulk list said
          ;(out[id] as Record<string, unknown>).two_factor =
            (data?.factors ?? []).some((f: any) => f.status === 'verified')
        }))
      }
      return json({ users: out })
    }

    // ---------------------------------------------------------------- invite
    if (action === 'invite') {
      if (!can('users:create')) throw new HttpError(403, 'You do not have permission to add staff.')
      const email = String(body.email ?? '').trim().toLowerCase()
      const fullName = String(body.full_name ?? '').trim()
      const roleId = body.role_id ? String(body.role_id) : null
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpError(400, 'Enter a valid email address.')
      if (roleId && !(can('users:assign_role') && can('roles:manage'))) throw new HttpError(403, 'You do not have permission to give roles.')

      const redirectTo = typeof body.redirect_to === 'string' && /^https?:\/\//.test(body.redirect_to) ? body.redirect_to : undefined
      const { data: invited, error: inviteError } = await admin.auth.admin.inviteUserByEmail(email, {
        redirectTo,
        data: { full_name: fullName },
      })
      if (inviteError) {
        if (/already|registered|exists/i.test(inviteError.message)) {
          throw new HttpError(409, 'This email already has an account. Ask them to sign in, or use a different email.')
        }
        throw new HttpError(400, inviteError.message)
      }
      const newId = invited.user.id

      // Profile + role. If either fails, remove the half-made account so nothing is left behind.
      try {
        const { error: profileError } = await admin.from('profiles').upsert({ id: newId, email, full_name: fullName || null, role: 'admin' })
        if (profileError) throw profileError
        if (roleId) {
          const { error: roleError } = await asCaller.rpc('admin_set_user_role', { p_user_id: newId, p_role_id: roleId })
          if (roleError) throw roleError
        }
      } catch (err) {
        await admin.auth.admin.deleteUser(newId)
        throw new HttpError(400, `Invite cancelled: ${(err as Error).message}`)
      }
      await logEvent('STAFF_INVITED', { email, role_id: roleId })
      return json({ ok: true, user_id: newId })
    }

    // ------------------------------------------------------- create_customer
    if (action === 'create_customer') {
      if (!(can('customers:update') || can('users:create'))) throw new HttpError(403, 'You do not have permission to add customers.')
      const fullName = String(body.full_name ?? '').trim().replace(/\s+/g, ' ')
      const phone = String(body.phone ?? '').trim()
      const givenEmail = String(body.email ?? '').trim().toLowerCase()
      if (!fullName) throw new HttpError(400, "Enter the customer's name.")
      if (fullName.length > 120) throw new HttpError(400, 'The name is too long (120 characters at most).')
      if (!phone && !givenEmail) throw new HttpError(400, 'Enter a phone number or an email.')
      if (phone && !/^\+?[0-9][0-9 ()-]{5,22}$/.test(phone)) throw new HttpError(400, 'Enter a valid phone number.')
      if (givenEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(givenEmail)) throw new HttpError(400, 'Enter a valid email address.')
      if (givenEmail.endsWith('@' + NO_EMAIL_DOMAIN)) throw new HttpError(400, 'Enter a real email address, or leave it empty.')

      if (phone) {
        const { data: samePhone } = await admin.from('profiles').select('full_name').eq('phone', phone).limit(1)
        if (samePhone?.length) throw new HttpError(409, `This phone number already belongs to ${samePhone[0].full_name || 'another customer'}.`)
      }

      const email = givenEmail || `${crypto.randomUUID()}@${NO_EMAIL_DOMAIN}`
      // No password: with a real email the customer can set one later with "Forgot password".
      const { data: created, error: createError } = await admin.auth.admin.createUser({
        email,
        email_confirm: true,
        user_metadata: { full_name: fullName, phone: phone || null, added_by_staff: true },
      })
      if (createError) {
        if (/already|registered|exists/i.test(createError.message)) throw new HttpError(409, 'This email already has an account.')
        throw new HttpError(400, createError.message)
      }
      const newId = created.user.id

      // The sign-up trigger does not fill profiles, so create it here; undo the login if that fails.
      const { error: profileError } = await admin.from('profiles').upsert({
        id: newId, email, full_name: fullName, phone: phone || null, role: 'customer', status: 'active',
      })
      if (profileError) {
        await admin.auth.admin.deleteUser(newId)
        throw new HttpError(400, `Customer not added: ${profileError.message}`)
      }
      await logEvent('CUSTOMER_CREATED', { user_id: newId, name: fullName, has_email: !!givenEmail, has_phone: !!phone })
      return json({ ok: true, user_id: newId })
    }

    // ------------------------------------------------ suspend / reactivate / delete
    if (action === 'suspend' || action === 'reactivate' || action === 'delete') {
      const targetId = String(body.user_id ?? '')
      if (!targetId) throw new HttpError(400, 'Missing user_id.')
      if (targetId === caller.id) throw new HttpError(400, 'You cannot do this to your own account.')

      const staffTarget = await isStaff(admin, targetId)
      const verb = action === 'delete' ? 'delete' : 'update'
      const allowed = staffTarget ? can(`users:${verb}`) : can(`users:${verb}`) || can(`customers:${verb}`)
      if (!allowed) throw new HttpError(403, 'You do not have permission to do this.')

      if (action !== 'reactivate' && staffTarget && await isLastSuperAdmin(admin, targetId)) {
        throw new HttpError(400, 'This is the last super admin. Give someone else the SUPER_ADMIN role first.')
      }

      if (action === 'suspend' || action === 'reactivate') {
        const { error: banError } = await admin.auth.admin.updateUserById(targetId, { ban_duration: action === 'suspend' ? SUSPEND_FOR : 'none' })
        if (banError) throw new HttpError(400, banError.message)
        const { error: statusError } = await admin.from('profiles').update({ status: action === 'suspend' ? 'blocked' : 'active' }).eq('id', targetId)
        if (statusError) throw new HttpError(400, statusError.message)
        await logEvent(action === 'suspend' ? 'ACCOUNT_SUSPENDED' : 'ACCOUNT_REACTIVATED', { user_id: targetId, staff: staffTarget })
        return json({ ok: true })
      }

      // delete: remove the role first (as the caller, so the role guard and audit log apply)
      let previousRole: string | null = null
      if (staffTarget) {
        if (!(can('users:assign_role') && can('roles:manage'))) {
          throw new HttpError(403, 'Removing a staff member also removes their role, which needs role permissions.')
        }
        const { data: roleRow } = await admin.from('admin_user_roles').select('role_id').eq('user_id', targetId).limit(1).maybeSingle()
        previousRole = roleRow?.role_id ?? null
        const { error: roleError } = await asCaller.rpc('admin_set_user_role', { p_user_id: targetId, p_role_id: null })
        if (roleError) throw new HttpError(400, roleError.message)
      }
      const { data: target } = await admin.from('profiles').select('email').eq('id', targetId).maybeSingle()
      const { error: deleteError } = await admin.auth.admin.deleteUser(targetId)
      if (deleteError) {
        if (previousRole) await asCaller.rpc('admin_set_user_role', { p_user_id: targetId, p_role_id: previousRole }) // put it back
        throw new HttpError(400, `Could not delete this account (${deleteError.message}). It may be linked to orders: suspend it instead.`)
      }
      await admin.from('profiles').delete().eq('id', targetId) // no-op when the database already removed it
      await logEvent('ACCOUNT_DELETED', { user_id: targetId, email: target?.email ?? null, staff: staffTarget })
      return json({ ok: true })
    }

    throw new HttpError(400, 'Unknown action.')
  } catch (err) {
    const status = err instanceof HttpError ? err.status : 500
    return json({ error: (err as Error).message || 'Something went wrong.' }, status)
  }
})

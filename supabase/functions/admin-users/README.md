# admin-users

Account actions for **Staff & Access → Staff accounts** and **Customer**. These actions need the
Supabase service key, so they run here and never in the browser.

| Action | Who may call it | What it does |
| --- | --- | --- |
| `list` | `users:read` | Last sign-in, invited, suspended and two-factor state for staff rows |
| `invite` | `users:create`, plus `users:assign_role` and `roles:manage` to give a role | Emails an invitation, creates the profile and sets the role. Rolls back the login if a later step fails |
| `suspend` / `reactivate` | `users:update` (customers: `users:update` or `customers:update`) | Bans or unbans the login and marks the profile `blocked` / `active`. Refuses to suspend yourself or the last super admin |
| `delete` | `users:delete` (customers: `users:delete` or `customers:delete`) | Removes the role, the login and the profile. If removing the login fails, the role is restored |

Role changes do not go through this function. The page calls the `admin_set_user_role()`
database function directly.

## Setup

1. Run `sql/release9-staff-access.sql` in the Supabase SQL Editor. It adds `admin_set_user_role()`,
   the `customers` permissions and the audit-log `id` fix.
2. Deploy the function from this repository:
   `supabase functions deploy admin-users`
   Supabase provides `SUPABASE_URL`, `SUPABASE_ANON_KEY` and `SUPABASE_SERVICE_ROLE_KEY` to the
   function, so you don't need to set any secrets.
3. In Supabase, open **Authentication → URL Configuration** and add `<admin portal URL>/set-password`
   to **Redirect URLs**, so invitation links open the password page.

Until step 2 is done, the Staff accounts page lists people without sign-in details, and invite,
suspend and delete show a message asking for the deploy. Blocking a customer still marks the
profile, but the customer can keep signing in until the function is deployed.

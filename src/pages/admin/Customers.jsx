// @ts-nocheck
import React, { useState, useEffect } from 'react';
import { RefreshCcw, Download, Search, Eye, Trash2, Ban, ChevronLeft, ChevronRight, Unlock, ArrowLeft, ExternalLink, Package, UserPlus, X, Send } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useAdminAccess } from '@/lib/useAdminAccess';
import { adminUsers, FUNCTION_MISSING } from '@/lib/staff-api';
import { toast } from '@/components/ui/use-toast';
import { toCSV, downloadCSV } from '@/lib/csv';

const ITEMS_PER_PAGE = 20;
const KHR_RATE = 4100;
// Customers added by staff without an email get a placeholder address (admin-users function),
// and customers who sign in with Telegram get "<telegram id>@telegram.local". Neither is a real inbox.
const NO_EMAIL_DOMAIN = '@no-email.local';
const TELEGRAM_EMAIL_DOMAIN = '@telegram.local';
const realEmail = (/** @type {string | null | undefined} */ email) =>
  (email && !email.endsWith(NO_EMAIL_DOMAIN) && !email.endsWith(TELEGRAM_EMAIL_DOMAIN) ? email : '');
/**
 * The Telegram account a customer signed in with, or null. The username comes from
 * profiles.telegram_username (release 17 SQL); it is "" when they have none.
 * @param {any} c  profile row
 */
const telegramOf = (c) => {
  const email = String(c?.email || '');
  const id = String(c?.telegram_id || (email.endsWith(TELEGRAM_EMAIL_DOMAIN) ? email.slice(0, -TELEGRAM_EMAIL_DOMAIN.length) : ''));
  if (!/^\d+$/.test(id)) return null;
  const username = String(c?.telegram_username || '').replace(/^@/, '');
  return { id, username: /^[A-Za-z0-9_]{4,32}$/.test(username) ? username : '' };
};

/** "@username" linked to a Telegram chat with the customer, or a note when they have no username. */
function TelegramContact({ account, className = '' }) {
  if (!account) return null;
  if (!account.username) {
    return (
      <span className={`inline-flex items-center gap-1 text-slate-500 ${className}`} title={`Telegram ID ${account.id}. They have no public username, so contact them by phone.`}>
        <Send size={12} aria-hidden="true" /> Telegram, no username
      </span>
    );
  }
  return (
    <a href={`https://t.me/${account.username}`} target="_blank" rel="noreferrer" aria-label={`Message @${account.username} on Telegram`}
      className={`inline-flex items-center gap-1 text-sky-700 hover:underline ${className}`}>
      <Send size={12} aria-hidden="true" /> @{account.username}
    </a>
  );
}
const EMPTY_NEW_CUSTOMER = { full_name: '', phone: '', email: '' };

export default function Customers() {
  const [searchQuery, setSearchQuery] = useState('');
  const [currentPage, setCurrentPage] = useState(1);

  const [viewCustomer, setViewCustomer] = useState(/** @type {any} */ (null));
  const [deleteCustomer, setDeleteCustomer] = useState(/** @type {any} */ (null));
  const [blockCustomer, setBlockCustomer] = useState(/** @type {any} */ (null));
  const [showAdd, setShowAdd] = useState(false);
  const [newCustomer, setNewCustomer] = useState(EMPTY_NEW_CUSTOMER);
  const [addError, setAddError] = useState('');

  const queryClient = useQueryClient();

  // Customers have their own permission (release 9); the older users permission still works.
  const { hasPermission } = useAdminAccess();
  const canRead = hasPermission('customers', 'read') || hasPermission('users', 'read');
  const canUpdate = hasPermission('customers', 'update') || hasPermission('users', 'update');
  const canDelete = hasPermission('customers', 'delete') || hasPermission('users', 'delete');
  // Same rule as the admin-users function's create_customer action.
  const canCreate = hasPermission('customers', 'update') || hasPermission('users', 'create');

  const { data: customers = [], isLoading, refetch, isFetching } = useQuery({
    queryKey: ['admin-customers-with-orders'],
    enabled: canRead,
    queryFn: async () => {
      const { data: profiles, error: pError } = await supabase.from('profiles').select('*').order('created_at', { ascending: false });
      if (pError) throw pError;

      const { data: orders, error: oError } = await supabase.from('orders').select('*').order('created_at', { ascending: false });
      if (oError) throw oError;

      // Staff accounts live under Staff & Access, not here. If role assignments can't be read,
      // the profile's own role flag still identifies staff.
      const { data: roleRows } = await supabase.from('admin_user_roles').select('user_id');
      const staffIds = new Set((roleRows || []).map((/** @type {any} */ r) => r.user_id));

      return (profiles || []).filter((/** @type {any} */ p) => p.role !== 'admin' && !staffIds.has(p.id)).map((/** @type {any} */ profile) => {
        const userOrders = (orders || []).filter(o => o.user_id === profile.id);
        const totalSpend = userOrders.reduce((sum, o) => sum + (o.grand_total || 0), 0);
        return { ...profile, orders: userOrders, totalOrders: userOrders.length, totalSpend: totalSpend, status: profile.status || 'active' };
      });
    },
    staleTime: 5 * 60 * 1000,
  });

  // Deleting removes the sign-in as well as the profile, so it runs in the admin-users function.
  // There is no profile-only fallback: that used to leave a login behind that could still sign in.
  const deleteMutation = useMutation({
    mutationFn: async (/** @type {string} */ id) => {
      await adminUsers('delete', { user_id: id });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-customers-with-orders'] });
      setDeleteCustomer(null);
      setViewCustomer(null);
      toast({ title: 'Customer deleted', description: 'Their login and profile were removed.' });
    },
    onError: (err) => toast({ variant: 'destructive', title: 'Could not delete customer', description: err.message })
  });

  // Blocking suspends the sign-in (admin-users function) and marks the profile blocked.
  // Until the function is deployed, only the profile is marked.
  const toggleBlockMutation = useMutation({
    mutationFn: async (/** @type {{ id: string, currentStatus: string }} */ { id, currentStatus }) => {
      const unblock = currentStatus === 'blocked';
      try {
        await adminUsers(unblock ? 'reactivate' : 'suspend', { user_id: id });
        return { loginChanged: true, unblock };
      } catch (err) {
        if (err.message !== FUNCTION_MISSING) throw err;
        const { data, error } = await supabase.from('profiles').update({ status: unblock ? 'active' : 'blocked' }).eq('id', id).select('id');
        if (error) throw error;
        if (!data?.length) throw new Error('You do not have permission to change this customer.');
        return { loginChanged: false, unblock };
      }
    },
    onSuccess: ({ loginChanged, unblock }) => {
      queryClient.invalidateQueries({ queryKey: ['admin-customers-with-orders'] });
      setBlockCustomer(null);
      if (viewCustomer) { setViewCustomer((/** @type {any} */ prev) => prev ? ({ ...prev, status: unblock ? 'active' : 'blocked' }) : null); }
      toast(loginChanged
        ? { title: unblock ? 'Customer unblocked' : 'Customer blocked', description: unblock ? 'They can sign in again.' : 'They can no longer sign in.' }
        : { title: unblock ? 'Marked as active' : 'Marked as blocked', description: 'Only the profile was changed. Deploy the admin-users function to also stop or restore their sign-in.' });
    },
    onError: (err) => toast({ variant: 'destructive', title: 'Could not update customer', description: err.message })
  });

  // Exports the customer list already loaded on this page (same rows and totals you see).
  const exportCustomers = () => {
    if (!customers.length) return toast({ title: 'Nothing to export', description: 'There are no customers yet.' });
    const rows = customers.map((/** @type {any} */ c) => ({
      'Name': c.full_name || '',
      'Email': realEmail(c.email),
      'Phone': c.phone || '',
      'Telegram': (() => { const tg = telegramOf(c); return tg ? (tg.username ? '@' + tg.username : `id ${tg.id}`) : ''; })(),
      'Registered': c.created_at ? new Date(c.created_at).toISOString().slice(0, 16).replace('T', ' ') : '',
      'Total Orders': c.totalOrders,
      'Total Spend (USD)': Number(c.totalSpend || 0).toFixed(2),
      'Status': String(c.status || 'active').toUpperCase(),
      'Customer ID': c.id,
    }));
    downloadCSV(toCSV(rows), `NOIR_CUSTOMERS_${new Date().toISOString().split('T')[0]}.csv`);
    toast({ title: 'Customers exported', description: `${rows.length} customer${rows.length === 1 ? '' : 's'} downloaded.` });
  };

  const addCustomerMutation = useMutation({
    mutationFn: async (/** @type {typeof EMPTY_NEW_CUSTOMER} */ values) => adminUsers('create_customer', {
      full_name: values.full_name.trim(), phone: values.phone.trim(), email: values.email.trim(),
    }),
    onSuccess: (_data, values) => {
      queryClient.invalidateQueries({ queryKey: ['admin-customers-with-orders'] });
      setShowAdd(false);
      setNewCustomer(EMPTY_NEW_CUSTOMER);
      toast({ title: 'Customer added', description: `${values.full_name.trim()} is now in your customer list.` });
    },
    // An older admin-users function (deployed before this action existed) answers 'Unknown action.'
    onError: (/** @type {any} */ err) => setAddError(err.message === 'Unknown action.'
      ? 'Adding customers needs the updated admin-users function. Deploy it in Supabase (supabase functions deploy admin-users) and try again.'
      : err.message || 'Could not add the customer.'),
  });

  const submitNewCustomer = (/** @type {React.FormEvent} */ e) => {
    e.preventDefault();
    const name = newCustomer.full_name.trim();
    const phone = newCustomer.phone.trim();
    const email = newCustomer.email.trim();
    if (!name) return setAddError("Enter the customer's name.");
    if (!phone && !email) return setAddError('Enter a phone number or an email.');
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return setAddError('Enter a valid email address.');
    setAddError('');
    addCustomerMutation.mutate(newCustomer);
  };

  const closeAdd = () => {
    if (addCustomerMutation.isPending) return;
    setShowAdd(false);
    setAddError('');
  };

  useEffect(() => { setCurrentPage(1); }, [searchQuery]);

  const filteredCustomers = customers.filter((/** @type {any} */ customer) => {
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      const tg = telegramOf(customer);
      const searchString = `${customer.id} ${customer.full_name || ''} ${realEmail(customer.email)} ${customer.phone || ''} ${tg ? '@' + tg.username + ' telegram' : ''}`.toLowerCase();
      if (!searchString.includes(q)) return false;
    }
    return true;
  });

  const totalPages = Math.ceil(filteredCustomers.length / ITEMS_PER_PAGE) || 1;
  const paginatedCustomers = filteredCustomers.slice((currentPage - 1) * ITEMS_PER_PAGE, currentPage * ITEMS_PER_PAGE);

  const formatDateTime = (/** @type {string} */ iso) => {
    if (!iso) return 'N/A';
    const d = new Date(iso);
    const pad = (/** @type {number} */ n) => n.toString().padStart(2, '0');
    return `${pad(d.getDate())}-${pad(d.getMonth() + 1)}-${d.getFullYear()} ${d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true })}`;
  };

  const formatDateShort = (/** @type {string} */ iso) => {
    if (!iso) return 'N/A';
    return new Date(iso).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
  };

  const getAvatarColor = (/** @type {string} */ name) => {
    const colors = ['bg-emerald-500', 'bg-amber-500', 'bg-rose-500', 'bg-blue-500', 'bg-indigo-500', 'bg-purple-500'];
    if (!name) return colors[0];
    return colors[name.charCodeAt(0) % colors.length];
  };

  // Confirmation dialogs, shared by the list and the customer detail view.
  const modals = (
    <>
      {deleteCustomer && (
        <div className="fixed inset-0 !mt-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-sm overflow-hidden animate-in fade-in zoom-in-95 duration-200">
            <div className="p-6 text-center">
              <div className="w-16 h-16 bg-rose-50 rounded-full flex items-center justify-center mx-auto mb-4"><Trash2 size={28} className="text-rose-500" /></div>
              <h2 className="text-xl font-bold text-slate-900 mb-2">Delete Customer?</h2>
              <p className="text-sm text-slate-500 mb-6">Are you sure you want to permanently delete <span className="font-semibold text-slate-800">{deleteCustomer.full_name || 'this customer'}</span>? Their login and profile are removed and this cannot be undone. To keep the account but stop sign-in, block it instead.</p>
              <div className="flex justify-center gap-3">
                <button onClick={() => setDeleteCustomer(null)} disabled={deleteMutation.isPending} className="px-5 py-2.5 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors w-full">Cancel</button>
                <button onClick={() => deleteMutation.mutate(deleteCustomer.id)} disabled={deleteMutation.isPending} className="px-5 py-2.5 text-sm font-medium bg-rose-600 text-white rounded-lg hover:bg-rose-700 transition-colors w-full flex items-center justify-center gap-2">
                  {deleteMutation.isPending ? 'Deleting...' : 'Delete'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {showAdd && (
        <div className="fixed inset-0 !mt-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm" onClick={closeAdd}>
          <form
            onSubmit={submitNewCustomer}
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-labelledby="add-customer-title"
            className="bg-white rounded-xl shadow-xl w-full max-w-md overflow-hidden animate-in fade-in zoom-in-95 duration-200"
          >
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 id="add-customer-title" className="text-lg font-bold text-slate-900">Add customer</h2>
              <button type="button" onClick={closeAdd} className="p-1.5 rounded-full hover:bg-slate-100 text-slate-500" aria-label="Close"><X size={18} /></button>
            </div>
            <div className="p-6 space-y-4">
              <label className="block">
                <span className="text-xs font-semibold text-slate-700">Full name <span className="text-rose-600">*</span></span>
                <input autoFocus value={newCustomer.full_name} onChange={(e) => setNewCustomer((v) => ({ ...v, full_name: e.target.value }))} maxLength={120} autoComplete="off" className="mt-1 w-full border border-slate-300 rounded-lg px-3 py-2 text-sm outline-none focus:border-slate-900" placeholder="e.g. Sok Dara" />
              </label>
              <label className="block">
                <span className="text-xs font-semibold text-slate-700">Phone</span>
                <input type="tel" inputMode="tel" value={newCustomer.phone} onChange={(e) => setNewCustomer((v) => ({ ...v, phone: e.target.value }))} maxLength={24} autoComplete="off" className="mt-1 w-full border border-slate-300 rounded-lg px-3 py-2 text-sm outline-none focus:border-slate-900" placeholder="e.g. 012 345 678" />
              </label>
              <label className="block">
                <span className="text-xs font-semibold text-slate-700">Email</span>
                <input type="email" value={newCustomer.email} onChange={(e) => setNewCustomer((v) => ({ ...v, email: e.target.value }))} maxLength={254} autoComplete="off" className="mt-1 w-full border border-slate-300 rounded-lg px-3 py-2 text-sm outline-none focus:border-slate-900" placeholder="Optional" />
              </label>
              <p className="text-xs text-slate-500 leading-relaxed">Enter a phone number, an email, or both. No email is sent. A customer with an email can sign in on the store later by choosing "Forgot password" to set their password.</p>
              {addError && <p role="alert" className="text-sm font-medium text-rose-600 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">{addError}</p>}
            </div>
            <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex justify-end gap-3">
              <button type="button" onClick={closeAdd} disabled={addCustomerMutation.isPending} className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg transition-colors">Cancel</button>
              <button type="submit" disabled={addCustomerMutation.isPending} className="px-4 py-2 text-sm font-semibold bg-slate-900 text-white rounded-lg hover:bg-slate-800 transition-colors disabled:opacity-50 flex items-center gap-2">
                {addCustomerMutation.isPending ? <RefreshCcw size={14} className="animate-spin" /> : <UserPlus size={14} />}
                {addCustomerMutation.isPending ? 'Adding...' : 'Add customer'}
              </button>
            </div>
          </form>
        </div>
      )}

      {blockCustomer && (
        <div className="fixed inset-0 !mt-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-sm overflow-hidden animate-in fade-in zoom-in-95 duration-200">
            <div className="p-6 text-center">
              <div className={`w-16 h-16 rounded-full flex items-center justify-center mx-auto mb-4 ${blockCustomer.status === 'blocked' ? 'bg-emerald-50 text-emerald-500' : 'bg-amber-50 text-amber-500'}`}>
                {blockCustomer.status === 'blocked' ? <Unlock size={28} /> : <Ban size={28} />}
              </div>
              <h2 className="text-xl font-bold text-slate-900 mb-2">{blockCustomer.status === 'blocked' ? 'Unblock Customer?' : 'Block Customer?'}</h2>
              <p className="text-sm text-slate-500 mb-6">
                {blockCustomer.status === 'blocked' 
                  ? `Are you sure you want to restore access for ${blockCustomer.full_name || 'this customer'}?` 
                  : `Are you sure you want to block ${blockCustomer.full_name || 'this customer'}? They will no longer be able to sign in. You can unblock them later.`}
              </p>
              <div className="flex justify-center gap-3">
                <button onClick={() => setBlockCustomer(null)} disabled={toggleBlockMutation.isPending} className="px-5 py-2.5 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors w-full">Cancel</button>
                <button onClick={() => toggleBlockMutation.mutate({ id: blockCustomer.id, currentStatus: blockCustomer.status })} disabled={toggleBlockMutation.isPending} className={`px-5 py-2.5 text-sm font-medium text-white rounded-lg transition-colors w-full flex items-center justify-center gap-2 ${blockCustomer.status === 'blocked' ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-amber-600 hover:bg-amber-700'}`}>
                  {toggleBlockMutation.isPending ? 'Updating...' : blockCustomer.status === 'blocked' ? 'Unblock' : 'Block'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );

  if (!canRead) {
    return (
      <div className="w-full bg-white rounded-md shadow-sm border border-slate-200 p-10 text-center">
        <h1 className="text-lg font-semibold text-slate-900">No access to customers</h1>
        <p className="text-sm text-slate-500 mt-1">Your role does not include viewing customers. Ask a super admin if you need it.</p>
      </div>
    );
  }

  if (viewCustomer) {
    const displayName = viewCustomer.full_name || realEmail(viewCustomer.email).split('@')[0] || 'Unknown';
    const initial = displayName.charAt(0).toUpperCase();
    const isBlocked = viewCustomer.status === 'blocked';

    return (
      <div className="w-full bg-white rounded-md shadow-sm border border-slate-200 flex flex-col md:h-[calc(100vh-8rem)] overflow-y-auto custom-scrollbar p-6 space-y-6">
        <div className="flex items-center justify-between border-b border-slate-200 pb-4 shrink-0">
          <div className="flex items-center gap-3">
            <button onClick={() => setViewCustomer(null)} className="p-2 hover:bg-slate-100 rounded-full text-slate-600 transition-colors" title="Back to list">
              <ArrowLeft size={20} />
            </button>
            <div>
              <h1 className="text-2xl font-bold text-slate-900 tracking-tight">CUSTOMER PROFILE</h1>
              <p className="text-xs text-slate-500 mt-0.5">Member since {formatDateShort(viewCustomer.created_at)}</p>
            </div>
          </div>
          <span className={`px-3 py-1 rounded-full text-xs font-bold uppercase border ${
            isBlocked ? 'bg-rose-50 text-rose-600 border-rose-200' : 'bg-emerald-50 text-emerald-600 border-emerald-200'
          }`}>
            {isBlocked ? 'BLOCKED' : 'ACTIVE'}
          </span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden h-fit">
            <div className="px-5 py-4 bg-slate-50 border-b border-slate-200 font-bold text-xs text-slate-700 uppercase tracking-wider">
              Customer Details
            </div>
            <div className="p-6 space-y-6 text-center">
              <div className={`w-20 h-20 rounded-full flex items-center justify-center text-white text-3xl font-bold mx-auto shadow-sm ${isBlocked ? 'bg-slate-400' : getAvatarColor(initial)}`}>
                {initial}
              </div>
              <div>
                <h3 className="text-lg font-bold text-slate-900">{displayName}</h3>
                {(realEmail(viewCustomer.email) || !telegramOf(viewCustomer)) && <p className="text-xs text-slate-500 mt-1">{realEmail(viewCustomer.email) || 'No email'}</p>}
                {viewCustomer.phone && <p className="text-xs text-slate-500 mt-0.5">{viewCustomer.phone}</p>}
                {telegramOf(viewCustomer) && <p className="mt-1"><TelegramContact account={telegramOf(viewCustomer)} className="text-sm font-medium" /></p>}
              </div>

              <div className="border-t border-slate-100 pt-6 text-left space-y-4 text-sm">
                <div className="flex justify-between"><span className="text-slate-500 font-medium">Joined</span><span className="text-slate-900">{formatDateShort(viewCustomer.created_at)}</span></div>
                <div className="flex justify-between"><span className="text-slate-500 font-medium">Status</span><span className={`font-semibold uppercase text-xs ${isBlocked ? 'text-rose-600' : 'text-emerald-600'}`}>{viewCustomer.status}</span></div>
                <div className="flex flex-col gap-1"><span className="text-slate-500 font-medium text-xs">ID</span><span className="text-slate-700 font-mono text-[11px] bg-slate-50 p-1.5 rounded border border-slate-200 break-all">{viewCustomer.id}</span></div>
              </div>

              {(canUpdate || canDelete) && <div className="pt-2 flex gap-2">
                {canUpdate && <button 
                  onClick={() => setBlockCustomer(viewCustomer)} 
                  className={`w-full py-2 px-3 rounded-lg text-xs font-semibold border transition-colors flex items-center justify-center gap-1.5 ${
                    isBlocked ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100' : 'bg-amber-50 text-amber-700 border-amber-200 hover:bg-amber-100'
                  }`}
                >
                  {isBlocked ? <Unlock size={14} /> : <Ban size={14} />}
                  {isBlocked ? 'Unblock Customer' : 'Block Customer'}
                </button>}
                {canDelete && <button 
                  onClick={() => setDeleteCustomer(viewCustomer)} 
                  className="py-2 px-3 rounded-lg text-xs font-semibold bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100 transition-colors flex items-center justify-center"
                  title="Delete Customer"
                >
                  <Trash2 size={14} />
                </button>}
              </div>}
            </div>
          </div>

          <div className="lg:col-span-2 space-y-6">
            <div className="grid grid-cols-2 gap-4">
              <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm flex items-center gap-4">
                <div className="w-12 h-12 bg-slate-100 rounded-lg flex items-center justify-center text-slate-700"><Package size={22} /></div>
                <div>
                  <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Total Orders</p>
                  <p className="text-2xl font-bold text-slate-900 mt-0.5">{viewCustomer.totalOrders}</p>
                </div>
              </div>
              <div className="bg-emerald-50/50 p-5 rounded-xl border border-emerald-100 shadow-sm flex items-center gap-4">
                <div className="w-12 h-12 bg-emerald-100 rounded-lg flex items-center justify-center text-emerald-700 font-bold text-lg">$</div>
                <div>
                  <p className="text-[11px] font-bold text-emerald-600 uppercase tracking-wider">Total Spent</p>
                  <p className="text-2xl font-bold text-emerald-900 mt-0.5">${viewCustomer.totalSpend.toFixed(2)}</p>
                </div>
              </div>
            </div>

            <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="px-6 py-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                <h3 className="font-bold text-xs text-slate-700 uppercase tracking-wider">Recent Orders ({viewCustomer.totalOrders} total)</h3>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm whitespace-nowrap">
                  <thead className="bg-white border-b border-slate-100 text-slate-500 text-xs font-semibold">
                    <tr>
                      <th className="px-6 py-3">Order Ref</th>
                      <th className="px-6 py-3">Date</th>
                      <th className="px-6 py-3">Status</th>
                      <th className="px-6 py-3 text-right">Total</th>
                      <th className="px-6 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {viewCustomer.orders.length === 0 ? (
                      <tr><td colSpan={5} className="px-6 py-12 text-center text-slate-400">No orders placed yet by this customer.</td></tr>
                    ) : (
                      viewCustomer.orders.map((/** @type {any} */ order) => {
                        const orderRef = `#BARE-${order.id.slice(-8).toUpperCase()}`;
                        return (
                          <tr key={order.id} className="hover:bg-slate-50/50">
                            <td className="px-6 py-4 font-semibold text-slate-900 font-mono text-xs">{orderRef}</td>
                            <td className="px-6 py-4 text-slate-600">{formatDateShort(order.created_at)}</td>
                            <td className="px-6 py-4">
                              <span className={`inline-block px-2.5 py-1 rounded-full text-[10px] font-bold tracking-wider uppercase border ${
                                order.status === 'delivered' ? 'bg-emerald-50 text-emerald-700 border-emerald-200' :
                                order.status === 'cancelled' ? 'bg-rose-50 text-rose-700 border-rose-200' :
                                'bg-amber-50 text-amber-700 border-amber-200'
                              }`}>
                                {order.status || 'Pending'}
                              </span>
                            </td>
                            <td className="px-6 py-4 text-right font-bold text-slate-900">${order.grand_total?.toFixed(2) || '0.00'}</td>
                            <td className="px-6 py-4 text-right">
                              <a href={`/admin/orders`} className="text-blue-600 hover:text-blue-800 font-medium text-xs inline-flex items-center gap-1">
                                View <ExternalLink size={12} />
                              </a>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
        {modals}
      </div>
    );
  }

  return (
    <div className="w-full bg-white rounded-md shadow-sm border border-slate-200 relative flex flex-col md:h-[calc(100vh-8rem)]">
      
      <div className="p-4 border-b border-slate-200 flex flex-wrap gap-4 items-center justify-between bg-slate-50/50 shrink-0">
        <div className="relative flex-1 min-w-[200px] max-w-lg">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input 
            type="text" 
            value={searchQuery} 
            onChange={(e) => setSearchQuery(e.target.value)} 
            placeholder="Search by name, phone, email, Telegram, or customer ID..." 
            className="border border-slate-300 rounded pl-9 pr-4 py-2 text-sm w-full outline-none focus:border-slate-500" 
          />
        </div>
        <div className="flex gap-2">
          <button onClick={() => refetch()} className="flex items-center gap-2 px-3 py-1.5 border border-slate-300 rounded text-sm hover:bg-slate-50 transition-colors">
            <RefreshCcw size={14} className={isFetching ? "animate-spin" : ""} /> Refresh
          </button>
          <button onClick={exportCustomers} disabled={isLoading} className="flex items-center gap-2 px-3 py-1.5 border border-slate-300 rounded text-sm hover:bg-slate-50 transition-colors disabled:opacity-50">
            <Download size={14} /> Export
          </button>
          {canCreate && (
            <button onClick={() => { setAddError(''); setShowAdd(true); }} className="flex items-center gap-2 px-3 py-1.5 bg-slate-900 text-white rounded text-sm font-medium hover:bg-slate-800 transition-colors">
              <UserPlus size={14} /> Add customer
            </button>
          )}
        </div>
      </div>

      <div className="overflow-x-auto flex-1 custom-scrollbar">
        <table className="w-full text-left text-sm whitespace-nowrap">
          <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-medium sticky top-0 z-10">
            <tr>
              <th className="px-4 py-3 w-12 text-center">ID</th>
              <th className="px-4 py-3">Name</th>
              <th className="px-4 py-3">Register At</th>
              <th className="px-4 py-3 text-center">Total Order</th>
              <th className="px-4 py-3 text-right">Total Spend (USD)</th>
              <th className="px-4 py-3 text-right">Total Spend (KHR)</th>
              <th className="px-4 py-3 text-center">Status</th>
              <th className="px-4 py-3 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {isLoading ? (
              <tr><td colSpan={8} className="px-4 py-12 text-center text-slate-500">Loading customers...</td></tr>
            ) : paginatedCustomers.length === 0 ? (
              <tr><td colSpan={8} className="px-4 py-12 text-center text-slate-500">No customers found.</td></tr>
            ) : (
              paginatedCustomers.map((/** @type {any} */ customer, index) => {
                const displayName = customer.full_name || realEmail(customer.email).split('@')[0] || 'Unknown';
                const initial = displayName.charAt(0).toUpperCase();
                const displayId = (currentPage - 1) * ITEMS_PER_PAGE + index + 1;
                const isBlocked = customer.status === 'blocked';

                return (
                  <tr key={customer.id} className={`hover:bg-slate-50/50 ${isBlocked ? 'opacity-60 bg-slate-50' : ''}`}>
                    <td className="px-4 py-4 text-center text-slate-500">{displayId}</td>
                    <td className="px-4 py-4">
                      <div className="flex items-center gap-3">
                        <div className={`w-8 h-8 rounded-full flex items-center justify-center text-white font-medium ${isBlocked ? 'bg-slate-400' : getAvatarColor(initial)}`}>
                          {initial}
                        </div>
                        <div>
                          <p className={`font-medium ${isBlocked ? 'text-slate-500 line-through' : 'text-slate-800'}`}>{displayName}</p>
                          {(customer.phone || realEmail(customer.email) || !telegramOf(customer)) && <p className="text-xs text-slate-500">{customer.phone || realEmail(customer.email) || 'No contact info'}</p>}
                          <TelegramContact account={telegramOf(customer)} className="text-xs" />
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-4 text-slate-600">{formatDateTime(customer.created_at)}</td>
                    <td className="px-4 py-4 text-center text-slate-600">
                      {customer.totalOrders === 0 ? 'No Orders' : `${customer.totalOrders} orders`}
                    </td>
                    <td className="px-4 py-4 text-right text-slate-800 font-medium">
                      ${customer.totalSpend.toFixed(2)}
                    </td>
                    <td className="px-4 py-4 text-right text-slate-600">
                      {(customer.totalSpend * KHR_RATE).toLocaleString()} ៛
                    </td>
                    <td className="px-4 py-4 text-center">
                      <span className={`inline-block px-2.5 py-1 border rounded-full text-[10px] font-medium tracking-wider ${
                        isBlocked ? 'bg-rose-50 text-rose-600 border-rose-200' : 'bg-emerald-50 text-emerald-600 border-emerald-200'
                      }`}>
                        {isBlocked ? 'BLOCKED' : 'ACTIVE'}
                      </span>
                    </td>
                    <td className="px-4 py-4">
                      <div className="flex items-center justify-end gap-1 text-slate-400">
                        <button onClick={() => setViewCustomer(customer)} className="p-1.5 hover:text-blue-600 transition-colors border border-transparent hover:border-slate-300 rounded" title="View Details">
                          <Eye size={16} />
                        </button>
                        {canDelete && <button onClick={() => setDeleteCustomer(customer)} className="p-1.5 hover:text-red-600 transition-colors border border-transparent hover:border-slate-300 rounded" title="Delete">
                          <Trash2 size={16} />
                        </button>}
                        {canUpdate && <button onClick={() => setBlockCustomer(customer)} className="p-1.5 flex items-center gap-1 hover:text-amber-600 transition-colors border border-transparent hover:border-slate-300 rounded" title={isBlocked ? "Unblock" : "Block"}>
                          {isBlocked ? <Unlock size={16} /> : <Ban size={16} />} 
                          <span className="text-xs">{isBlocked ? 'Unblock' : 'Block'}</span>
                        </button>}
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      <div className="px-4 py-3 border-t border-slate-200 bg-white flex items-center justify-between shrink-0">
        <div className="text-sm text-slate-500">
          Showing {filteredCustomers.length === 0 ? 0 : (currentPage - 1) * ITEMS_PER_PAGE + 1} to {Math.min(currentPage * ITEMS_PER_PAGE, filteredCustomers.length)} of {filteredCustomers.length} entries
        </div>
        <div className="flex gap-2">
          <button onClick={() => setCurrentPage(p => Math.max(1, p - 1))} disabled={currentPage === 1} className="flex items-center gap-1 px-3 py-1.5 border border-slate-300 rounded text-sm text-slate-600 hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed transition-colors">
            <ChevronLeft size={16} /> Previous
          </button>
          <button onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))} disabled={currentPage === totalPages || totalPages === 0} className="flex items-center gap-1 px-3 py-1.5 border border-slate-300 rounded text-sm text-slate-600 hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed transition-colors">
            Next <ChevronRight size={16} />
          </button>
        </div>
      </div>

      {modals}

    </div>
  );
}
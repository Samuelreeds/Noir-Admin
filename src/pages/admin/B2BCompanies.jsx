// @ts-nocheck
// B2B Portal → Companies: review wholesale applications from the storefront (/wholesale).
// Approving puts the company in a tier; its members then get the tier discount at checkout
// once an order meets the tier minimum (create_checkout_order, release 10). Rejecting sends
// the reason to the customer, who can update the application and apply again.
import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { useAdminAccess } from '@/lib/useAdminAccess';
import { toast } from '@/components/ui/use-toast';
import { Search, Briefcase, X, ChevronRight, ExternalLink } from 'lucide-react';

const STATUS = {
  pending: { label: 'Pending', cls: 'bg-amber-50 text-amber-700 border-amber-200' },
  approved: { label: 'Approved', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  rejected: { label: 'Rejected', cls: 'bg-slate-100 text-slate-600 border-slate-200' },
  suspended: { label: 'Suspended', cls: 'bg-rose-50 text-rose-700 border-rose-200' },
};
const TABS = ['pending', 'approved', 'suspended', 'rejected', 'all'];
const BUSINESS_TYPE = { shop: 'Shop or boutique', online: 'Online seller', distributor: 'Distributor', corporate: 'Company (own use)', other: 'Other' };
const MONTHLY = { under_300: 'Under $300', '300_1000': '$300 – $1,000', '1000_3000': '$1,000 – $3,000', over_3000: 'Over $3,000' };

const pct = (n) => `${Math.round(Number(n) * 100)}%`;
const fmtDate = (iso) => (iso ? new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');
const tierLabel = (t) => `${t.tier_name} · −${pct(t.retailer_discount_pct)}${t.program_status === 'Active' ? '' : ` (${t.program_status}: no discount yet)`}`;
// Only open http(s) links that customers typed in
const safeLink = (url) => {
  if (!url) return null;
  const u = /^https?:\/\//i.test(url) ? url : `https://${url}`;
  try { const parsed = new URL(u); return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.href : null; } catch { return null; }
};

function Field({ label, children }) {
  return (
    <div>
      <dt className="text-[11px] uppercase tracking-wide text-slate-500">{label}</dt>
      <dd className="text-sm text-slate-800 mt-0.5 break-words">{children || '—'}</dd>
    </div>
  );
}

export default function B2BCompanies() {
  const { hasPermission } = useAdminAccess();
  const canManage = hasPermission('b2b', 'manage');
  const [tab, setTab] = useState('pending');
  const [search, setSearch] = useState('');
  const [openId, setOpenId] = useState(null);

  const { data: companies = [], isLoading, error } = useQuery({
    queryKey: ['b2b-companies'],
    enabled: canManage,
    queryFn: async () => {
      const { data, error } = await supabase.from('b2b_companies').select('*').order('created_at', { ascending: false });
      if (error) throw error;
      return data || [];
    },
  });

  const { data: tiers = [] } = useQuery({
    queryKey: ['b2b-tiers'],
    enabled: canManage,
    queryFn: async () => {
      const { data, error } = await supabase.from('b2b_tiers').select('id, tier_name, retailer_discount_pct, min_order_packs, min_order_usd, program_status').order('min_order_packs');
      if (error) throw error;
      return data || [];
    },
  });
  const tierById = useMemo(() => Object.fromEntries(tiers.map((t) => [t.id, t])), [tiers]);

  const counts = useMemo(() => companies.reduce((acc, c) => { acc[c.status] = (acc[c.status] || 0) + 1; return acc; }, {}), [companies]);
  const q = search.trim().toLowerCase();
  const rows = companies.filter((c) =>
    (tab === 'all' || c.status === tab) &&
    (!q || `${c.company_name} ${c.contact_name || ''} ${c.contact_email || ''} ${c.contact_phone || ''} ${c.province || ''}`.toLowerCase().includes(q)));
  const open = companies.find((c) => c.id === openId) || null;
  const releaseMissing = companies.length > 0 && !('tier_id' in companies[0]);

  if (!canManage) {
    return <div className="bg-white border border-slate-200 rounded-md p-10 text-center text-sm text-slate-500">Your role does not include managing wholesale (b2b: manage).</div>;
  }

  return (
    <div className="w-full max-w-6xl space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 uppercase tracking-wide">Wholesale companies</h1>
        <p className="text-sm text-slate-500 mt-1">
          Applications from the storefront's Wholesale page. Approve a company into a tier to give it wholesale prices. Tiers are set under <Link to="/b2b/tiers" className="underline">Tiers</Link>.
        </p>
      </div>

      {releaseMissing && (
        <div className="border border-amber-200 bg-amber-50 text-amber-800 text-sm rounded-md p-3">
          Run <span className="font-mono">sql/release10-wholesale.sql</span> in Supabase to see application details and assign tiers.
        </div>
      )}

      <div className="flex flex-col md:flex-row md:items-center gap-3 justify-between">
        <div className="flex flex-wrap gap-1">
          {TABS.map((t) => (
            <button key={t} onClick={() => setTab(t)}
              className={`px-3 py-1.5 rounded-md text-sm border ${tab === t ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'}`}>
              {t === 'all' ? 'All' : STATUS[t].label}
              <span className="ml-1.5 text-xs opacity-70">{t === 'all' ? companies.length : counts[t] || 0}</span>
            </button>
          ))}
        </div>
        <div className="relative w-full md:w-72">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search name, contact, province" className="w-full border border-slate-300 rounded-md pl-9 pr-3 py-2 text-sm outline-none focus:border-slate-500 bg-white" />
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="px-4 py-3 font-medium">Company</th>
                <th className="px-4 py-3 font-medium hidden md:table-cell">Type · Province</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 font-medium hidden sm:table-cell">Tier</th>
                <th className="px-4 py-3 font-medium hidden lg:table-cell">Applied</th>
                <th className="px-2 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {isLoading ? (
                <tr><td colSpan={6} className="px-4 py-10 text-center text-slate-500">Loading…</td></tr>
              ) : error ? (
                <tr><td colSpan={6} className="px-4 py-10 text-center text-rose-600">{error.message}</td></tr>
              ) : rows.length === 0 ? (
                <tr><td colSpan={6} className="px-4 py-10 text-center text-slate-500">{tab === 'pending' ? 'No applications waiting.' : 'Nothing here.'}</td></tr>
              ) : rows.map((c) => (
                <tr key={c.id} onClick={() => setOpenId(c.id)} className="hover:bg-slate-50 cursor-pointer">
                  <td className="px-4 py-3">
                    <p className="font-medium text-slate-900 flex items-center gap-2"><Briefcase size={14} className="text-slate-400 shrink-0" />{c.company_name}</p>
                    <p className="text-xs text-slate-500 truncate max-w-[16rem]">{c.contact_name || c.contact_email || '—'}</p>
                  </td>
                  <td className="px-4 py-3 text-slate-600 hidden md:table-cell">{[BUSINESS_TYPE[c.business_type], c.province].filter(Boolean).join(' · ') || '—'}</td>
                  <td className="px-4 py-3"><span className={`px-2 py-0.5 rounded-full text-xs border ${STATUS[c.status]?.cls || STATUS.pending.cls}`}>{STATUS[c.status]?.label || c.status}</span></td>
                  <td className="px-4 py-3 text-slate-600 hidden sm:table-cell">{c.tier_id && tierById[c.tier_id] ? tierById[c.tier_id].tier_name : c.status === 'approved' ? <span className="text-amber-700">No tier</span> : '—'}</td>
                  <td className="px-4 py-3 text-slate-500 text-xs hidden lg:table-cell">{fmtDate(c.submitted_at || c.created_at)}</td>
                  <td className="px-2 py-3 text-slate-400"><ChevronRight size={16} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {open && <CompanyPanel key={open.id} company={open} tiers={tiers} tierById={tierById} onClose={() => setOpenId(null)} />}
    </div>
  );
}

function CompanyPanel({ company: c, tiers, tierById, onClose }) {
  const queryClient = useQueryClient();
  const { userId } = useAdminAccess();
  const [tierId, setTierId] = useState(c.tier_id || '');
  const [note, setNote] = useState('');
  const [confirm, setConfirm] = useState(null);

  const save = useMutation({
    mutationFn: async ({ patch }) => {
      const now = new Date().toISOString();
      const { data, error } = await supabase.from('b2b_companies')
        .update({ ...patch, reviewed_by: userId || null, reviewed_at: now, updated_at: now })
        .eq('id', c.id).select('id');
      if (error) throw error;
      if (!data?.length) throw new Error('You do not have permission to change this company.');
    },
    onSuccess: (_d, { done }) => {
      queryClient.invalidateQueries({ queryKey: ['b2b-companies'] });
      setConfirm(null);
      setNote('');
      toast({ title: done });
    },
    onError: (err) => toast({ variant: 'destructive', title: 'Could not save', description: err.message }),
  });

  const chosenTier = tierById[tierId];
  const link = safeLink(c.sales_link);
  const btnDark = 'px-4 py-2 rounded-md text-sm font-medium bg-slate-900 text-white hover:bg-slate-800 disabled:opacity-50';
  const btnLight = 'px-4 py-2 rounded-md text-sm font-medium border border-slate-300 text-slate-700 hover:bg-slate-50 disabled:opacity-50';
  const selectCls = 'w-full border border-slate-300 rounded-md px-3 py-2 text-sm bg-white outline-none focus:border-slate-500';

  const approve = () => setConfirm({
    title: c.status === 'suspended' ? `Reactivate ${c.company_name}?` : `Approve ${c.company_name}?`,
    body: chosenTier.program_status === 'Active'
      ? `They join the ${chosenTier.tier_name} tier: −${pct(chosenTier.retailer_discount_pct)} on orders that meet the tier minimum. They get a notification.`
      : `They join the ${chosenTier.tier_name} tier. That tier is ${chosenTier.program_status}, so no discount applies until you set it to Active under Tiers.`,
    label: c.status === 'suspended' ? 'Reactivate' : 'Approve',
    action: () => save.mutate({ patch: { status: 'approved', tier_id: tierId, review_note: null }, done: c.status === 'suspended' ? 'Company reactivated' : 'Company approved' }),
  });
  const reject = () => setConfirm({
    title: `Reject ${c.company_name}?`,
    body: note.trim() ? 'They see your reason and can update their application and apply again.' : 'They can update their application and apply again. Adding a reason helps them.',
    label: 'Reject', danger: true,
    action: () => save.mutate({ patch: { status: 'rejected', tier_id: null, review_note: note.trim() || null }, done: 'Application rejected' }),
  });
  const suspend = () => setConfirm({
    title: `Suspend ${c.company_name}?`,
    body: 'Their wholesale prices stop straight away. You can reactivate them later.',
    label: 'Suspend', danger: true,
    action: () => save.mutate({ patch: { status: 'suspended', review_note: note.trim() || null }, done: 'Company suspended' }),
  });
  const changeTier = () => setConfirm({
    title: `Move ${c.company_name} to ${chosenTier.tier_name}?`,
    body: `Their next orders use the ${chosenTier.tier_name} tier (−${pct(chosenTier.retailer_discount_pct)}).`,
    label: 'Change tier',
    action: () => save.mutate({ patch: { tier_id: tierId }, done: 'Tier changed' }),
  });

  return (
    <div className="fixed inset-0 !mt-0 z-[70]">
      <div className="absolute inset-0 bg-slate-900/40" onClick={onClose} />
      <aside className="absolute right-0 top-0 h-full w-full max-w-lg bg-white shadow-2xl flex flex-col">
        <header className="flex items-start justify-between gap-3 px-5 py-4 border-b border-slate-200">
          <div className="min-w-0">
            <h2 className="text-lg font-bold text-slate-900 truncate">{c.company_name}</h2>
            <span className={`inline-block mt-1 px-2 py-0.5 rounded-full text-xs border ${STATUS[c.status]?.cls || STATUS.pending.cls}`}>{STATUS[c.status]?.label || c.status}</span>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-full hover:bg-slate-100 text-slate-500" aria-label="Close"><X size={18} /></button>
        </header>

        <div className="flex-1 overflow-y-auto p-5 space-y-6">
          <section>
            <h3 className="text-xs font-semibold text-slate-700 mb-3">Application</h3>
            <dl className="grid grid-cols-2 gap-4">
              <Field label="Contact person">{c.contact_name}</Field>
              <Field label="Applied">{fmtDate(c.submitted_at || c.created_at)}</Field>
              <Field label="Phone">{c.contact_phone}</Field>
              <Field label="Telegram">{c.telegram}</Field>
              <div className="col-span-2"><Field label="Email">{c.contact_email}</Field></div>
              <Field label="Business type">{BUSINESS_TYPE[c.business_type] || c.business_type}</Field>
              <Field label="Expected monthly order">{MONTHLY[c.expected_monthly] || c.expected_monthly}</Field>
              <Field label="Province">{c.province}</Field>
              <Field label="Sells">{(c.sales_channels || []).map((s) => (s === 'shop' ? 'In a shop' : 'Online')).join(', ')}</Field>
              <div className="col-span-2"><Field label="Address">{c.address}</Field></div>
              <div className="col-span-2">
                <Field label="Online shop or page">
                  {link ? <a href={link} target="_blank" rel="noopener noreferrer nofollow" className="text-blue-700 underline inline-flex items-center gap-1 break-all">{c.sales_link} <ExternalLink size={12} /></a> : c.sales_link}
                </Field>
              </div>
              <Field label="Registration / VAT TIN">{c.tax_id}</Field>
              <Field label="Heard about us">{c.heard_from}</Field>
              <div className="col-span-2"><Field label="Interested in">{c.categories}</Field></div>
              <div className="col-span-2"><Field label="Message">{c.message && <span className="whitespace-pre-wrap">{c.message}</span>}</Field></div>
              <Field label="Terms accepted">{c.terms_accepted_at ? fmtDate(c.terms_accepted_at) : 'No'}</Field>
              <Field label="Last decision">{c.reviewed_at ? fmtDate(c.reviewed_at) : '—'}</Field>
              {c.review_note && <div className="col-span-2"><Field label="Note sent to customer">{c.review_note}</Field></div>}
            </dl>
          </section>

          <section className="space-y-3 pt-4 border-t border-slate-100">
            <h3 className="text-xs font-semibold text-slate-700">Decision</h3>
            {c.status !== 'rejected' && (
              <label className="block">
                <span className="text-xs text-slate-600">Tier</span>
                <select value={tierId} onChange={(e) => setTierId(e.target.value)} className={`${selectCls} mt-1`}>
                  <option value="">Choose a tier…</option>
                  {tiers.map((t) => <option key={t.id} value={t.id}>{tierLabel(t)}</option>)}
                </select>
                {chosenTier && (
                  <span className="block text-[11px] text-slate-500 mt-1">
                    Minimum order: {[chosenTier.min_order_packs > 0 && `${chosenTier.min_order_packs} packs`, Number(chosenTier.min_order_usd) > 0 && `$${chosenTier.min_order_usd}`].filter(Boolean).join(' · ') || 'none'}
                  </span>
                )}
              </label>
            )}
            {c.status !== 'rejected' && (
              <label className="block">
                <span className="text-xs text-slate-600">{c.status === 'pending' ? 'Reason if you reject (the customer sees it)' : 'Note to the customer if you suspend (optional)'}</span>
                <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} maxLength={500} className={`${selectCls} mt-1 resize-y`} />
              </label>
            )}

            <div className="flex flex-wrap gap-2">
              {c.status === 'pending' && <>
                <button className={btnDark} disabled={!chosenTier || save.isPending} onClick={approve}>Approve</button>
                <button className={btnLight} disabled={save.isPending} onClick={reject}>Reject</button>
              </>}
              {c.status === 'approved' && <>
                {tierId && tierId !== (c.tier_id || '') && <button className={btnDark} disabled={!chosenTier || save.isPending} onClick={changeTier}>Save tier</button>}
                <button className={btnLight} disabled={save.isPending} onClick={suspend}>Suspend</button>
              </>}
              {c.status === 'suspended' && (
                <button className={btnDark} disabled={!chosenTier || save.isPending} onClick={approve}>Reactivate</button>
              )}
              {c.status === 'rejected' && <p className="text-sm text-slate-500">Rejected. The customer can update the application and apply again; it then shows under Pending.</p>}
            </div>
            {(c.status === 'pending' || c.status === 'suspended') && !chosenTier && <p className="text-[11px] text-slate-500">Choose a tier to {c.status === 'pending' ? 'approve' : 'reactivate'}.</p>}
          </section>
        </div>
      </aside>

      {confirm && (
        <div className="fixed inset-0 !mt-0 z-[80] flex items-center justify-center p-4 bg-slate-900/50">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-sm p-6" role="alertdialog" aria-modal="true" aria-labelledby="b2b-confirm-title">
            <h2 id="b2b-confirm-title" className="text-lg font-bold text-slate-900">{confirm.title}</h2>
            <p className="text-sm text-slate-600 mt-2">{confirm.body}</p>
            <div className="flex gap-2 mt-6">
              <button className={`${btnLight} flex-1`} onClick={() => setConfirm(null)} disabled={save.isPending}>Cancel</button>
              <button className={`flex-1 px-4 py-2 rounded-md text-sm font-medium text-white disabled:opacity-50 ${confirm.danger ? 'bg-rose-600 hover:bg-rose-700' : 'bg-slate-900 hover:bg-slate-800'}`}
                onClick={confirm.action} disabled={save.isPending}>
                {save.isPending ? 'Saving…' : confirm.label}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

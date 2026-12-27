// @ts-nocheck
// Dashboard panel: what is waiting on someone. Each count is read under the signed-in role's
// own access (RLS), and a check is only made when the role can open the page it links to.
import React from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowUpRight, CheckCircle2 } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { canStartPicking, orderPayment } from "@/lib/order-payment";

const CHECKS = [
  { id: 'payments', group: 'orders', label: 'Payments to check', sub: 'Receipt uploaded, waiting for approval', to: '/orders' },
  { id: 'pack', group: 'orders', label: 'Ready to pack', sub: 'Paid, not packed yet', to: '/orders' },
  { id: 'ship', group: 'orders', label: 'Ready to ship', sub: 'Packed, waiting for a courier', to: '/orders' },
  { id: 'failed', group: 'orders', label: 'Failed deliveries', sub: 'Retry, or return to stock', to: '/orders', alert: true },
  { id: 'overdue', group: 'orders', label: 'Balances overdue', sub: 'Wholesale orders past their due date', to: '/orders', alert: true },
  { id: 'applications', group: 'b2b', label: 'Wholesale applications', sub: 'Waiting for review', to: '/b2b/companies' },
  { id: 'quotes', group: 'b2b', label: 'Quotations to approve', sub: 'Drafts waiting for approval', to: '/b2b/quotations' },
];

const headCount = async (query) => {
  const { count, error } = await query;
  if (error) throw error;
  return count || 0;
};

// Orders still moving through packing and delivery. payment_terms (release 12) decides when a
// wholesale order may be packed; without that column only fully paid orders count.
const openOrders = async () => {
  const pick = (cols) => supabase.from('orders').select(cols)
    .in('fulfilment_status', ['Unconfirmed', 'Picking', 'Packed', 'Failed Delivery'])
    .neq('commercial_status', 'Returned');
  const withTerms = await pick('id, grand_total, payment_status, fulfilment_status, payment_terms, deposit_paid_at');
  if (!withTerms.error) return withTerms.data || [];
  const plain = await pick('id, grand_total, payment_status, fulfilment_status');
  if (plain.error) throw plain.error;
  return plain.data || [];
};

const overdueBalances = async () => {
  const { data, error } = await supabase.from('orders')
    .select('id, grand_total, payment_status, payment_terms, deposit_paid_at, delivered_at')
    .not('payment_terms', 'is', null)
    .not('delivered_at', 'is', null)
    .not('payment_status', 'in', '("Paid","Partially Refunded","Refunded")');
  if (error) throw error;
  return (data || []).filter((o) => orderPayment(o).overdue).length;
};

export const fetchAttention = async ({ orders, b2b }) => {
  const jobs = {};
  if (orders) {
    const open = openOrders();
    jobs.payments = headCount(supabase.from('orders').select('id', { count: 'exact', head: true }).eq('payment_status', 'Pending Verification'));
    jobs.pack = open.then((rows) => rows.filter((o) => o.fulfilment_status === 'Picking' || (o.fulfilment_status === 'Unconfirmed' && canStartPicking(o))).length);
    jobs.ship = open.then((rows) => rows.filter((o) => o.fulfilment_status === 'Packed').length);
    jobs.failed = open.then((rows) => rows.filter((o) => o.fulfilment_status === 'Failed Delivery').length);
    jobs.overdue = overdueBalances();
  }
  if (b2b) {
    jobs.applications = headCount(supabase.from('b2b_companies').select('id', { count: 'exact', head: true }).eq('status', 'pending'));
    jobs.quotes = headCount(supabase.from('b2b_quotations').select('id', { count: 'exact', head: true }).eq('status', 'draft'));
  }
  const ids = Object.keys(jobs);
  const settled = await Promise.allSettled(ids.map((id) => jobs[id]));
  const counts = {}; const failed = [];
  settled.forEach((r, i) => { if (r.status === 'fulfilled') counts[ids[i]] = r.value; else failed.push(ids[i]); });
  return { counts, failed };
};

export function useAttention({ orders, b2b }) {
  return useQuery({
    queryKey: ['admin-dashboard-attention', !!orders, !!b2b],
    queryFn: () => fetchAttention({ orders, b2b }),
    enabled: !!(orders || b2b),
    staleTime: 60 * 1000,
  });
}

export default function NeedsAttention({ query, orders, b2b }) {
  if (!orders && !b2b) return null;
  const checks = CHECKS.filter((c) => (c.group === 'orders' ? orders : b2b));
  const counts = query.data?.counts || {};
  const failed = query.isError ? checks.map((c) => c.id) : query.data?.failed || [];
  const waiting = checks.filter((c) => counts[c.id] > 0);
  const failedLabels = checks.filter((c) => failed.includes(c.id)).map((c) => c.label.toLowerCase());

  return (
    <section aria-labelledby="attention-title">
      <h2 id="attention-title" className="text-sm font-bold text-slate-900 mb-3">Needs attention</h2>
      {query.isPending ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3" aria-hidden="true">
          {[0, 1].map((i) => <div key={i} className="h-[68px] rounded-xl bg-white border border-slate-200 animate-pulse" />)}
        </div>
      ) : waiting.length > 0 ? (
        <ul className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
          {waiting.map((c) => (
            <li key={c.id}>
              <Link
                to={c.to}
                className="h-full flex items-center gap-3 p-3 sm:p-4 bg-white border border-slate-200 rounded-xl shadow-sm hover:border-slate-900 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 focus-visible:ring-offset-2"
              >
                <span className={`min-w-[2.5rem] h-10 px-2 rounded-lg flex items-center justify-center text-lg font-bold text-white ${c.alert ? 'bg-rose-600' : 'bg-slate-900'}`}>
                  {counts[c.id].toLocaleString()}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold text-slate-900">{c.label}</span>
                  <span className="block text-xs text-slate-500 leading-snug">{c.sub}</span>
                </span>
                <ArrowUpRight size={16} className="text-slate-400 shrink-0" aria-hidden="true" />
              </Link>
            </li>
          ))}
        </ul>
      ) : failedLabels.length < checks.length ? (
        <p className="flex items-center gap-2 text-sm text-slate-600 bg-white border border-slate-200 rounded-xl px-4 py-3">
          <CheckCircle2 size={16} className="text-emerald-600 shrink-0" aria-hidden="true" />
          All caught up. Nothing is waiting on {orders && b2b ? 'payments, packing, delivery or wholesale' : orders ? 'payments, packing or delivery' : 'wholesale'}.
        </p>
      ) : null}
      {failedLabels.length > 0 && (
        <p className="text-xs text-rose-700 mt-2" role="status">Couldn't check {failedLabels.join(', ')}.</p>
      )}
    </section>
  );
}

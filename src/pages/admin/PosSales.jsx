// @ts-nocheck
// POS (release 13): sales from the POS app, cash shifts and tills. Needs pos:manage.
// Sales arrive from the app when it is online; offline sales show "Sold offline".
import React, { useMemo, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { useAdminAccess } from '@/lib/useAdminAccess';
import { toast } from '@/components/ui/use-toast';
import { Store, X, AlertTriangle, WifiOff, Plus, Edit, Save, Ban, CheckCircle2 } from 'lucide-react';
import { isMissingRelease, useWarehouses } from '@/lib/warehouses';

const money = (v) => `$${Number(v || 0).toFixed(2)}`;
const dt = (v) => (v ? new Date(v).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—');
const dayStart = (d) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
const isoDay = (d) => { const x = new Date(d); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };
const fieldCls = 'border border-slate-300 rounded-md px-3 py-2 text-sm outline-none focus:border-slate-500 bg-white';

function useStaffNames(ids) {
  const key = [...new Set(ids.filter(Boolean))].sort();
  return useQuery({
    queryKey: ['staff-names', key],
    queryFn: async () => {
      if (!key.length) return {};
      const { data } = await supabase.from('profiles').select('id, full_name, email').in('id', key);
      return Object.fromEntries((data || []).map((p) => [p.id, p.full_name || p.email]));
    },
    enabled: key.length > 0,
    staleTime: 300_000,
  });
}

export default function AdminPosSales() {
  const { hasPermission } = useAdminAccess();
  const [tab, setTab] = useState('sales');
  if (!hasPermission('pos', 'manage')) {
    return <div className="bg-white border border-slate-200 rounded-md p-10 text-center text-sm text-slate-500">Your role does not include the POS (pos: manage).</div>;
  }
  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-slate-900 flex items-center gap-2"><Store size={20} /> POS</h2>
        <p className="text-sm text-slate-500 mt-1">Sales from the POS app at the shop and pop-up events. Each till sells from its warehouse.</p>
      </div>
      <div className="flex gap-1 border-b border-slate-200">
        {[['sales', 'Sales'], ['shifts', 'Shifts & cash'], ['tills', 'Tills']].map(([k, l]) => (
          <button key={k} onClick={() => setTab(k)} className={`px-4 py-2.5 text-sm font-medium border-b-2 -mb-px ${tab === k ? 'border-slate-900 text-slate-900' : 'border-transparent text-slate-500 hover:text-slate-900'}`}>{l}</button>
        ))}
      </div>
      {tab === 'sales' && <SalesTab />}
      {tab === 'shifts' && <ShiftsTab />}
      {tab === 'tills' && <TillsTab />}
    </div>
  );
}

function SalesTab() {
  const { data: warehouses = [] } = useWarehouses();
  const [wh, setWh] = useState('');
  const [from, setFrom] = useState(isoDay(Date.now() - 6 * 864e5));
  const [to, setTo] = useState(isoDay(Date.now()));
  const [reviewOnly, setReviewOnly] = useState(false);
  const [openId, setOpenId] = useState(null);

  const { data: sales = [], isLoading, error } = useQuery({
    queryKey: ['pos-sales', wh, from, to, reviewOnly],
    queryFn: async () => {
      let q = supabase.from('pos_sales')
        .select('*, pos_registers ( name, code ), warehouses ( name, kind ), pos_sale_items ( * ), pos_payments ( * )')
        .gte('sold_at', dayStart(from + 'T00:00:00').toISOString())
        .lt('sold_at', new Date(dayStart(to + 'T00:00:00').getTime() + 864e5).toISOString())
        .order('sold_at', { ascending: false })
        .limit(500);
      if (wh) q = q.eq('warehouse_id', wh);
      if (reviewOnly) q = q.eq('needs_review', true).is('reviewed_at', null);
      const { data, error } = await q;
      if (error) throw error;
      return data || [];
    },
  });
  const { data: names = {} } = useStaffNames(sales.map((s) => s.sold_by));

  const sum = useMemo(() => {
    const done = sales.filter((s) => s.status === 'completed');
    const pay = (m) => done.reduce((a, s) => a + s.pos_payments.filter((p) => p.method === m).reduce((b, p) => b + Number(p.amount), 0), 0);
    return { count: done.length, total: done.reduce((a, s) => a + Number(s.total), 0), cash: pay('cash'), khqr: pay('khqr'),
      units: done.reduce((a, s) => a + s.pos_sale_items.reduce((b, i) => b + i.quantity, 0), 0),
      review: sales.filter((s) => s.needs_review && !s.reviewed_at).length };
  }, [sales]);

  if (isMissingRelease(error)) return <div className="bg-amber-50 border border-amber-200 rounded-md p-6 text-sm text-amber-800">The POS needs the release 13 database update. Run <code>release13-pos-warehouses.sql</code>, then reload.</div>;
  if (error) return <div className="bg-red-50 border border-red-200 rounded-md p-6 text-sm text-red-700">{error.message}</div>;
  const open = sales.find((s) => s.id === openId);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <label className="text-xs font-semibold text-slate-600">Warehouse
          <select value={wh} onChange={(e) => setWh(e.target.value)} className={`${fieldCls} block mt-1`}>
            <option value="">All</option>
            {warehouses.filter((w) => w.kind !== 'website').map((w) => <option key={w.id} value={w.id}>{w.name}{w.status === 'closed' ? ' (closed)' : ''}</option>)}
          </select>
        </label>
        <label className="text-xs font-semibold text-slate-600">From<input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className={`${fieldCls} block mt-1`} /></label>
        <label className="text-xs font-semibold text-slate-600">To<input type="date" value={to} onChange={(e) => setTo(e.target.value)} className={`${fieldCls} block mt-1`} /></label>
        <label className="flex items-center gap-2 text-sm text-slate-700 pb-2"><input type="checkbox" checked={reviewOnly} onChange={(e) => setReviewOnly(e.target.checked)} /> To check only</label>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        {[['Sales', sum.count], ['Total', money(sum.total)], ['Cash', money(sum.cash)], ['KHQR', money(sum.khqr)], ['Units sold', sum.units]].map(([l, v]) => (
          <div key={l} className="bg-white border border-slate-200 rounded-lg p-3"><p className="text-xs text-slate-500">{l}</p><p className="font-mono text-lg text-slate-900">{v}</p></div>
        ))}
      </div>
      {sum.review > 0 && !reviewOnly && (
        <button onClick={() => setReviewOnly(true)} className="w-full text-left flex items-center gap-2 text-sm bg-amber-50 border border-amber-200 text-amber-800 rounded-md px-4 py-3">
          <AlertTriangle size={16} /> {sum.review} sales to check (stock below zero, price changed or discount without permission).
        </button>
      )}

      <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-slate-500 text-xs uppercase tracking-wider">
            <tr><th className="text-left px-4 py-2.5">Receipt</th><th className="text-left px-4 py-2.5">Time</th><th className="text-left px-4 py-2.5">Till</th><th className="text-left px-4 py-2.5">Staff</th><th className="text-left px-4 py-2.5">Paid by</th><th className="text-right px-4 py-2.5">Total</th></tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {isLoading && <tr><td colSpan={6} className="px-4 py-8 text-center text-slate-400">Loading…</td></tr>}
            {!isLoading && sales.length === 0 && <tr><td colSpan={6} className="px-4 py-8 text-center text-slate-400">No POS sales in this period.</td></tr>}
            {sales.map((s) => (
              <tr key={s.id} onClick={() => setOpenId(s.id)} className="cursor-pointer hover:bg-slate-50">
                <td className="px-4 py-2.5">
                  <span className={`font-mono text-xs ${s.status === 'voided' ? 'line-through text-slate-400' : 'text-slate-900'}`}>{s.receipt_no}</span>
                  <span className="inline-flex gap-1 ml-2 align-middle">
                    {s.status === 'voided' && <span className="text-[10px] font-bold uppercase text-rose-600">Voided</span>}
                    {s.needs_review && !s.reviewed_at && <AlertTriangle size={13} className="text-amber-500" aria-label="To check" />}
                    {s.was_offline && <WifiOff size={13} className="text-slate-400" aria-label="Sold offline" />}
                  </span>
                </td>
                <td className="px-4 py-2.5 text-slate-500 whitespace-nowrap">{dt(s.sold_at)}</td>
                <td className="px-4 py-2.5 text-slate-700">{s.pos_registers?.name}<span className="block text-xs text-slate-400">{s.warehouses?.name}</span></td>
                <td className="px-4 py-2.5 text-slate-500">{names[s.sold_by] || '—'}</td>
                <td className="px-4 py-2.5 text-slate-500">{[...new Set(s.pos_payments.map((p) => (p.method === 'khqr' ? 'KHQR' : 'Cash')))].join(' + ')}</td>
                <td className="px-4 py-2.5 text-right font-mono text-slate-900">{money(s.total)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {open && <SaleDrawer sale={open} staff={names[open.sold_by]} onClose={() => setOpenId(null)} />}
    </div>
  );
}

function SaleDrawer({ sale, staff, onClose }) {
  const queryClient = useQueryClient();
  const [voiding, setVoiding] = useState(false);
  const [reason, setReason] = useState('');
  const refresh = () => { queryClient.invalidateQueries({ queryKey: ['pos-sales'] }); queryClient.invalidateQueries({ queryKey: ['warehouse-stock'] }); };
  const voidMutation = useMutation({
    mutationFn: async () => {
      if (!reason.trim()) throw new Error('Give a reason.');
      const { error } = await supabase.rpc('pos_void_sale', { p_sale_id: sale.id, p_reason: reason.trim() });
      if (error) throw error;
    },
    onSuccess: () => { toast({ title: 'Sale voided', description: `Stock went back to ${sale.warehouses?.name}.` }); setVoiding(false); refresh(); },
    onError: (e) => toast({ variant: 'destructive', title: 'Could not void', description: e.message }),
  });
  const reviewMutation = useMutation({
    mutationFn: async () => { const { error } = await supabase.rpc('pos_review_sale', { p_sale_id: sale.id }); if (error) throw error; },
    onSuccess: () => { toast({ title: 'Marked as checked' }); refresh(); },
    onError: (e) => toast({ variant: 'destructive', title: 'Failed', description: e.message }),
  });

  return (
    <div className="fixed inset-0 !mt-0 z-[70] flex justify-end bg-slate-900/40" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="w-full max-w-md bg-white h-full overflow-y-auto shadow-xl" role="dialog" aria-label={`Sale ${sale.receipt_no}`}>
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 sticky top-0 bg-white">
          <div>
            <h3 className="font-bold text-slate-900 font-mono">{sale.receipt_no}</h3>
            <p className="text-xs text-slate-500">{dt(sale.sold_at)} · {sale.pos_registers?.name} · {sale.warehouses?.name}</p>
          </div>
          <button onClick={onClose} className="p-1 text-slate-400 hover:text-slate-900" aria-label="Close"><X size={18} /></button>
        </div>
        <div className="p-5 space-y-5">
          {sale.status === 'voided' && <div className="bg-rose-50 border border-rose-200 rounded-md p-3 text-sm text-rose-700">Voided {dt(sale.voided_at)}: {sale.void_reason}</div>}
          {sale.needs_review && (
            <div className={`border rounded-md p-3 text-sm ${sale.reviewed_at ? 'bg-slate-50 border-slate-200 text-slate-600' : 'bg-amber-50 border-amber-200 text-amber-800'}`}>
              <p className="font-semibold mb-1">{sale.reviewed_at ? `Checked ${dt(sale.reviewed_at)}` : 'To check'}</p>
              <ul className="list-disc pl-4 space-y-0.5">{sale.review_notes.map((n, i) => <li key={i}>{n}</li>)}</ul>
            </div>
          )}
          <div className="text-xs text-slate-500 space-y-0.5">
            <p>Staff: {staff || '—'}{sale.was_offline ? ' · sold offline, synced ' + dt(sale.synced_at) : ''}</p>
            {(sale.customer_name || sale.customer_phone) && <p>Customer: {[sale.customer_name, sale.customer_phone].filter(Boolean).join(' · ')}</p>}
            {sale.note && <p>Note: {sale.note}</p>}
          </div>
          <div className="divide-y divide-slate-100 border border-slate-200 rounded-md">
            {sale.pos_sale_items.map((i) => (
              <div key={i.id} className="flex justify-between gap-3 px-3 py-2 text-sm">
                <div className="min-w-0"><p className="text-slate-900 truncate">{i.product_name}</p><p className="text-xs text-slate-400">{[i.variant_label, i.sku].filter(Boolean).join(' · ')} · {i.quantity} × {money(i.unit_price)}</p></div>
                <span className="font-mono text-slate-900">{money(i.line_total)}</span>
              </div>
            ))}
          </div>
          <div className="text-sm space-y-1">
            <div className="flex justify-between text-slate-500"><span>Subtotal</span><span className="font-mono">{money(sale.subtotal)}</span></div>
            {Number(sale.discount_total) > 0 && <div className="flex justify-between text-slate-500"><span>Discount</span><span className="font-mono">−{money(sale.discount_total)}</span></div>}
            <div className="flex justify-between font-bold text-slate-900"><span>Total</span><span className="font-mono">{money(sale.total)}</span></div>
            {sale.pos_payments.map((p) => (
              <div key={p.id} className="flex justify-between text-slate-500 text-xs">
                <span>{p.method === 'khqr' ? `KHQR${p.reference ? ' · ' + p.reference : ''}` : `Cash${p.tendered ? ` (given ${money(p.tendered)}, change ${money(p.change_given)})` : ''}`}</span>
                <span className="font-mono">{money(p.amount)}</span>
              </div>
            ))}
          </div>
          <div className="flex flex-wrap gap-2 pt-2">
            {sale.needs_review && !sale.reviewed_at && (
              <button onClick={() => reviewMutation.mutate()} disabled={reviewMutation.isPending} className="flex items-center gap-1.5 px-3 py-2 text-sm border border-slate-300 rounded-md hover:bg-slate-50"><CheckCircle2 size={15} /> Mark as checked</button>
            )}
            {sale.status === 'completed' && !voiding && (
              <button onClick={() => setVoiding(true)} className="flex items-center gap-1.5 px-3 py-2 text-sm border border-rose-200 text-rose-700 rounded-md hover:bg-rose-50"><Ban size={15} /> Void sale</button>
            )}
          </div>
          {voiding && (
            <div className="border border-rose-200 bg-rose-50 rounded-md p-3 space-y-2">
              <p className="text-sm text-rose-800">Void this sale? Its stock goes back to {sale.warehouses?.name}. Give the money back to the customer yourself.</p>
              <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Reason" className={`${fieldCls} w-full`} />
              <div className="flex justify-end gap-2">
                <button onClick={() => setVoiding(false)} className="px-3 py-1.5 text-sm border border-slate-300 rounded-md bg-white">Cancel</button>
                <button onClick={() => voidMutation.mutate()} disabled={voidMutation.isPending} className="px-3 py-1.5 text-sm rounded-md bg-rose-600 text-white disabled:opacity-50">{voidMutation.isPending ? 'Voiding…' : 'Void sale'}</button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function ShiftsTab() {
  const { data: shifts = [], isLoading, error } = useQuery({
    queryKey: ['pos-shifts'],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('pos_shift_summary', { p_since: new Date(Date.now() - 60 * 864e5).toISOString() });
      if (error) throw error;
      return data || [];
    },
  });
  const { data: names = {} } = useStaffNames(shifts.map((s) => s.opened_by));
  if (error) return <div className="bg-red-50 border border-red-200 rounded-md p-6 text-sm text-red-700">{error.message}</div>;
  return (
    <div className="space-y-3">
      <p className="text-sm text-slate-500">Expected cash = opening float + cash sales (voided sales left out). Counted cash is what the cashier entered when closing. Last 60 days.</p>
      <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-slate-500 text-xs uppercase tracking-wider">
            <tr>{['Till', 'Opened', 'Closed', 'Sales', 'Float', 'Cash sales', 'KHQR', 'Expected cash', 'Counted', 'Difference'].map((h, i) => <th key={h} className={`px-4 py-2.5 ${i >= 3 ? 'text-right' : 'text-left'}`}>{h}</th>)}</tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {isLoading && <tr><td colSpan={10} className="px-4 py-8 text-center text-slate-400">Loading…</td></tr>}
            {!isLoading && shifts.length === 0 && <tr><td colSpan={10} className="px-4 py-8 text-center text-slate-400">No shifts yet.</td></tr>}
            {shifts.map((s) => {
              const diff = s.counted_cash == null ? null : Number(s.counted_cash) - Number(s.expected_cash);
              return (
                <tr key={s.id}>
                  <td className="px-4 py-2.5 text-slate-700">{s.register_name}<span className="block text-xs text-slate-400">{s.warehouse_name} · {names[s.opened_by] || ''}</span></td>
                  <td className="px-4 py-2.5 text-slate-500 whitespace-nowrap">{dt(s.opened_at)}</td>
                  <td className="px-4 py-2.5 text-slate-500 whitespace-nowrap">{s.closed_at ? dt(s.closed_at) : <span className="text-emerald-600 font-medium">Open</span>}</td>
                  <td className="px-4 py-2.5 text-right font-mono">{s.sale_count}</td>
                  <td className="px-4 py-2.5 text-right font-mono">{money(s.opening_float)}</td>
                  <td className="px-4 py-2.5 text-right font-mono">{money(s.cash_sales)}</td>
                  <td className="px-4 py-2.5 text-right font-mono">{money(s.khqr_sales)}</td>
                  <td className="px-4 py-2.5 text-right font-mono">{money(s.expected_cash)}</td>
                  <td className="px-4 py-2.5 text-right font-mono">{s.counted_cash == null ? '—' : money(s.counted_cash)}</td>
                  <td className={`px-4 py-2.5 text-right font-mono font-bold ${diff == null ? 'text-slate-300' : Math.abs(diff) < 0.005 ? 'text-emerald-600' : 'text-rose-600'}`} title={s.close_note || ''}>
                    {diff == null ? '—' : `${diff > 0 ? '+' : diff < 0 ? '−' : ''}${money(Math.abs(diff))}`}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function TillsTab() {
  const queryClient = useQueryClient();
  const { data: warehouses = [] } = useWarehouses();
  const [form, setForm] = useState(null);
  const { data: tills = [], isLoading, error } = useQuery({
    queryKey: ['pos-registers'],
    queryFn: async () => {
      const { data, error } = await supabase.from('pos_registers').select('*, warehouses ( name, status )').order('name');
      if (error) throw error;
      return data || [];
    },
  });
  const save = useMutation({
    mutationFn: async (f) => {
      const row = { code: String(f.code || '').trim().toUpperCase(), name: String(f.name || '').trim(), warehouse_id: f.warehouse_id, is_active: !!f.is_active };
      if (!row.name || !row.warehouse_id) throw new Error('Name and warehouse are required.');
      if (!/^[A-Z0-9]{2,10}$/.test(row.code)) throw new Error('Code: 2–10 letters or numbers (it starts every receipt number).');
      const { error } = f.id ? await supabase.from('pos_registers').update(row).eq('id', f.id) : await supabase.from('pos_registers').insert([row]);
      if (error) throw new Error(error.code === '23505' ? 'That code is already used.' : error.message);
    },
    onSuccess: () => { toast({ title: 'Till saved', description: 'The POS app picks up the change next time it syncs.' }); setForm(null); queryClient.invalidateQueries({ queryKey: ['pos-registers'] }); },
    onError: (e) => toast({ variant: 'destructive', title: 'Could not save', description: e.message }),
  });
  if (error) return <div className="bg-red-50 border border-red-200 rounded-md p-6 text-sm text-red-700">{error.message}</div>;
  const sellable = warehouses.filter((w) => w.kind !== 'website' && (w.status === 'active' || w.id === form?.warehouse_id));

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-slate-500">Each computer running the POS app is set to one till. A till sells from its warehouse: before a pop-up, move a till to the event's warehouse.</p>
        <button onClick={() => setForm({ code: '', name: '', warehouse_id: warehouses.find((w) => w.kind === 'shop')?.id || '', is_active: true })} className="flex items-center gap-2 px-4 py-2 text-sm rounded-md bg-slate-900 text-white hover:bg-slate-800 shrink-0"><Plus size={16} /> Add till</button>
      </div>
      {form && (
        <div className="bg-white border border-slate-200 rounded-lg p-4 grid grid-cols-1 sm:grid-cols-5 gap-3 items-end">
          <label className="text-xs font-semibold text-slate-600">Code<input value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })} placeholder="SHOP2" className={`${fieldCls} w-full mt-1 font-mono`} /></label>
          <label className="text-xs font-semibold text-slate-600 sm:col-span-2">Name<input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Shop till 2" className={`${fieldCls} w-full mt-1`} /></label>
          <label className="text-xs font-semibold text-slate-600">Sells from
            <select value={form.warehouse_id} onChange={(e) => setForm({ ...form, warehouse_id: e.target.value })} className={`${fieldCls} w-full mt-1`}>
              <option value="">Choose…</option>
              {sellable.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
            </select>
          </label>
          <div className="flex items-center gap-3">
            <label className="flex items-center gap-1.5 text-sm text-slate-700"><input type="checkbox" checked={form.is_active} onChange={(e) => setForm({ ...form, is_active: e.target.checked })} /> On</label>
            <button onClick={() => save.mutate(form)} disabled={save.isPending} className="p-2 rounded-md bg-slate-900 text-white" aria-label="Save till"><Save size={16} /></button>
            <button onClick={() => setForm(null)} className="p-2 rounded-md border border-slate-300" aria-label="Cancel"><X size={16} /></button>
          </div>
        </div>
      )}
      <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-slate-500 text-xs uppercase tracking-wider"><tr><th className="text-left px-4 py-2.5">Till</th><th className="text-left px-4 py-2.5">Code</th><th className="text-left px-4 py-2.5">Sells from</th><th className="text-left px-4 py-2.5">Status</th><th /></tr></thead>
          <tbody className="divide-y divide-slate-100">
            {isLoading && <tr><td colSpan={5} className="px-4 py-8 text-center text-slate-400">Loading…</td></tr>}
            {tills.map((t) => (
              <tr key={t.id}>
                <td className="px-4 py-2.5 text-slate-900">{t.name}</td>
                <td className="px-4 py-2.5 font-mono text-xs text-slate-500">{t.code}</td>
                <td className="px-4 py-2.5 text-slate-700">{t.warehouses?.name}{t.warehouses?.status === 'closed' && <span className="ml-2 text-xs text-rose-600">closed – move this till</span>}</td>
                <td className="px-4 py-2.5">{t.is_active ? <span className="text-emerald-600 text-xs font-medium">On</span> : <span className="text-slate-400 text-xs">Off</span>}</td>
                <td className="px-4 py-2.5 text-right"><button onClick={() => setForm({ ...t })} className="p-1.5 text-slate-400 hover:text-slate-900" aria-label={`Edit ${t.name}`}><Edit size={15} /></button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// @ts-nocheck
// Warehouses (release 13): stock per warehouse, transfers and pop-up events.
// The website sells only the Website warehouse; the shop and pop-ups sell through the POS app.
import React, { useMemo, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { useAdminAccess } from '@/lib/useAdminAccess';
import { toast } from '@/components/ui/use-toast';
import { Warehouse, ArrowRightLeft, Plus, X, Search, Trash2, CalendarDays, MapPin, Flag } from 'lucide-react';
import { KIND_LABEL, KIND_TONE, isMissingRelease, useWarehouses, useVariants, requestKey } from '@/lib/warehouses';

const fmtDate = (d) => (d ? new Date(d + 'T00:00:00').toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '');
const codeFrom = (name) => ('POP-' + name.toUpperCase().replace(/[^A-Z0-9]+/g, '-').replace(/^-|-$/g, '')).slice(0, 20).replace(/-$/, '');

export default function AdminWarehouses() {
  const queryClient = useQueryClient();
  const { hasPermission } = useAdminAccess();
  const canTransfer = hasPermission('inventory', 'transfer');
  const canManage = hasPermission('warehouses', 'manage');

  const { data: warehouses = [], isLoading, error } = useWarehouses();
  const { data: variants = [] } = useVariants();
  const { data: stockRows = [] } = useQuery({
    queryKey: ['warehouse-stock'],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('warehouse_stock', { p_warehouse_id: null });
      if (error) throw error;
      return data || [];
    },
    enabled: !error,
  });

  const [selectedId, setSelectedId] = useState(null);
  const [search, setSearch] = useState('');
  const [transfer, setTransfer] = useState(null); // { from, to }
  const [creating, setCreating] = useState(false);
  const [closing, setClosing] = useState(null);   // warehouse

  const variantById = useMemo(() => Object.fromEntries(variants.map((v) => [v.id, v])), [variants]);
  const stockByWh = useMemo(() => {
    const m = {};
    for (const r of stockRows) (m[r.warehouse_id] ||= {})[r.variant_id] = Number(r.quantity);
    return m;
  }, [stockRows]);
  const totals = (id) => {
    const s = Object.values(stockByWh[id] || {});
    return { units: s.filter((q) => q > 0).reduce((a, b) => a + b, 0), lines: s.filter((q) => q > 0).length, negative: s.filter((q) => q < 0).length };
  };

  const selected = warehouses.find((w) => w.id === selectedId) || warehouses.find((w) => w.kind === 'website') || warehouses[0];
  const rows = useMemo(() => {
    if (!selected) return [];
    const term = search.trim().toLowerCase();
    return Object.entries(stockByWh[selected.id] || {})
      .map(([vid, qty]) => ({ v: variantById[vid] || { name: 'Unknown product', sku: vid.slice(0, 8), label: '' }, qty }))
      .filter(({ v }) => !term || `${v.name} ${v.sku} ${v.label} ${v.barcode || ''}`.toLowerCase().includes(term))
      .sort((a, b) => a.v.name.localeCompare(b.v.name) || a.v.sku.localeCompare(b.v.sku));
  }, [selected, stockByWh, variantById, search]);

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ['warehouses'] });
    queryClient.invalidateQueries({ queryKey: ['warehouse-stock'] });
    queryClient.invalidateQueries({ queryKey: ['admin-inventory-balances'] });
  };

  if (isMissingRelease(error)) {
    return <div className="bg-amber-50 border border-amber-200 rounded-md p-6 text-sm text-amber-800">Warehouses need the release 13 database update. Run <code>release13-pos-warehouses.sql</code> in the Supabase SQL Editor, then reload.</div>;
  }
  if (error) return <div className="bg-red-50 border border-red-200 rounded-md p-6 text-sm text-red-700">{error.message}</div>;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-900 flex items-center gap-2"><Warehouse size={20} /> Warehouses</h2>
          <p className="text-sm text-slate-500 mt-1 max-w-2xl">The website sells only the <b>Website</b> warehouse. The shop and pop-up events sell through the POS app from their own warehouse. Receive deliveries into Main, then transfer.</p>
        </div>
        <div className="flex gap-2 shrink-0">
          {canManage && <button onClick={() => setCreating(true)} className="flex items-center gap-2 px-4 py-2 text-sm font-medium border border-slate-300 rounded-md bg-white hover:bg-slate-50"><Plus size={16} /> New pop-up event</button>}
          {canTransfer && <button onClick={() => setTransfer({ from: warehouses.find((w) => w.kind === 'main')?.id || '', to: '' })} className="flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-md bg-slate-900 text-white hover:bg-slate-800"><ArrowRightLeft size={16} /> Transfer stock</button>}
        </div>
      </div>

      {isLoading ? <div className="text-sm text-slate-500">Loading…</div> : (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {warehouses.map((w) => {
            const t = totals(w.id);
            const active = selected?.id === w.id;
            return (
              <div key={w.id} onClick={() => setSelectedId(w.id)} className={`text-left bg-white border rounded-lg p-4 cursor-pointer transition-shadow ${active ? 'border-slate-900 shadow-md' : 'border-slate-200 hover:shadow-sm'} ${w.status === 'closed' ? 'opacity-60' : ''}`}>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-900 truncate">{w.name}</p>
                    <p className="text-[11px] font-mono text-slate-400">{w.code}</p>
                  </div>
                  <span className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 border rounded ${KIND_TONE[w.kind]}`}>{w.status === 'closed' ? 'Closed' : KIND_LABEL[w.kind]}</span>
                </div>
                <p className="mt-3 font-mono text-2xl text-slate-900">{t.units}<span className="text-xs text-slate-400 font-sans"> units · {t.lines} products</span></p>
                {t.negative > 0 && <p className="text-xs text-rose-600 mt-1">{t.negative} below zero (oversold)</p>}
                {w.kind === 'popup' && (w.starts_on || w.location) && (
                  <p className="text-xs text-slate-500 mt-2 space-y-0.5">
                    {w.starts_on && <span className="flex items-center gap-1"><CalendarDays size={12} /> {fmtDate(w.starts_on)}{w.ends_on && w.ends_on !== w.starts_on ? ` – ${fmtDate(w.ends_on)}` : ''}</span>}
                    {w.location && <span className="flex items-center gap-1"><MapPin size={12} /> {w.location}</span>}
                  </p>
                )}
                {canTransfer && w.status === 'active' && (w.kind === 'popup' || w.kind === 'shop') && (
                  <button onClick={(e) => { e.stopPropagation(); setClosing(w); }} className="mt-3 text-xs font-medium text-slate-500 hover:text-rose-600 flex items-center gap-1">
                    <Flag size={12} /> {w.kind === 'popup' ? 'End event' : 'Close warehouse'}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}

      {selected && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="p-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="font-semibold text-slate-900">Stock in {selected.name}</h3>
              {selected.notes && <p className="text-xs text-slate-500 mt-0.5">{selected.notes}</p>}
            </div>
            <div className="flex gap-2">
              <div className="relative">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search product, SKU or barcode" className="pl-8 pr-3 py-2 text-sm border border-slate-300 rounded-md w-full sm:w-64 outline-none focus:border-slate-500" />
              </div>
              {canTransfer && selected.status === 'active' && (
                <button onClick={() => setTransfer({ from: warehouses.find((w) => w.kind === 'main')?.id === selected.id ? selected.id : (warehouses.find((w) => w.kind === 'main')?.id || ''), to: warehouses.find((w) => w.kind === 'main')?.id === selected.id ? '' : selected.id })}
                  className="flex items-center gap-1.5 px-3 py-2 text-sm border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap"><ArrowRightLeft size={14} /> {selected.kind === 'main' ? 'Send out' : 'Send stock here'}</button>
              )}
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-slate-500 text-xs uppercase tracking-wider">
                <tr><th className="text-left px-4 py-2.5">Product</th><th className="text-left px-4 py-2.5">Variant</th><th className="text-left px-4 py-2.5">SKU</th><th className="text-right px-4 py-2.5">Quantity</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.length === 0 && <tr><td colSpan={4} className="px-4 py-8 text-center text-slate-400">{search ? 'No product matches.' : 'No stock here yet.'}</td></tr>}
                {rows.map(({ v, qty }) => (
                  <tr key={v.id || v.sku}>
                    <td className="px-4 py-2.5 text-slate-900">{v.name}</td>
                    <td className="px-4 py-2.5 text-slate-500">{v.label || '—'}</td>
                    <td className="px-4 py-2.5 font-mono text-xs text-slate-500">{v.sku}</td>
                    <td className={`px-4 py-2.5 text-right font-mono ${qty < 0 ? 'text-rose-600 font-bold' : 'text-slate-900'}`}>{qty}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {transfer && <TransferModal initial={transfer} warehouses={warehouses} variants={variants} stockByWh={stockByWh} onClose={() => setTransfer(null)} onDone={refresh} />}
      {creating && <NewEventModal onClose={() => setCreating(false)} onDone={(id) => { refresh(); setSelectedId(id); }} />}
      {closing && <CloseModal warehouse={closing} warehouses={warehouses} stock={stockByWh[closing.id] || {}} onClose={() => setClosing(null)} onDone={refresh} />}
    </div>
  );
}

function Modal({ title, onClose, children, wide }) {
  return (
    <div className="fixed inset-0 !mt-0 z-[70] flex items-center justify-center bg-slate-900/50 p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`bg-white rounded-lg shadow-xl w-full ${wide ? 'max-w-2xl' : 'max-w-md'} max-h-[90vh] flex flex-col`} role="dialog" aria-label={title}>
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
          <h3 className="font-bold text-slate-900">{title}</h3>
          <button onClick={onClose} className="p-1 text-slate-400 hover:text-slate-900" aria-label="Close"><X size={18} /></button>
        </div>
        <div className="p-5 overflow-y-auto space-y-4">{children}</div>
      </div>
    </div>
  );
}

const fieldCls = 'w-full border border-slate-300 rounded-md px-3 py-2 text-sm outline-none focus:border-slate-500 bg-white';

function TransferModal({ initial, warehouses, variants, stockByWh, onClose, onDone }) {
  const [from, setFrom] = useState(initial.from || '');
  const [to, setTo] = useState(initial.to || '');
  const [lines, setLines] = useState([]); // { variant_id, quantity }
  const [pick, setPick] = useState('');
  const [reason, setReason] = useState('');
  const [key] = useState(requestKey);
  const active = warehouses.filter((w) => w.status === 'active');
  const avail = (vid) => stockByWh[from]?.[vid] || 0;
  const term = pick.trim().toLowerCase();
  const matches = term.length < 2 ? [] : variants
    .filter((v) => !lines.some((l) => l.variant_id === v.id))
    .filter((v) => `${v.name} ${v.sku} ${v.label} ${v.barcode || ''}`.toLowerCase().includes(term))
    .slice(0, 8);

  const mutation = useMutation({
    mutationFn: async () => {
      if (!from || !to) throw new Error('Choose both warehouses.');
      if (from === to) throw new Error('Choose two different warehouses.');
      const send = lines.filter((l) => l.quantity > 0);
      if (!send.length) throw new Error('Add at least one product with a quantity.');
      const short = send.find((l) => l.quantity > avail(l.variant_id));
      if (short) throw new Error(`Only ${avail(short.variant_id)} of ${variants.find((v) => v.id === short.variant_id)?.name} in stock there.`);
      const { error } = await supabase.rpc('transfer_inventory_bulk', { p_source: from, p_destination: to, p_lines: send, p_reason: reason.trim() || null, p_idempotency_key: key });
      if (error) throw error;
      return send.reduce((s, l) => s + l.quantity, 0);
    },
    onSuccess: (units) => {
      toast({ title: 'Stock transferred', description: `${units} units from ${warehouses.find((w) => w.id === from)?.name} to ${warehouses.find((w) => w.id === to)?.name}.` });
      onDone(); onClose();
    },
    onError: (e) => toast({ variant: 'destructive', title: 'Transfer failed', description: e.message }),
  });

  const fillAll = () => setLines(Object.entries(stockByWh[from] || {}).filter(([, q]) => q > 0).map(([variant_id, q]) => ({ variant_id, quantity: q })));

  return (
    <Modal title="Transfer stock" onClose={onClose} wide>
      <div className="grid grid-cols-2 gap-3">
        <label className="text-xs font-semibold text-slate-600">From
          <select value={from} onChange={(e) => { setFrom(e.target.value); setLines([]); }} className={`${fieldCls} mt-1`}>
            <option value="">Choose…</option>
            {warehouses.map((w) => <option key={w.id} value={w.id}>{w.name}{w.status === 'closed' ? ' (closed)' : ''}</option>)}
          </select>
        </label>
        <label className="text-xs font-semibold text-slate-600">To
          <select value={to} onChange={(e) => setTo(e.target.value)} className={`${fieldCls} mt-1`}>
            <option value="">Choose…</option>
            {active.filter((w) => w.id !== from).map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
          </select>
        </label>
      </div>

      {from && (
        <div>
          <div className="flex items-center justify-between mb-1">
            <span className="text-xs font-semibold text-slate-600">Products</span>
            <button type="button" onClick={fillAll} className="text-xs text-slate-500 hover:text-slate-900 underline">Add everything in stock</button>
          </div>
          <div className="relative">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input value={pick} onChange={(e) => setPick(e.target.value)} placeholder="Search a product, SKU or scan a barcode" className={`${fieldCls} pl-8`}
              onKeyDown={(e) => { if (e.key === 'Enter' && matches[0]) { e.preventDefault(); setLines((l) => [...l, { variant_id: matches[0].id, quantity: 1 }]); setPick(''); } }} />
            {matches.length > 0 && (
              <div className="absolute z-10 left-0 right-0 mt-1 bg-white border border-slate-200 rounded-md shadow-lg max-h-64 overflow-y-auto">
                {matches.map((v) => (
                  <button key={v.id} type="button" onClick={() => { setLines((l) => [...l, { variant_id: v.id, quantity: 1 }]); setPick(''); }} className="w-full text-left px-3 py-2 text-sm hover:bg-slate-50 flex justify-between gap-3">
                    <span className="truncate">{v.name} <span className="text-slate-400">{v.label}</span></span>
                    <span className="font-mono text-xs text-slate-500 shrink-0">{avail(v.id)} in stock</span>
                  </button>
                ))}
              </div>
            )}
          </div>
          <div className="mt-3 divide-y divide-slate-100 border border-slate-200 rounded-md">
            {lines.length === 0 && <p className="px-3 py-4 text-sm text-slate-400 text-center">No products added.</p>}
            {lines.map((l, i) => {
              const v = variants.find((x) => x.id === l.variant_id) || {};
              const over = l.quantity > avail(l.variant_id);
              return (
                <div key={l.variant_id} className="flex items-center gap-3 px-3 py-2">
                  <div className="flex-1 min-w-0">
                    <p className="text-sm text-slate-900 truncate">{v.name} <span className="text-slate-400">{v.label}</span></p>
                    <p className={`text-xs ${over ? 'text-rose-600' : 'text-slate-400'}`}>{avail(l.variant_id)} available</p>
                  </div>
                  <input type="number" min="1" value={l.quantity} aria-label={`Quantity of ${v.name}`}
                    onChange={(e) => setLines((ls) => ls.map((x, j) => (j === i ? { ...x, quantity: Math.max(0, parseInt(e.target.value, 10) || 0) } : x)))}
                    className={`w-20 border rounded-md px-2 py-1.5 text-sm text-right font-mono ${over ? 'border-rose-400' : 'border-slate-300'}`} />
                  <button type="button" onClick={() => setLines((ls) => ls.filter((_, j) => j !== i))} className="p-1 text-slate-400 hover:text-rose-600" aria-label="Remove"><Trash2 size={15} /></button>
                </div>
              );
            })}
          </div>
        </div>
      )}
      <label className="block text-xs font-semibold text-slate-600">Note (optional)
        <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Stock for AEON pop-up" className={`${fieldCls} mt-1`} />
      </label>
      <div className="flex justify-end gap-2 pt-2">
        <button onClick={onClose} className="px-4 py-2 text-sm border border-slate-300 rounded-md hover:bg-slate-50">Cancel</button>
        <button onClick={() => mutation.mutate()} disabled={mutation.isPending} className="px-4 py-2 text-sm rounded-md bg-slate-900 text-white hover:bg-slate-800 disabled:opacity-50">
          {mutation.isPending ? 'Transferring…' : `Transfer ${lines.reduce((s, l) => s + l.quantity, 0)} units`}
        </button>
      </div>
    </Modal>
  );
}

function NewEventModal({ onClose, onDone }) {
  const [f, setF] = useState({ kind: 'popup', name: '', code: '', location: '', starts_on: '', ends_on: '', notes: '' });
  const [codeTouched, setCodeTouched] = useState(false);
  const set = (k, v) => setF((x) => ({ ...x, [k]: v, ...(k === 'name' && !codeTouched ? { code: codeFrom(v) } : {}) }));
  const mutation = useMutation({
    mutationFn: async () => {
      const row = { kind: f.kind, name: f.name.trim(), code: f.code.trim().toUpperCase(), location: f.location.trim() || null,
        starts_on: f.starts_on || null, ends_on: f.ends_on || null, notes: f.notes.trim() || null };
      if (!row.name) throw new Error('Give the event a name.');
      if (!/^[A-Z0-9-]{2,20}$/.test(row.code)) throw new Error('Code: 2–20 letters, numbers or dashes.');
      if (row.starts_on && row.ends_on && row.ends_on < row.starts_on) throw new Error('The end date is before the start date.');
      const { data, error } = await supabase.from('warehouses').insert([row]).select('id').single();
      if (error) throw new Error(error.code === '23505' ? 'That name or code is already used.' : error.message);
      return data.id;
    },
    onSuccess: (id) => { toast({ title: f.kind === 'popup' ? 'Pop-up event created' : 'Warehouse created', description: 'Transfer stock into it, then set a POS till to it.' }); onDone(id); onClose(); },
    onError: (e) => toast({ variant: 'destructive', title: 'Could not create', description: e.message }),
  });
  return (
    <Modal title="New pop-up event" onClose={onClose}>
      <p className="text-xs text-slate-500">Each pop-up gets its own warehouse: send stock in, sell with a POS till set to it, then end the event to bring leftovers back.</p>
      <div className="flex gap-2">
        {[['popup', 'Pop-up event'], ['shop', 'Another shop']].map(([k, l]) => (
          <button key={k} type="button" onClick={() => set('kind', k)} className={`flex-1 px-3 py-2 text-sm border rounded-md ${f.kind === k ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-300 hover:bg-slate-50'}`}>{l}</button>
        ))}
      </div>
      <label className="block text-xs font-semibold text-slate-600">Name
        <input value={f.name} onChange={(e) => set('name', e.target.value)} placeholder="e.g. Pop-up AEON Mall Jan 2027" className={`${fieldCls} mt-1`} />
      </label>
      <label className="block text-xs font-semibold text-slate-600">Code (on receipts and reports)
        <input value={f.code} onChange={(e) => { setCodeTouched(true); setF((x) => ({ ...x, code: e.target.value.toUpperCase() })); }} className={`${fieldCls} mt-1 font-mono`} />
      </label>
      <label className="block text-xs font-semibold text-slate-600">Location
        <input value={f.location} onChange={(e) => set('location', e.target.value)} placeholder="e.g. AEON Mall 1, ground floor" className={`${fieldCls} mt-1`} />
      </label>
      {f.kind === 'popup' && (
        <div className="grid grid-cols-2 gap-3">
          <label className="text-xs font-semibold text-slate-600">Starts<input type="date" value={f.starts_on} onChange={(e) => set('starts_on', e.target.value)} className={`${fieldCls} mt-1`} /></label>
          <label className="text-xs font-semibold text-slate-600">Ends<input type="date" value={f.ends_on} onChange={(e) => set('ends_on', e.target.value)} className={`${fieldCls} mt-1`} /></label>
        </div>
      )}
      <label className="block text-xs font-semibold text-slate-600">Notes
        <textarea value={f.notes} onChange={(e) => set('notes', e.target.value)} rows={2} className={`${fieldCls} mt-1`} />
      </label>
      <div className="flex justify-end gap-2 pt-2">
        <button onClick={onClose} className="px-4 py-2 text-sm border border-slate-300 rounded-md hover:bg-slate-50">Cancel</button>
        <button onClick={() => mutation.mutate()} disabled={mutation.isPending} className="px-4 py-2 text-sm rounded-md bg-slate-900 text-white hover:bg-slate-800 disabled:opacity-50">{mutation.isPending ? 'Creating…' : 'Create'}</button>
      </div>
    </Modal>
  );
}

function CloseModal({ warehouse, warehouses, stock, onClose, onDone }) {
  const main = warehouses.find((w) => w.kind === 'main');
  const [returnTo, setReturnTo] = useState(main?.id || '');
  const leftovers = Object.values(stock).filter((q) => q > 0);
  const negative = Object.values(stock).filter((q) => q < 0).length;
  const mutation = useMutation({
    mutationFn: async () => {
      if (!returnTo) throw new Error('Choose where the leftovers go.');
      const { data, error } = await supabase.rpc('close_warehouse', { p_warehouse_id: warehouse.id, p_return_to: returnTo });
      if (error) throw error;
      return data;
    },
    onSuccess: (n) => { toast({ title: `${warehouse.name} closed`, description: n ? `${n} products moved back.` : 'Nothing was left to move.' }); onDone(); onClose(); },
    onError: (e) => toast({ variant: 'destructive', title: 'Could not close', description: e.message }),
  });
  return (
    <Modal title={warehouse.kind === 'popup' ? `End ${warehouse.name}` : `Close ${warehouse.name}`} onClose={onClose}>
      <p className="text-sm text-slate-600">
        {leftovers.length ? <>The leftovers (<b>{leftovers.reduce((a, b) => a + b, 0)} units</b> of {leftovers.length} products) move back, then the warehouse closes. POS sales made offline still sync afterwards.</> : 'No stock is left here. The warehouse will close.'}
      </p>
      {negative > 0 && <p className="text-sm text-rose-600 bg-rose-50 border border-rose-200 rounded-md p-3">{negative} products are below zero (sold more than was sent). They stay here so you can check them; correct them with a stock adjustment.</p>}
      <label className="block text-xs font-semibold text-slate-600">Send leftovers to
        <select value={returnTo} onChange={(e) => setReturnTo(e.target.value)} className={`${fieldCls} mt-1`}>
          {warehouses.filter((w) => w.status === 'active' && w.id !== warehouse.id).map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
        </select>
      </label>
      <div className="flex justify-end gap-2 pt-2">
        <button onClick={onClose} className="px-4 py-2 text-sm border border-slate-300 rounded-md hover:bg-slate-50">Cancel</button>
        <button onClick={() => mutation.mutate()} disabled={mutation.isPending} className="px-4 py-2 text-sm rounded-md bg-rose-600 text-white hover:bg-rose-700 disabled:opacity-50">{mutation.isPending ? 'Closing…' : warehouse.kind === 'popup' ? 'End event' : 'Close warehouse'}</button>
      </div>
    </Modal>
  );
}

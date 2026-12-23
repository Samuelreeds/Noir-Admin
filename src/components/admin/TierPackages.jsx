// @ts-nocheck
// Wholesale packages of one tier (b2b_packages): ready-made pack mixes the sales team offers,
// with an optional extra discount and costs. Internal: customers do not see them.
// Writes need b2b:manage (release 12 policies) or the older admin role policies.
import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { Package, Plus, Edit, Trash2, Save, X } from 'lucide-react';
import { toast } from '@/components/ui/use-toast';

const PACK_FIELDS = [
  ['dishwashing_packs', 'Dishwashing'],
  ['floor_cleaner_packs', 'Floor cleaner'],
  ['laundry_liquid_packs', 'Laundry liquid'],
  ['laundry_powder_packs', 'Laundry powder'],
  ['laundry_pods_packs', 'Laundry pods'],
];

const EMPTY = {
  package_id: '', package_name: '',
  dishwashing_packs: 0, floor_cleaner_packs: 0, laundry_liquid_packs: 0, laundry_powder_packs: 0, laundry_pods_packs: 0,
  extra_discount_pct: 0, extra_support_cost_usd: 0, extra_shipping_cost_usd: 0, notes: '',
};

const totalPacks = (p) => PACK_FIELDS.reduce((s, [k]) => s + (Number(p[k]) || 0), 0);
const int = (v) => Math.max(0, parseInt(v, 10) || 0);
const num = (v) => Math.max(0, parseFloat(v) || 0);

export default function TierPackages({ tier }) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState(null); // null = closed; { id? , ...fields }
  const key = ['b2b-packages', tier.id];

  const { data: packages = [], isLoading, error } = useQuery({
    queryKey: key,
    queryFn: async () => {
      const { data, error } = await supabase.from('b2b_packages').select('*').eq('tier_id', tier.id).order('package_name');
      if (error) throw error;
      return data || [];
    },
  });

  const saveMutation = useMutation({
    mutationFn: async (f) => {
      const { id, created_at, updated_at, ...rest } = f;
      const row = {
        ...rest,
        tier_id: tier.id,
        package_id: String(rest.package_id || '').trim(),
        package_name: String(rest.package_name || '').trim(),
        notes: String(rest.notes || '').trim() || null,
        updated_at: new Date().toISOString(),
      };
      if (!row.package_id || !row.package_name) throw new Error('Package code and name are required.');
      const { error } = id
        ? await supabase.from('b2b_packages').update(row).eq('id', id)
        : await supabase.from('b2b_packages').insert([row]);
      if (error) throw error;
      return !!id;
    },
    onSuccess: (edited) => {
      toast({ title: edited ? 'Package saved' : 'Package added' });
      setForm(null);
      queryClient.invalidateQueries({ queryKey: key });
    },
    onError: (err) => toast({ variant: 'destructive', title: 'Could not save the package', description: err.message }),
  });

  const deleteMutation = useMutation({
    mutationFn: async (id) => {
      const { error } = await supabase.from('b2b_packages').delete().eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast({ title: 'Package deleted' });
      queryClient.invalidateQueries({ queryKey: key });
    },
    onError: (err) => toast({ variant: 'destructive', title: 'Could not delete the package', description: err.message }),
  });

  const inputCls = "w-full border border-slate-300 rounded p-2 text-sm outline-none focus:border-slate-500 bg-white";
  const labelCls = "block text-[10px] font-semibold text-slate-600 uppercase mb-1";
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const minPacks = Number(tier.min_order_packs) || 0;

  return (
    <div className="col-span-full mt-4 space-y-4">
      <div className="pb-2 border-b border-slate-200 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h3 className="font-bold text-slate-800 uppercase tracking-wide text-sm flex items-center gap-2">
            <Package size={16} className="text-amber-600" /> Packages
          </h3>
          <p className="text-xs text-slate-500 mt-1">Ready-made pack mixes for this tier, for the sales team and quotations. Customers do not see them.</p>
        </div>
        {!form && (
          <button onClick={() => setForm({ ...EMPTY })} className="px-3 py-2 bg-white border border-slate-300 text-slate-700 rounded text-xs font-semibold hover:bg-slate-50 flex items-center gap-1.5">
            <Plus size={14} /> Add Package
          </button>
        )}
      </div>

      {form && (
        <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className={labelCls}>Package code</label>
              <input value={form.package_id} onChange={(e) => set('package_id', e.target.value)} placeholder="e.g. GOLD-STARTER" className={inputCls} />
            </div>
            <div className="sm:col-span-2">
              <label className={labelCls}>Package name</label>
              <input value={form.package_name} onChange={(e) => set('package_name', e.target.value)} placeholder="e.g. Starter mix" className={inputCls} />
            </div>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-4">
            {PACK_FIELDS.map(([k, label]) => (
              <div key={k}>
                <label className={labelCls}>{label} packs</label>
                <input type="number" min="0" value={form[k]} onChange={(e) => set(k, int(e.target.value))} className={inputCls} />
              </div>
            ))}
          </div>
          <p className={`text-xs ${minPacks > 0 && totalPacks(form) < minPacks ? 'text-amber-700' : 'text-slate-500'}`}>
            Total {totalPacks(form)} packs{minPacks > 0 ? ` (tier minimum ${minPacks})` : ''}.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className={labelCls}>Extra discount</label>
              <input type="number" step="0.01" min="0" value={form.extra_discount_pct} onChange={(e) => set('extra_discount_pct', num(e.target.value))} className={inputCls} />
              <p className="text-[10px] text-slate-500 mt-1">On top of the tier discount. Decimal (0.05 = 5%).</p>
            </div>
            <div>
              <label className={labelCls}>Extra support cost (USD)</label>
              <input type="number" step="0.01" min="0" value={form.extra_support_cost_usd} onChange={(e) => set('extra_support_cost_usd', num(e.target.value))} className={inputCls} />
            </div>
            <div>
              <label className={labelCls}>Extra shipping cost (USD)</label>
              <input type="number" step="0.01" min="0" value={form.extra_shipping_cost_usd} onChange={(e) => set('extra_shipping_cost_usd', num(e.target.value))} className={inputCls} />
            </div>
          </div>
          <div>
            <label className={labelCls}>Notes</label>
            <textarea rows={2} value={form.notes || ''} onChange={(e) => set('notes', e.target.value)} className={`${inputCls} resize-y`} />
          </div>
          <div className="flex justify-end gap-2">
            <button onClick={() => setForm(null)} className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-100 flex items-center gap-1.5"><X size={14} /> Cancel</button>
            <button onClick={() => saveMutation.mutate(form)} disabled={saveMutation.isPending} className="px-4 py-2 text-xs font-semibold bg-slate-900 text-white rounded hover:bg-slate-800 disabled:opacity-50 flex items-center gap-1.5">
              <Save size={14} /> {saveMutation.isPending ? 'Saving...' : form.id ? 'Save Package' : 'Add Package'}
            </button>
          </div>
        </div>
      )}

      {error ? (
        <p className="text-sm text-rose-700 bg-rose-50 border border-rose-200 rounded p-3">Could not load packages: {error.message}</p>
      ) : isLoading ? (
        <p className="text-sm text-slate-500">Loading packages...</p>
      ) : packages.length === 0 ? (
        !form && <p className="text-sm text-slate-500">No packages for this tier yet.</p>
      ) : (
        <div className="overflow-x-auto bg-white border border-slate-200 rounded-lg">
          <table className="w-full text-left text-sm whitespace-nowrap">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 text-xs">
              <tr>
                <th className="px-4 py-2">Package</th>
                {PACK_FIELDS.map(([k, label]) => <th key={k} className="px-3 py-2 text-right">{label}</th>)}
                <th className="px-3 py-2 text-right">Total</th>
                <th className="px-3 py-2 text-right">Extra disc.</th>
                <th className="px-3 py-2 text-right">Extra costs</th>
                <th className="px-3 py-2" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {packages.map((p) => (
                <tr key={p.id} className="hover:bg-slate-50">
                  <td className="px-4 py-2">
                    <p className="font-semibold text-slate-900">{p.package_name}</p>
                    <p className="text-[10px] font-mono text-slate-500">{p.package_id}</p>
                  </td>
                  {PACK_FIELDS.map(([k]) => <td key={k} className="px-3 py-2 text-right font-mono">{p[k] || 0}</td>)}
                  <td className={`px-3 py-2 text-right font-mono font-semibold ${minPacks > 0 && totalPacks(p) < minPacks ? 'text-amber-700' : ''}`}>{totalPacks(p)}</td>
                  <td className="px-3 py-2 text-right font-mono">{Math.round((Number(p.extra_discount_pct) || 0) * 100)}%</td>
                  <td className="px-3 py-2 text-right font-mono">${((Number(p.extra_support_cost_usd) || 0) + (Number(p.extra_shipping_cost_usd) || 0)).toFixed(2)}</td>
                  <td className="px-3 py-2">
                    <div className="flex justify-end gap-1">
                      <button onClick={() => setForm({ ...EMPTY, ...p })} className="p-1.5 text-slate-500 hover:text-slate-800 hover:bg-slate-200 rounded" title="Edit package" aria-label={`Edit ${p.package_name}`}><Edit size={14} /></button>
                      <button
                        onClick={() => { if (window.confirm(`Delete the package "${p.package_name}"?`)) deleteMutation.mutate(p.id); }}
                        disabled={deleteMutation.isPending}
                        className="p-1.5 text-rose-500 hover:bg-rose-50 rounded disabled:opacity-50" title="Delete package" aria-label={`Delete ${p.package_name}`}
                      ><Trash2 size={14} /></button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

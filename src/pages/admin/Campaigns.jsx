// @ts-nocheck
// Campaigns (release 11): sales, promo codes, buy X get Y, volume deals, free gifts and free
// shipping. The database prices every cart with these (price_cart / checkout), so what is set
// here is exactly what customers are charged. One per level: each item gets its best sale, and
// each order its best order discount, gift and free shipping. Wholesale customers get none.
import React, { useMemo, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { useAdminAccess } from '@/lib/useAdminAccess';
import { toast } from '@/components/ui/use-toast';
import {
  Search, Plus, X, Tag, Percent, ShoppingBag, Layers, Gift, Truck, Ticket, Megaphone, Copy, Trash2, Shuffle,
} from 'lucide-react';

const TYPES = {
  sale:           { label: 'Sale',             icon: Tag,         help: 'Lower the price of products, categories or the whole store. Applies automatically.' },
  order_discount: { label: 'Order discount',   icon: Percent,     help: '% or $ off the order, optionally above a minimum spend. Automatic, or with a promo code.' },
  volume:         { label: 'Buy more, save',   icon: Layers,      help: '% or $ off when the customer buys N or more (e.g. 3+ for 10% off).' },
  buy_x_get_y:    { label: 'Buy X get Y',      icon: ShoppingBag, help: 'Buy 2 get 1 free, or 50% off the second. The cheapest items are the discounted ones.' },
  gift:           { label: 'Free gift',        icon: Gift,        help: 'Add a free product to orders above a spend or quantity (while it is in stock).' },
  free_shipping:  { label: 'Free shipping',    icon: Truck,       help: 'Free delivery above a spend, everywhere or for one zone.' },
};

const STATE = {
  live:      { label: 'Live',      cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  scheduled: { label: 'Scheduled', cls: 'bg-sky-50 text-sky-700 border-sky-200' },
  draft:     { label: 'Draft',     cls: 'bg-slate-100 text-slate-600 border-slate-200' },
  paused:    { label: 'Paused',    cls: 'bg-amber-50 text-amber-700 border-amber-200' },
  ended:     { label: 'Ended',     cls: 'bg-slate-100 text-slate-500 border-slate-200' },
};
const TABS = [['live', 'Live'], ['scheduled', 'Scheduled'], ['inactive', 'Draft & paused'], ['ended', 'Ended'], ['all', 'All']];

const EMPTY = {
  name: '', type: 'sale', status: 'draft', starts_at: null, ends_at: null, code: '',
  value_type: 'percent', value: '', max_discount: '', applies_to: 'all', product_ids: [], category_ids: [],
  min_spend: '', min_qty: '', buy_qty: 2, get_qty: 1, gift_variant_id: '', shipping_zone: 'all',
  usage_limit: '', per_customer_limit: '', first_order_only: false,
  announce: false, announce_text: '', announce_text_km: '', announce_link: '', show_countdown: true, home_banner: false,
};

const money = (n) => `$${Number(n || 0).toFixed(2)}`;
const num = (v) => (v === '' || v === null || v === undefined ? null : Number(v));

export function campaignState(p, now = Date.now()) {
  if (p.status === 'draft') return 'draft';
  if (p.status === 'paused') return 'paused';
  if (p.ends_at && new Date(p.ends_at).getTime() <= now) return 'ended';
  if (p.starts_at && new Date(p.starts_at).getTime() > now) return 'scheduled';
  return 'live';
}

// datetime-local works in the browser's time zone; the database stores UTC
const toLocalInput = (iso) => {
  if (!iso) return '';
  const d = new Date(iso);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
const fromLocalInput = (v) => (v ? new Date(v).toISOString() : null);
const fmtDate = (iso) => (iso ? new Date(iso).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : null);

function scopeText(p, productsById, categoriesById) {
  if (p.applies_to === 'products') {
    const names = (p.product_ids || []).map((id) => productsById[id]?.name).filter(Boolean);
    return names.length ? (names.length > 2 ? `${names.slice(0, 2).join(', ')} +${names.length - 2}` : names.join(', ')) : 'no products chosen';
  }
  if (p.applies_to === 'categories') {
    const names = (p.category_ids || []).map((id) => categoryName(categoriesById[id])).filter(Boolean);
    return names.length ? names.join(', ') : 'no categories chosen';
  }
  return 'everything';
}
const categoryName = (c) => (c ? c.title || c.name : null);
const off = (p) => (p.value_type === 'percent' ? `${Number(p.value)}% off` : `${money(p.value)} off`);

export function offerSummary(p, productsById = {}, categoriesById = {}, variantsById = {}) {
  const scope = scopeText(p, productsById, categoriesById);
  switch (p.type) {
    case 'sale': return `${off(p)} ${scope}`;
    case 'order_discount': return `${off(p)}${p.applies_to !== 'all' ? ` ${scope}` : ' the order'}${Number(p.min_spend) > 0 ? ` over ${money(p.min_spend)}` : ''}`;
    case 'volume': return `${off(p)} when buying ${p.min_qty}+ (${scope})`;
    case 'buy_x_get_y': return `Buy ${p.buy_qty} get ${p.get_qty} ${Number(p.value) >= 100 ? 'free' : `${Number(p.value)}% off`} (${scope})`;
    case 'gift': {
      const v = variantsById[p.gift_variant_id];
      return `Free ${v ? v.label : 'gift'}${Number(p.min_spend) > 0 ? ` over ${money(p.min_spend)}` : ''}${Number(p.min_qty) > 0 ? ` with ${p.min_qty}+ items` : ''}`;
    }
    case 'free_shipping': return `Free shipping${p.shipping_zone === 'phnom_penh' ? ' in Phnom Penh' : p.shipping_zone === 'provinces' ? ' to provinces' : ''}${Number(p.min_spend) > 0 ? ` over ${money(p.min_spend)}` : ''}`;
    default: return '';
  }
}

export default function Campaigns() {
  const { hasPermission } = useAdminAccess();
  const canManage = hasPermission('promotions', 'manage');
  const canRead = canManage || hasPermission('promotions', 'read');
  const [tab, setTab] = useState('live');
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState(null); // promotion row, or EMPTY-like object for a new one

  const { data: promos = [], isLoading, error } = useQuery({
    queryKey: ['promotions'],
    enabled: canRead,
    queryFn: async () => {
      const { data, error } = await supabase.from('promotions').select('*').order('created_at', { ascending: false });
      if (error) throw error;
      return data || [];
    },
  });

  const { data: usage = {} } = useQuery({
    queryKey: ['promotion-usage'],
    enabled: canRead && !error,
    queryFn: async () => {
      const { data, error } = await supabase.from('promotion_redemptions').select('promotion_id, amount');
      if (error) throw error;
      const out = {};
      (data || []).forEach((r) => {
        const u = (out[r.promotion_id] ||= { uses: 0, amount: 0 });
        u.uses += 1;
        u.amount += Number(r.amount) || 0;
      });
      return out;
    },
  });

  const { data: catalog = { products: [], categories: [], variants: [] } } = useQuery({
    queryKey: ['campaign-catalog'],
    enabled: canRead,
    staleTime: 5 * 60 * 1000,
    queryFn: async () => {
      const [p, c, v] = await Promise.all([
        supabase.from('products').select('id, name, category_id, status').order('name'),
        supabase.from('categories').select('id, name, title, parent_id').order('ordering'),
        supabase.from('product_variants').select('id, product_id, sku, size, scent, price, is_active').eq('is_active', true),
      ]);
      return { products: p.data || [], categories: c.data || [], variants: v.data || [] };
    },
  });
  const productsById = useMemo(() => Object.fromEntries(catalog.products.map((p) => [p.id, p])), [catalog.products]);
  const categoriesById = useMemo(() => Object.fromEntries(catalog.categories.map((c) => [c.id, c])), [catalog.categories]);
  const variantsById = useMemo(() => Object.fromEntries(catalog.variants.map((v) => [v.id, {
    ...v, label: [productsById[v.product_id]?.name, v.size, v.scent].filter(Boolean).join(' · ') || v.sku,
  }])), [catalog.variants, productsById]);

  const now = Date.now();
  const withState = promos.map((p) => ({ ...p, _state: campaignState(p, now) }));
  const counts = withState.reduce((acc, p) => {
    const k = p._state === 'draft' || p._state === 'paused' ? 'inactive' : p._state;
    acc[k] = (acc[k] || 0) + 1;
    return acc;
  }, {});
  const q = search.trim().toLowerCase();
  const rows = withState.filter((p) =>
    (tab === 'all' || (tab === 'inactive' ? ['draft', 'paused'].includes(p._state) : p._state === tab)) &&
    (!q || `${p.name} ${p.code || ''} ${TYPES[p.type]?.label}`.toLowerCase().includes(q)));
  const releaseMissing = error && /promotions|schema cache|does not exist/i.test(error.message || '');

  if (!canRead) {
    return <div className="bg-white border border-slate-200 rounded-md p-10 text-center text-sm text-slate-500">Your role does not include campaigns (promotions: read).</div>;
  }

  return (
    <div className="w-full max-w-6xl space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 uppercase tracking-wide">Campaigns</h1>
          <p className="text-sm text-slate-500 mt-1 max-w-2xl">
            Sales, promo codes and deals. Checkout applies them on the server: each item gets its best sale, and each order its best order discount, one free gift and free shipping. Wholesale customers keep their wholesale price instead.
          </p>
        </div>
        {canManage && !releaseMissing && (
          <button onClick={() => setEditing({ ...EMPTY })} className="inline-flex items-center gap-2 px-4 py-2 bg-slate-900 text-white rounded-md text-sm font-medium hover:bg-slate-800 shrink-0">
            <Plus size={16} /> New campaign
          </button>
        )}
      </div>

      {releaseMissing && (
        <div className="border border-amber-200 bg-amber-50 text-amber-800 text-sm rounded-md p-3">
          Run <span className="font-mono">sql/release11-campaigns.sql</span> in Supabase to turn on campaigns.
        </div>
      )}

      <div className="flex flex-col md:flex-row md:items-center gap-3 justify-between">
        <div className="flex flex-wrap gap-1">
          {TABS.map(([k, label]) => (
            <button key={k} onClick={() => setTab(k)}
              className={`px-3 py-1.5 rounded-md text-sm border ${tab === k ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'}`}>
              {label}<span className="ml-1.5 text-xs opacity-70">{k === 'all' ? promos.length : counts[k] || 0}</span>
            </button>
          ))}
        </div>
        <div className="relative w-full md:w-72">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search name or code" className="w-full border border-slate-300 rounded-md pl-9 pr-3 py-2 text-sm outline-none focus:border-slate-500 bg-white" />
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="px-4 py-3 font-medium">Campaign</th>
                <th className="px-4 py-3 font-medium hidden md:table-cell">Offer</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 font-medium hidden lg:table-cell">Dates</th>
                <th className="px-4 py-3 font-medium text-right hidden sm:table-cell">Uses</th>
                <th className="px-4 py-3 font-medium text-right hidden sm:table-cell">Given</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {isLoading ? (
                <tr><td colSpan={6} className="px-4 py-10 text-center text-slate-500">Loading…</td></tr>
              ) : error && !releaseMissing ? (
                <tr><td colSpan={6} className="px-4 py-10 text-center text-rose-600">{error.message}</td></tr>
              ) : rows.length === 0 ? (
                <tr><td colSpan={6} className="px-4 py-10 text-center text-slate-500">{promos.length === 0 && !releaseMissing ? 'No campaigns yet. Create one to start a sale or a promo code.' : 'Nothing here.'}</td></tr>
              ) : rows.map((p) => {
                const T = TYPES[p.type] || TYPES.sale;
                const u = usage[p.id] || { uses: 0, amount: 0 };
                return (
                  <tr key={p.id} onClick={() => setEditing(p)} className="hover:bg-slate-50 cursor-pointer">
                    <td className="px-4 py-3">
                      <p className="font-medium text-slate-900 flex items-center gap-2"><T.icon size={14} className="text-slate-400 shrink-0" />{p.name}</p>
                      <p className="text-xs text-slate-500 flex items-center gap-2 mt-0.5">
                        {T.label}
                        {p.code ? <span className="font-mono bg-slate-100 border border-slate-200 rounded px-1.5 text-slate-700">{p.code}</span> : <span>· automatic</span>}
                        {p.announce && <Megaphone size={12} className="text-slate-400" title="Announced" />}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-slate-600 hidden md:table-cell max-w-xs">{offerSummary(p, productsById, categoriesById, variantsById)}</td>
                    <td className="px-4 py-3"><span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border ${STATE[p._state].cls}`}>{STATE[p._state].label}</span></td>
                    <td className="px-4 py-3 text-slate-500 text-xs hidden lg:table-cell whitespace-nowrap">
                      {p.starts_at || p.ends_at ? <>{fmtDate(p.starts_at) || 'Now'} → {fmtDate(p.ends_at) || 'no end'}</> : 'Always'}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-slate-700 hidden sm:table-cell">{u.uses}{p.usage_limit ? <span className="text-slate-400"> / {p.usage_limit}</span> : ''}</td>
                    <td className="px-4 py-3 text-right font-mono text-slate-700 hidden sm:table-cell">{money(u.amount)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {editing && (
        <CampaignPanel
          initial={editing}
          canManage={canManage}
          usage={editing.id ? usage[editing.id] : null}
          catalog={catalog}
          variantsById={variantsById}
          productsById={productsById}
          categoriesById={categoriesById}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  );
}

function CampaignPanel({ initial, canManage, usage, catalog, variantsById, productsById, categoriesById, onClose }) {
  const qc = useQueryClient();
  const isNew = !initial.id;
  const [f, setF] = useState(() => ({
    ...EMPTY, ...initial,
    code: initial.code || '', value: initial.value ?? '', max_discount: initial.max_discount ?? '',
    min_spend: Number(initial.min_spend) ? initial.min_spend : '', min_qty: Number(initial.min_qty) ? initial.min_qty : '',
    usage_limit: initial.usage_limit ?? '', per_customer_limit: initial.per_customer_limit ?? '',
    gift_variant_id: initial.gift_variant_id || '', announce_text: initial.announce_text || '',
    announce_text_km: initial.announce_text_km || '', announce_link: initial.announce_link || '',
    product_ids: initial.product_ids || [], category_ids: initial.category_ids || [],
  }));
  const [confirmDelete, setConfirmDelete] = useState(false);
  const set = (k, v) => setF((s) => ({ ...s, [k]: v }));
  const used = (usage?.uses || 0) > 0;

  // Khmer name (release 12): the field shows once the column exists, so a save never sends an unknown column
  const { data: hasNameKm = false } = useQuery({
    queryKey: ['promotions-has-name-km'],
    staleTime: Infinity,
    queryFn: async () => !(await supabase.from('promotions').select('name_km').limit(1)).error,
  });
  const readOnly = !canManage;
  const T = TYPES[f.type];

  const hasDiscount = ['sale', 'order_discount', 'volume'].includes(f.type);
  const hasScope = ['sale', 'order_discount', 'volume', 'buy_x_get_y', 'gift'].includes(f.type);
  const hasCode = f.type !== 'sale';

  const problems = [];
  if (!f.name.trim()) problems.push('Give the campaign a name.');
  if (hasDiscount && !(Number(f.value) > 0)) problems.push('Enter the discount.');
  if (hasDiscount && f.value_type === 'percent' && Number(f.value) > 100) problems.push('A percentage cannot be over 100.');
  if (f.type === 'buy_x_get_y' && (!(Number(f.buy_qty) >= 1) || !(Number(f.get_qty) >= 1))) problems.push('Enter how many to buy and how many they get.');
  if (f.type === 'buy_x_get_y' && !(Number(f.value) > 0 && Number(f.value) <= 100)) problems.push('Enter the discount on the "get" items (100 = free).');
  if (f.type === 'volume' && !(Number(f.min_qty) >= 2)) problems.push('Buy more, save needs a quantity of 2 or more.');
  if (f.type === 'gift' && !f.gift_variant_id) problems.push('Choose the gift product.');
  if (hasScope && f.applies_to === 'products' && f.product_ids.length === 0) problems.push('Choose at least one product.');
  if (hasScope && f.applies_to === 'categories' && f.category_ids.length === 0) problems.push('Choose at least one category.');
  if (f.code && !/^[A-Za-z0-9_-]{3,32}$/.test(f.code.trim())) problems.push('Codes use 3–32 letters, numbers, - or _.');
  if (f.starts_at && f.ends_at && new Date(f.ends_at) <= new Date(f.starts_at)) problems.push('The end must be after the start.');
  if (f.announce && !f.announce_text.trim()) problems.push('Write the announcement text, or turn the announcement off.');

  const payload = () => ({
    name: f.name.trim(),
    type: f.type,
    status: f.status,
    starts_at: f.starts_at || null,
    ends_at: f.ends_at || null,
    code: hasCode && f.code.trim() ? f.code.trim().toUpperCase() : null,
    value_type: f.type === 'buy_x_get_y' ? 'percent' : hasDiscount ? f.value_type : 'percent',
    value: hasDiscount || f.type === 'buy_x_get_y' ? Number(f.value) : 0,
    max_discount: f.type === 'order_discount' && f.value_type === 'percent' ? num(f.max_discount) : null,
    applies_to: hasScope ? f.applies_to : 'all',
    product_ids: hasScope && f.applies_to === 'products' ? f.product_ids : [],
    category_ids: hasScope && f.applies_to === 'categories' ? f.category_ids : [],
    min_spend: ['order_discount', 'gift', 'free_shipping'].includes(f.type) ? num(f.min_spend) || 0 : 0,
    min_qty: ['volume', 'gift'].includes(f.type) ? num(f.min_qty) || 0 : 0,
    buy_qty: f.type === 'buy_x_get_y' ? Number(f.buy_qty) : null,
    get_qty: f.type === 'buy_x_get_y' ? Number(f.get_qty) : null,
    gift_variant_id: f.type === 'gift' ? f.gift_variant_id || null : null,
    shipping_zone: f.type === 'free_shipping' ? f.shipping_zone : 'all',
    usage_limit: hasCode ? num(f.usage_limit) : null,
    per_customer_limit: hasCode ? num(f.per_customer_limit) : null,
    first_order_only: hasCode ? !!f.first_order_only : false,
    announce: !!f.announce,
    announce_text: f.announce_text.trim() || null,
    announce_text_km: f.announce_text_km.trim() || null,
    announce_link: f.announce_link.trim() || null,
    show_countdown: !!f.show_countdown,
    home_banner: !!f.home_banner,
    ...(hasNameKm ? { name_km: String(f.name_km || '').trim() || null } : {}),
  });

  const save = useMutation({
    mutationFn: async (overrides = {}) => {
      const row = { ...payload(), ...overrides };
      const res = isNew
        ? await supabase.from('promotions').insert(row).select('id')
        : await supabase.from('promotions').update(row).eq('id', initial.id).select('id');
      if (res.error) throw res.error;
      if (!res.data?.length) throw new Error('Not saved: your role cannot manage campaigns.');
    },
    onSuccess: (_d, overrides) => {
      qc.invalidateQueries({ queryKey: ['promotions'] });
      toast({ title: overrides?.status && overrides.status !== f.status ? `Campaign ${overrides.status === 'active' ? 'activated' : 'paused'}` : 'Campaign saved' });
      onClose();
    },
    onError: (e) => toast({
      variant: 'destructive', title: 'Could not save the campaign',
      description: /promotions_code_key|duplicate key/.test(e.message) ? 'Another campaign already uses this code.' : e.message,
    }),
  });

  const remove = useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.from('promotions').delete().eq('id', initial.id).select('id');
      if (error) throw error;
      if (!data?.length) throw new Error('Not deleted. A campaign that has been used cannot be deleted; pause it instead.');
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['promotions'] }); toast({ title: 'Campaign deleted' }); onClose(); },
    onError: (e) => toast({ variant: 'destructive', title: 'Could not delete', description: e.message }),
  });

  const randomCode = () => {
    const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    const bytes = crypto.getRandomValues(new Uint8Array(8));
    set('code', `NOIR-${Array.from(bytes, (b) => abc[b % abc.length]).join('')}`);
  };

  const input = 'w-full border border-slate-300 rounded-md px-3 py-2 text-sm outline-none focus:border-slate-500 bg-white disabled:bg-slate-50 disabled:text-slate-500';
  const label = 'block text-xs font-semibold text-slate-600 mb-1.5';
  const section = 'border border-slate-200 rounded-lg p-4 space-y-4 bg-white';
  const state = campaignState({ ...initial, ...payload() });
  const preview = offerSummary({ ...payload() }, productsById, categoriesById, variantsById);

  return (
    <div className="fixed inset-0 !mt-0 z-[70] flex justify-end bg-slate-900/40" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="w-full max-w-2xl h-full bg-slate-50 shadow-xl flex flex-col">
        <div className="px-5 py-4 bg-white border-b border-slate-200 flex items-start justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <p className="text-xs text-slate-500 flex items-center gap-2"><T.icon size={13} /> {T.label}{!isNew && <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${STATE[state].cls}`}>{STATE[state].label}</span>}</p>
            <h2 className="text-lg font-bold text-slate-900 truncate">{isNew ? 'New campaign' : initial.name}</h2>
            <p className="text-xs text-slate-500 mt-0.5">{preview}</p>
          </div>
          <button onClick={onClose} className="p-2 -mr-2 text-slate-500 hover:text-slate-900" aria-label="Close"><X size={18} /></button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {!isNew && (
            <div className="grid grid-cols-2 gap-3">
              <div className="bg-white border border-slate-200 rounded-lg p-3" title="Cancelled orders give their use back (release 12)"><p className="text-xs text-slate-500">Used</p><p className="font-mono text-lg text-slate-900">{usage?.uses || 0}{initial.usage_limit ? <span className="text-slate-400 text-sm"> / {initial.usage_limit}</span> : ''}</p></div>
              <div className="bg-white border border-slate-200 rounded-lg p-3"><p className="text-xs text-slate-500">Discount given</p><p className="font-mono text-lg text-slate-900">{money(usage?.amount)}</p></div>
            </div>
          )}

          {isNew && (
            <div className={section}>
              <p className="text-sm font-semibold text-slate-800">Type</p>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {Object.entries(TYPES).map(([k, t]) => (
                  <button key={k} type="button" onClick={() => setF((s) => ({ ...s, type: k, value: k === 'buy_x_get_y' && !s.value ? 100 : s.value, code: k === 'sale' ? '' : s.code }))}
                    className={`text-left border rounded-md p-3 ${f.type === k ? 'border-slate-900 ring-1 ring-slate-900 bg-slate-50' : 'border-slate-200 hover:border-slate-400'}`}>
                    <t.icon size={16} className="text-slate-600" />
                    <p className="text-sm font-medium text-slate-900 mt-1">{t.label}</p>
                  </button>
                ))}
              </div>
              <p className="text-xs text-slate-500">{T.help}</p>
            </div>
          )}

          <div className={section}>
            <div>
              <label className={label}>Name (customers see it in the cart and at checkout)</label>
              <input className={input} disabled={readOnly} value={f.name} maxLength={120} onChange={(e) => set('name', e.target.value)} placeholder="e.g. Mid-year sale" />
            </div>
            {hasNameKm && (
              <div>
                <label className={label}>Name in Khmer (optional; empty shows the English name)</label>
                <input className={input} disabled={readOnly} value={f.name_km || ''} maxLength={120} onChange={(e) => set('name_km', e.target.value)} />
              </div>
            )}
            <div className="grid sm:grid-cols-3 gap-3">
              <div>
                <label className={label}>Status</label>
                <select className={input} disabled={readOnly} value={f.status} onChange={(e) => set('status', e.target.value)}>
                  <option value="draft">Draft</option>
                  <option value="active">Active</option>
                  <option value="paused">Paused</option>
                </select>
              </div>
              <div>
                <label className={label}>Starts (optional)</label>
                <input type="datetime-local" className={input} disabled={readOnly} value={toLocalInput(f.starts_at)} onChange={(e) => set('starts_at', fromLocalInput(e.target.value))} />
              </div>
              <div>
                <label className={label}>Ends (optional)</label>
                <input type="datetime-local" className={input} disabled={readOnly} value={toLocalInput(f.ends_at)} onChange={(e) => set('ends_at', fromLocalInput(e.target.value))} />
              </div>
            </div>
            <p className="text-xs text-slate-500">Active campaigns run between the start and end. Leave them empty to run until you pause it.</p>
          </div>

          <div className={section}>
            <p className="text-sm font-semibold text-slate-800">Offer</p>

            {hasDiscount && (
              <div className="grid sm:grid-cols-3 gap-3">
                <div>
                  <label className={label}>Discount</label>
                  <div className="flex">
                    <input type="number" min="0" step="0.01" className={`${input} rounded-r-none`} disabled={readOnly} value={f.value} onChange={(e) => set('value', e.target.value)} />
                    <select className="border border-l-0 border-slate-300 rounded-r-md px-2 text-sm bg-slate-50" disabled={readOnly} value={f.value_type} onChange={(e) => set('value_type', e.target.value)}>
                      <option value="percent">%</option>
                      <option value="fixed">$</option>
                    </select>
                  </div>
                  <p className="text-[11px] text-slate-500 mt-1">{f.type === 'sale' ? (f.value_type === 'fixed' ? 'Off each item\'s price.' : 'Off each item\'s regular price.') : f.value_type === 'fixed' ? 'Off the qualifying items in total.' : 'Off the qualifying items.'}</p>
                </div>
                {f.type === 'order_discount' && f.value_type === 'percent' && (
                  <div>
                    <label className={label}>Maximum discount ($, optional)</label>
                    <input type="number" min="0" step="0.01" className={input} disabled={readOnly} value={f.max_discount} onChange={(e) => set('max_discount', e.target.value)} />
                  </div>
                )}
                {f.type === 'volume' && (
                  <div>
                    <label className={label}>When buying at least</label>
                    <input type="number" min="2" step="1" className={input} disabled={readOnly} value={f.min_qty} onChange={(e) => set('min_qty', e.target.value)} placeholder="3" />
                    <p className="text-[11px] text-slate-500 mt-1">items from the chosen products.</p>
                  </div>
                )}
              </div>
            )}

            {f.type === 'buy_x_get_y' && (
              <div className="grid grid-cols-3 gap-3">
                <div><label className={label}>Buy</label><input type="number" min="1" className={input} disabled={readOnly} value={f.buy_qty} onChange={(e) => set('buy_qty', e.target.value)} /></div>
                <div><label className={label}>Get</label><input type="number" min="1" className={input} disabled={readOnly} value={f.get_qty} onChange={(e) => set('get_qty', e.target.value)} /></div>
                <div><label className={label}>% off the "get" items</label><input type="number" min="1" max="100" className={input} disabled={readOnly} value={f.value} onChange={(e) => set('value', e.target.value)} /><p className="text-[11px] text-slate-500 mt-1">100 = free</p></div>
              </div>
            )}

            {f.type === 'gift' && (
              <div>
                <label className={label}>Gift product</label>
                <select className={input} disabled={readOnly} value={f.gift_variant_id} onChange={(e) => set('gift_variant_id', e.target.value)}>
                  <option value="">Choose…</option>
                  {Object.values(variantsById).sort((a, b) => a.label.localeCompare(b.label)).map((v) => (
                    <option key={v.id} value={v.id}>{v.label} ({v.sku})</option>
                  ))}
                </select>
                <p className="text-[11px] text-slate-500 mt-1">One is added free to qualifying orders and taken from stock. When it is out of stock, orders simply get no gift.</p>
              </div>
            )}

            {f.type === 'free_shipping' && (
              <div>
                <label className={label}>Where</label>
                <select className={input} disabled={readOnly} value={f.shipping_zone} onChange={(e) => set('shipping_zone', e.target.value)}>
                  <option value="all">Everywhere</option>
                  <option value="phnom_penh">Phnom Penh only</option>
                  <option value="provinces">Provinces only (outside Phnom Penh)</option>
                </select>
              </div>
            )}

            {['order_discount', 'gift', 'free_shipping'].includes(f.type) && (
              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label className={label}>Minimum spend ($, optional)</label>
                  <input type="number" min="0" step="0.01" className={input} disabled={readOnly} value={f.min_spend} onChange={(e) => set('min_spend', e.target.value)} />
                  <p className="text-[11px] text-slate-500 mt-1">{f.type === 'order_discount' ? 'Cart total after sale prices.' : 'Cart total after sale prices and order discounts.'}</p>
                </div>
                {f.type === 'gift' && (
                  <div>
                    <label className={label}>Minimum items (optional)</label>
                    <input type="number" min="0" step="1" className={input} disabled={readOnly} value={f.min_qty} onChange={(e) => set('min_qty', e.target.value)} />
                    <p className="text-[11px] text-slate-500 mt-1">from the products below.</p>
                  </div>
                )}
              </div>
            )}

            {hasScope && (
              <ScopePicker f={f} set={set} readOnly={readOnly} catalog={catalog} categoriesById={categoriesById}
                verb={f.type === 'gift' ? 'Counts toward the minimum' : f.type === 'buy_x_get_y' ? 'Applies to' : 'Applies to'} />
            )}
          </div>

          {hasCode && (
            <div className={section}>
              <p className="text-sm font-semibold text-slate-800 flex items-center gap-2"><Ticket size={15} /> Promo code and limits</p>
              <div>
                <label className={label}>Promo code (optional)</label>
                <div className="flex gap-2">
                  <input className={`${input} font-mono uppercase placeholder:normal-case placeholder:font-sans`} disabled={readOnly} value={f.code} maxLength={32} onChange={(e) => set('code', e.target.value.toUpperCase().replace(/\s/g, ''))} placeholder="Leave empty to apply automatically" />
                  {!readOnly && <button type="button" onClick={randomCode} className="px-3 border border-slate-300 rounded-md text-slate-600 hover:bg-slate-50" title="Generate a code"><Shuffle size={15} /></button>}
                  {f.code && <button type="button" onClick={() => navigator.clipboard?.writeText(f.code)} className="px-3 border border-slate-300 rounded-md text-slate-600 hover:bg-slate-50" title="Copy"><Copy size={15} /></button>}
                </div>
                <p className="text-[11px] text-slate-500 mt-1">{f.code ? 'Only customers who type this code at checkout get it.' : 'Without a code, every qualifying cart gets it automatically.'}</p>
              </div>
              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label className={label}>Total uses (optional)</label>
                  <input type="number" min="1" className={input} disabled={readOnly} value={f.usage_limit} onChange={(e) => set('usage_limit', e.target.value)} placeholder="Unlimited" />
                </div>
                <div>
                  <label className={label}>Uses per customer (optional)</label>
                  <input type="number" min="1" className={input} disabled={readOnly} value={f.per_customer_limit} onChange={(e) => set('per_customer_limit', e.target.value)} placeholder="Unlimited" />
                </div>
              </div>
              <label className="flex items-start gap-2 text-sm text-slate-700">
                <input type="checkbox" className="mt-0.5" disabled={readOnly} checked={!!f.first_order_only} onChange={(e) => set('first_order_only', e.target.checked)} />
                <span>First order only<span className="block text-xs text-slate-500">For customers who have never ordered.</span></span>
              </label>
              {(f.per_customer_limit || f.first_order_only) && (
                <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded p-2">Customers must be signed in to use it, so the limit can be checked.</p>
              )}
            </div>
          )}

          <div className={section}>
            <label className="flex items-start gap-2 text-sm text-slate-800 font-semibold">
              <input type="checkbox" className="mt-1" disabled={readOnly} checked={!!f.announce} onChange={(e) => set('announce', e.target.checked)} />
              <span className="flex items-center gap-2"><Megaphone size={15} /> Announce it in the bar at the top of the store</span>
            </label>
            {f.announce && (
              <>
                <div>
                  <label className={label}>Text (English)</label>
                  <input className={input} disabled={readOnly} maxLength={200} value={f.announce_text} onChange={(e) => set('announce_text', e.target.value)} placeholder={f.code ? `Use code ${f.code} for ${f.type === 'free_shipping' ? 'free shipping' : 'a discount'}` : 'Mid-year sale: 20% off skincare'} />
                </div>
                <div>
                  <label className={label}>Text (Khmer, optional)</label>
                  <input className={input} disabled={readOnly} maxLength={200} value={f.announce_text_km} onChange={(e) => set('announce_text_km', e.target.value)} />
                </div>
              </>
            )}
            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <label className={label}>Link (optional)</label>
                <input className={input} disabled={readOnly} maxLength={300} value={f.announce_link} onChange={(e) => set('announce_link', e.target.value)} placeholder="/shop" />
              </div>
              <div className="space-y-2 pt-5">
                <label className="flex items-center gap-2 text-sm text-slate-700">
                  <input type="checkbox" disabled={readOnly} checked={!!f.show_countdown} onChange={(e) => set('show_countdown', e.target.checked)} /> Show a countdown to the end
                </label>
                <label className="flex items-center gap-2 text-sm text-slate-700">
                  <input type="checkbox" disabled={readOnly} checked={!!f.home_banner} onChange={(e) => set('home_banner', e.target.checked)} /> Feature on the homepage banner
                </label>
              </div>
            </div>
            {f.home_banner && <p className="text-xs text-slate-500">The homepage promo banner's button goes to the link above and shows the countdown. Its image and heading stay under Storefront Content.</p>}
          </div>

          {problems.length > 0 && canManage && (
            <ul className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-md p-3 space-y-1">
              {problems.map((p) => <li key={p}>• {p}</li>)}
            </ul>
          )}
        </div>

        {canManage && (
          <div className="px-5 py-3 bg-white border-t border-slate-200 flex flex-wrap items-center gap-2 justify-between shrink-0">
            <div>
              {!isNew && !used && (
                <button onClick={() => setConfirmDelete(true)} className="inline-flex items-center gap-1.5 px-3 py-2 text-sm text-rose-600 hover:bg-rose-50 rounded-md"><Trash2 size={15} /> Delete</button>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              {!isNew && initial.status === 'active' && (
                <button onClick={() => save.mutate({ status: 'paused' })} disabled={save.isPending || problems.length > 0} className="px-4 py-2 border border-slate-300 rounded-md text-sm hover:bg-slate-50 disabled:opacity-50">Pause</button>
              )}
              {f.status !== 'active' && (
                <button onClick={() => save.mutate({ status: 'active' })} disabled={save.isPending || problems.length > 0} className="px-4 py-2 border border-slate-300 rounded-md text-sm hover:bg-slate-50 disabled:opacity-50">Save and activate</button>
              )}
              <button onClick={() => save.mutate({})} disabled={save.isPending || problems.length > 0} className="px-5 py-2 bg-slate-900 text-white rounded-md text-sm font-medium hover:bg-slate-800 disabled:opacity-50">
                {save.isPending ? 'Saving…' : 'Save'}
              </button>
            </div>
          </div>
        )}
      </div>

      {confirmDelete && (
        <div className="fixed inset-0 !mt-0 z-[80] flex items-center justify-center bg-slate-900/50 p-4">
          <div className="bg-white rounded-lg shadow-xl max-w-sm w-full p-5 space-y-4">
            <p className="font-semibold text-slate-900">Delete "{initial.name}"?</p>
            <p className="text-sm text-slate-600">It has not been used yet, so nothing else changes.</p>
            <div className="flex justify-end gap-2">
              <button onClick={() => setConfirmDelete(false)} className="px-4 py-2 border border-slate-300 rounded-md text-sm">Cancel</button>
              <button onClick={() => remove.mutate()} disabled={remove.isPending} className="px-4 py-2 bg-rose-600 text-white rounded-md text-sm disabled:opacity-50">Delete</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function ScopePicker({ f, set, readOnly, catalog, categoriesById, verb }) {
  const [q, setQ] = useState('');
  const list = f.applies_to === 'products'
    ? catalog.products.map((p) => ({ id: p.id, label: p.name, sub: categoryName(categoriesById[p.category_id]) }))
    : catalog.categories.map((c) => ({ id: c.id, label: categoryName(c), sub: c.parent_id ? `in ${categoryName(categoriesById[c.parent_id]) || '…'}` : null }));
  const key = f.applies_to === 'products' ? 'product_ids' : 'category_ids';
  const chosen = f[key] || [];
  const shown = list.filter((x) => !q || `${x.label} ${x.sub || ''}`.toLowerCase().includes(q.toLowerCase()));
  const toggle = (id) => set(key, chosen.includes(id) ? chosen.filter((x) => x !== id) : [...chosen, id]);

  return (
    <div className="space-y-2">
      <label className="block text-xs font-semibold text-slate-600">{verb}</label>
      <div className="flex flex-wrap gap-1">
        {[['all', 'Everything'], ['categories', 'Categories'], ['products', 'Products']].map(([k, l]) => (
          <button key={k} type="button" disabled={readOnly} onClick={() => set('applies_to', k)}
            className={`px-3 py-1.5 rounded-md text-sm border ${f.applies_to === k ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'}`}>{l}</button>
        ))}
      </div>
      {f.applies_to !== 'all' && (
        <div className="border border-slate-200 rounded-md">
          <div className="p-2 border-b border-slate-100 flex items-center gap-2">
            <Search size={14} className="text-slate-400" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Search ${f.applies_to}`} className="flex-1 text-sm outline-none" />
            <span className="text-xs text-slate-500">{chosen.length} chosen</span>
          </div>
          <div className="max-h-52 overflow-y-auto divide-y divide-slate-50">
            {shown.length === 0 ? <p className="p-3 text-sm text-slate-500">Nothing found.</p> : shown.map((x) => (
              <label key={x.id} className="flex items-center gap-2 px-3 py-2 text-sm hover:bg-slate-50 cursor-pointer">
                <input type="checkbox" disabled={readOnly} checked={chosen.includes(x.id)} onChange={() => toggle(x.id)} />
                <span className="text-slate-800">{x.label}</span>
                {x.sub && <span className="text-xs text-slate-400">{x.sub}</span>}
              </label>
            ))}
          </div>
          {f.applies_to === 'categories' && <p className="px-3 py-2 text-[11px] text-slate-500 border-t border-slate-100">Sub-categories are included.</p>}
        </div>
      )}
    </div>
  );
}

// @ts-nocheck
import React, { useState } from "react";
import { Link } from "react-router-dom";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { AlertTriangle, ArrowRightLeft, ArrowUpRight, Boxes, DollarSign, Package, RefreshCcw, ShoppingBag, TrendingUp, XOctagon } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useAdminAccess } from "@/lib/useAdminAccess";
import NeedsAttention, { useAttention } from "@/components/admin/NeedsAttention";

const formatPrice = (val) => `$${Number(val || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const formatCount = (val) => Number(val || 0).toLocaleString();
const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };

const RANGES = [
  { id: 'today', label: 'Today', heading: 'Today' },
  { id: '7d', label: '7 days', heading: 'Last 7 days' },
  { id: '30d', label: '30 days', heading: 'Last 30 days' },
  { id: 'mtd', label: 'This month', heading: 'This month' },
  { id: 'ytd', label: 'This year', heading: 'This year' },
  { id: 'all', label: 'All time', heading: 'All time' },
];

const startOfDay = (d) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };

// Local-day boundaries for each range; "all" has no bounds
const rangeBounds = (id, now = new Date()) => {
  if (id === 'all') return { start: null, end: null };
  const start = startOfDay(now);
  const end = new Date(now); end.setHours(23, 59, 59, 999);
  if (id === '7d') start.setDate(start.getDate() - 6);
  if (id === '30d') start.setDate(start.getDate() - 29);
  if (id === 'mtd') start.setDate(1);
  if (id === 'ytd') start.setMonth(0, 1);
  return { start, end };
};

const fetchKpis = async (rangeId) => {
  const { start, end } = rangeBounds(rangeId);
  const { data, error } = await supabase.rpc('get_dashboard_kpis', {
    p_start_date: start ? start.toISOString() : null,
    p_end_date: end ? end.toISOString() : null,
  });
  if (error) throw error;
  return data || {};
};

// The database function nests the stock numbers under "inventory" and names the
// chart value "total_sales": read those, with the flat names as a fallback
const readKpis = (raw) => {
  const r = raw || {};
  const inv = r.inventory || {};
  return {
    netSales: num(r.netSales),
    orders: num(r.totalOrders ?? r.orderCount),
    aov: num(r.aov),
    refunds: num(r.totalRefunds ?? r.refundTotal),
    products: num(r.activeProducts ?? r.totalProducts),
    inventoryValue: num(inv.totalInventoryValue ?? inv.inventoryCostValue ?? r.inventoryValue),
    unitsOnHand: num(inv.totalOnHand),
    lowStock: num(inv.lowStockCount ?? inv.lowStockVariants ?? r.lowStock),
    outOfStock: num(inv.outOfStockCount ?? r.outOfStock),
    chart: (r.salesChart || []).map((d) => ({
      date: String(d.date || '').slice(0, 10),
      sales: num(d.total_sales ?? d.sales),
      orders: num(d.order_count ?? d.orders),
    })).filter((d) => d.date),
    recent: r.recentOrders || [],
  };
};

const dateKey = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const parseKey = (k) => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d || 1); };

// One bar per day (or per month past 62 days), with empty days filled in
const buildSeries = (rows, rangeId, now = new Date()) => {
  let { start, end } = rangeBounds(rangeId, now);
  if (!start) {
    if (!rows.length) return { unit: 'day', points: [] };
    start = parseKey(rows.reduce((min, r) => (r.date < min ? r.date : min), rows[0].date));
    end = new Date(now);
  }
  const days = Math.round((startOfDay(end) - startOfDay(start)) / 86400000) + 1;
  const unit = days > 62 ? 'month' : 'day';
  const keyOf = (k) => (unit === 'month' ? k.slice(0, 7) : k);

  const points = [];
  const cursor = unit === 'month' ? new Date(start.getFullYear(), start.getMonth(), 1) : startOfDay(start);
  while (cursor <= end) {
    points.push({ key: keyOf(dateKey(cursor)), date: new Date(cursor), sales: 0, orders: 0 });
    if (unit === 'month') cursor.setMonth(cursor.getMonth() + 1); else cursor.setDate(cursor.getDate() + 1);
  }
  if (!points.length) return { unit, points };
  const index = new Map(points.map((p, i) => [p.key, i]));
  for (const r of rows) {
    const k = keyOf(r.date);
    // A sale just outside the first or last bucket (time-zone edge) joins the nearest one
    const i = index.has(k) ? index.get(k) : (k < points[0].key ? 0 : points.length - 1);
    points[i].sales += r.sales;
    points[i].orders += r.orders;
  }
  return { unit, points };
};

const niceCeil = (v) => {
  if (v <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(v));
  const f = v / p;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * p;
};
const tickLabel = (v) => (v >= 10000 ? `$${(v / 1000).toLocaleString(undefined, { maximumFractionDigits: 1 })}K` : `$${v.toLocaleString(undefined, { maximumFractionDigits: 2 })}`);

const errorText = (e) => {
  if (!e) return '';
  if (e.code === '42501' || /RBAC|dashboard:read/i.test(e.message || '')) return "Your role can't view the dashboard numbers. Ask a Super Admin to give your role the dashboard read permission.";
  if (e.code === 'PGRST202') return 'The dashboard function (get_dashboard_kpis) is missing from the database.';
  return `Couldn't load the dashboard: ${e.message || 'unknown error'}`;
};

const Placeholder = ({ dark }) => <span className={`inline-block h-8 w-24 rounded animate-pulse ${dark ? 'bg-white/15' : 'bg-slate-100'}`} aria-hidden="true" />;

const KpiCard = ({ label, value, sub, icon: Icon, tone = 'plain', to, loading }) => {
  const tones = {
    plain: 'bg-white border-slate-200',
    dark: 'bg-slate-900 border-slate-900 text-white',
    warn: 'bg-amber-50/60 border-amber-300',
    alert: 'bg-rose-50/60 border-rose-300',
  };
  const dark = tone === 'dark';
  const body = (
    <>
      <div className="flex items-start justify-between gap-3 mb-3 sm:mb-4">
        <span className={`text-xs font-semibold ${dark ? 'text-slate-300' : 'text-slate-500'}`}>{label}</span>
        <span className={`w-8 h-8 sm:w-9 sm:h-9 shrink-0 rounded-full flex items-center justify-center border ${dark ? 'bg-white/10 border-white/15 text-white' : 'bg-slate-50 border-slate-200 text-slate-600'}`}>
          <Icon size={16} aria-hidden="true" />
        </span>
      </div>
      <div className={`text-xl sm:text-3xl font-bold tracking-tight break-words ${dark ? 'text-white' : 'text-slate-900'}`}>
        {loading ? <Placeholder dark={dark} /> : value}
      </div>
      <p className={`text-xs mt-1 leading-snug ${dark ? 'text-slate-300' : 'text-slate-500'}`}>{sub}</p>
      {to && <span className={`mt-2 inline-flex items-center gap-1 text-xs font-semibold ${dark ? 'text-white' : 'text-slate-900'}`}>Open <ArrowUpRight size={12} aria-hidden="true" /></span>}
    </>
  );
  const cls = `p-4 sm:p-6 border rounded-xl shadow-sm flex flex-col ${tones[tone]}`;
  return to
    ? <Link to={to} className={`${cls} hover:border-slate-400 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 focus-visible:ring-offset-2`}>{body}</Link>
    : <div className={cls}>{body}</div>;
};

function SalesChart({ series, loading, subtitle }) {
  const [showTable, setShowTable] = useState(false);
  const { points, unit } = series;
  const total = points.reduce((s, p) => s + p.sales, 0);
  const orders = points.reduce((s, p) => s + p.orders, 0);
  const top = niceCeil(Math.max(0, ...points.map((p) => p.sales)));
  const label = (d) => (unit === 'month'
    ? d.toLocaleDateString(undefined, { month: 'short', year: 'numeric' })
    : d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' }));
  const shortLabel = (d) => (unit === 'month'
    ? d.toLocaleDateString(undefined, { month: 'short', year: '2-digit' })
    : d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }));
  const xTicks = points.length <= 2 ? points.map((_, i) => i) : [0, Math.floor((points.length - 1) / 2), points.length - 1];

  return (
    <section className="bg-white border border-slate-200 rounded-xl shadow-sm flex flex-col" aria-labelledby="sales-chart-title">
      <div className="px-4 sm:px-6 py-4 border-b border-slate-100 flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 id="sales-chart-title" className="text-sm font-bold text-slate-900">Sales by {unit}</h2>
          <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>
        </div>
        {!loading && points.length > 0 && (
          <p className="text-xs text-slate-500 text-right">
            <span className="block text-base font-bold text-slate-900">{formatPrice(total)}</span>
            {formatCount(orders)} paid {orders === 1 ? 'order' : 'orders'}
          </p>
        )}
      </div>

      <div className="px-4 sm:px-6 pt-10 pb-4 flex-1">
        {loading ? (
          <div className="h-[220px] rounded-lg bg-slate-50 animate-pulse" aria-hidden="true" />
        ) : total <= 0 ? (
          <div className="h-[220px] flex items-center justify-center text-sm text-slate-500 text-center px-4">No paid orders in this period yet.</div>
        ) : (
          <div className="flex gap-2">
            {/* Y axis */}
            <div className="relative w-12 shrink-0 h-[220px] text-[10px] text-slate-500 tabular-nums" aria-hidden="true">
              {[1, 0.5, 0].map((f) => (
                <span key={f} className="absolute right-0 -translate-y-1/2" style={{ top: `${(1 - f) * 100}%` }}>{tickLabel(top * f)}</span>
              ))}
            </div>
            <div className="flex-1 min-w-0">
              <div className="relative h-[220px]">
                {[0, 0.5, 1].map((f) => (
                  <div key={f} className="absolute inset-x-0 border-t border-slate-100" style={{ top: `${f * 100}%` }} aria-hidden="true" />
                ))}
                <div className="absolute inset-0 flex items-stretch" role="list" aria-label={`Sales by ${unit}`}>
                  {points.map((p, i) => {
                    const pct = (p.sales / top) * 100;
                    const align = i < points.length / 3 ? 'left-0' : i > (points.length * 2) / 3 ? 'right-0' : 'left-1/2 -translate-x-1/2';
                    const text = `${label(p.date)}: ${formatPrice(p.sales)}, ${p.orders} ${p.orders === 1 ? 'order' : 'orders'}`;
                    return (
                      <div
                        key={p.key}
                        role="listitem"
                        tabIndex={0}
                        aria-label={text}
                        className="group relative flex-1 min-w-0 h-full flex items-end justify-center px-[1px] outline-none cursor-default"
                      >
                        {p.sales > 0 && (
                          <div
                            className="w-full max-w-[24px] rounded-t bg-slate-800 group-hover:bg-slate-600 group-focus-visible:bg-slate-600 transition-colors"
                            style={{ height: `${Math.max(pct, 1.5)}%` }}
                          />
                        )}
                        <div className="absolute inset-x-0 bottom-0 h-full rounded group-focus-visible:ring-2 group-focus-visible:ring-slate-900" aria-hidden="true" />
                        <div
                          className={`absolute ${align} z-10 mb-2 opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 transition-opacity pointer-events-none bg-slate-900 text-white rounded-md px-2.5 py-1.5 shadow-lg whitespace-nowrap`}
                          style={{ bottom: `${Math.max(pct, 0)}%` }}
                          aria-hidden="true"
                        >
                          <span className="block text-xs font-bold">{formatPrice(p.sales)}</span>
                          <span className="block text-[10px] text-slate-300">{label(p.date)} · {p.orders} {p.orders === 1 ? 'order' : 'orders'}</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
              {/* X axis */}
              <div className="relative h-5 mt-1.5 text-[10px] text-slate-500" aria-hidden="true">
                {xTicks.map((i) => (
                  <span
                    key={i}
                    className={`absolute whitespace-nowrap ${i === 0 ? 'left-0' : i === points.length - 1 ? 'right-0' : '-translate-x-1/2'}`}
                    style={i === 0 || i === points.length - 1 ? undefined : { left: `${((i + 0.5) / points.length) * 100}%` }}
                  >
                    {shortLabel(points[i].date)}
                  </span>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>

      {!loading && total > 0 && (
        <div className="px-4 sm:px-6 pb-4">
          <button
            type="button"
            onClick={() => setShowTable((v) => !v)}
            aria-expanded={showTable}
            className="text-xs font-semibold text-slate-700 underline underline-offset-2 hover:text-slate-900"
          >
            {showTable ? 'Hide table' : 'Show as table'}
          </button>
          {showTable && (
            <div className="mt-3 max-h-64 overflow-y-auto border border-slate-100 rounded-lg">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 text-slate-500 sticky top-0">
                  <tr><th className="text-left font-semibold px-3 py-2">{unit === 'month' ? 'Month' : 'Day'}</th><th className="text-right font-semibold px-3 py-2">Orders</th><th className="text-right font-semibold px-3 py-2">Sales</th></tr>
                </thead>
                <tbody className="divide-y divide-slate-100 tabular-nums">
                  {points.map((p) => (
                    <tr key={p.key}><td className="px-3 py-1.5 text-slate-700">{label(p.date)}</td><td className="px-3 py-1.5 text-right text-slate-700">{p.orders}</td><td className="px-3 py-1.5 text-right font-semibold text-slate-900">{formatPrice(p.sales)}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

const payTone = (s) => {
  const v = String(s || '').toLowerCase();
  if (v === 'paid') return 'bg-emerald-50 text-emerald-700 border-emerald-200';
  if (v.includes('refund')) return 'bg-slate-100 text-slate-700 border-slate-300';
  if (v === 'failed') return 'bg-rose-50 text-rose-700 border-rose-200';
  return 'bg-amber-50 text-amber-800 border-amber-200';
};
const shipTone = (s) => (s === 'Delivered' ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
  : s === 'Failed Delivery' ? 'bg-rose-50 text-rose-700 border-rose-200'
  : 'bg-slate-50 text-slate-600 border-slate-200');

function RecentOrders({ orders, loading, detailed }) {
  return (
    <section className="bg-white border border-slate-200 rounded-xl shadow-sm flex flex-col" aria-labelledby="recent-orders-title">
      <div className="px-4 sm:px-6 py-4 border-b border-slate-100 flex items-center justify-between gap-2">
        <div>
          <h2 id="recent-orders-title" className="text-sm font-bold text-slate-900">Latest orders</h2>
          <p className="text-xs text-slate-500 mt-0.5">Website orders, newest first</p>
        </div>
        <Link to="/orders" className="text-xs font-semibold text-slate-900 hover:underline underline-offset-2 flex items-center gap-1">
          All orders <ArrowUpRight size={14} aria-hidden="true" />
        </Link>
      </div>
      <ul className="divide-y divide-slate-100 flex-1">
        {loading ? (
          [0, 1, 2].map((i) => <li key={i} className="px-4 sm:px-6 py-4"><div className="h-9 rounded bg-slate-50 animate-pulse" aria-hidden="true" /></li>)
        ) : orders.length === 0 ? (
          <li className="px-6 py-10 text-sm text-slate-500 text-center">No orders yet.</li>
        ) : (
          orders.map((o) => {
            const name = o.shipping_address?.name || o.customer_name;
            const ref = o.invoice_number || `#${String(o.id).slice(0, 8).toUpperCase()}`;
            const when = new Date(o.created_at).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
            return (
              <li key={o.id}>
                <Link to="/orders" className="px-4 sm:px-6 py-3.5 flex items-center justify-between gap-3 hover:bg-slate-50 transition-colors focus:outline-none focus-visible:bg-slate-50">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900 truncate">{detailed ? (name || 'Guest') : ref}</p>
                    <p className="text-[11px] text-slate-500 mt-0.5 truncate">{detailed ? `${ref} · ` : ''}{when}</p>
                  </div>
                  <div className="flex flex-col items-end gap-1 shrink-0">
                    <span className="text-sm font-bold text-slate-900">{formatPrice(o.grand_total)}</span>
                    <span className="flex gap-1">
                      <span className={`px-1.5 py-0.5 rounded border text-[10px] font-semibold ${payTone(o.payment_status)}`}>{o.payment_status || 'Unpaid'}</span>
                      {detailed && <span className={`px-1.5 py-0.5 rounded border text-[10px] font-semibold ${shipTone(o.fulfilment_status)}`}>{o.fulfilment_status || 'Unconfirmed'}</span>}
                    </span>
                  </div>
                </Link>
              </li>
            );
          })
        )}
      </ul>
    </section>
  );
}

export default function AdminDashboard() {
  const { hasPermission } = useAdminAccess();
  const canSeeOrders = hasPermission('orders', 'read');
  const canManageB2B = hasPermission('b2b', 'manage');
  const [rangeId, setRangeId] = useState('today');
  const range = RANGES.find((r) => r.id === rangeId) || RANGES[0];
  // A single day makes a poor trend: "Today" charts the last 7 days
  const chartRangeId = rangeId === 'today' ? '7d' : rangeId;

  const kpiQuery = useQuery({
    queryKey: ['admin-dashboard-kpis', rangeId],
    queryFn: () => fetchKpis(rangeId),
    placeholderData: keepPreviousData,
    staleTime: 2 * 60 * 1000,
  });
  const chartQuery = useQuery({
    queryKey: ['admin-dashboard-kpis', chartRangeId],
    queryFn: () => fetchKpis(chartRangeId),
    placeholderData: keepPreviousData,
    staleTime: 2 * 60 * 1000,
  });
  // The dashboard function's order list has no names or delivery status: read them
  // from orders when this role may, else fall back to the function's list
  const recentQuery = useQuery({
    queryKey: ['admin-dashboard-recent'],
    enabled: canSeeOrders,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('orders')
        .select('id, created_at, grand_total, payment_status, fulfilment_status, invoice_number, shipping_address')
        .order('created_at', { ascending: false })
        .limit(8);
      if (error) throw error;
      return data || [];
    },
    staleTime: 60 * 1000,
  });

  const attentionQuery = useAttention({ orders: canSeeOrders, b2b: canManageB2B });

  const kpis = readKpis(kpiQuery.data);
  const loading = kpiQuery.isPending;
  const failed = kpiQuery.isError && !kpiQuery.data;
  const series = buildSeries(readKpis(chartQuery.data).chart, chartRangeId);
  const detailedRecent = canSeeOrders && !!recentQuery.data;
  const recent = detailedRecent ? recentQuery.data : kpis.recent.slice(0, 8);
  const refreshing = kpiQuery.isFetching || chartQuery.isFetching || recentQuery.isFetching || attentionQuery.isFetching;
  const refresh = () => {
    kpiQuery.refetch(); chartQuery.refetch();
    if (canSeeOrders) recentQuery.refetch();
    if (canSeeOrders || canManageB2B) attentionQuery.refetch();
  };
  const updatedAt = kpiQuery.dataUpdatedAt ? new Date(kpiQuery.dataUpdatedAt).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' }) : '';
  const show = (v) => (failed ? '—' : v);

  return (
    <div className="space-y-6 sm:space-y-8 max-w-[1600px] mx-auto" aria-busy={loading}>
      <header className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">Dashboard</h1>
          <p className="text-sm text-slate-500 mt-1">Sales and stock at a glance{updatedAt && !failed ? ` · updated ${updatedAt}` : ''}</p>
        </div>
        <div className="flex items-start sm:items-center gap-2 min-w-0">
          <div role="group" aria-label="Date range" className="flex-1 sm:flex-none grid grid-cols-3 sm:flex gap-1 p-1 bg-white border border-slate-200 rounded-lg shadow-sm">
            {RANGES.map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => setRangeId(r.id)}
                aria-pressed={rangeId === r.id}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap transition-colors ${rangeId === r.id ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'}`}
              >
                {r.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={refresh}
            aria-label="Refresh numbers"
            title="Refresh numbers"
            className="p-2.5 shrink-0 bg-white border border-slate-200 rounded-lg shadow-sm text-slate-600 hover:bg-slate-100 transition-colors"
          >
            <RefreshCcw size={15} className={refreshing ? 'animate-spin' : ''} aria-hidden="true" />
          </button>
        </div>
      </header>

      {failed && (
        <div role="alert" className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-xl border border-rose-200 bg-rose-50 text-sm text-rose-800">
          <span className="flex items-start gap-2"><AlertTriangle size={16} className="mt-0.5 shrink-0" aria-hidden="true" />{errorText(kpiQuery.error)}</span>
          <button type="button" onClick={refresh} className="self-start sm:self-auto px-3 py-1.5 rounded-md bg-white border border-rose-200 font-semibold hover:bg-rose-100">Try again</button>
        </div>
      )}

      <NeedsAttention query={attentionQuery} orders={canSeeOrders} b2b={canManageB2B} />

      <section aria-labelledby="sales-title">
        <h2 id="sales-title" className="text-sm font-bold text-slate-900 mb-3">Sales <span className="font-normal text-slate-500">· {range.heading}</span></h2>
        <div className="grid grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
          <KpiCard tone="dark" label="Net sales" value={show(formatPrice(kpis.netSales))} sub="Paid orders minus refunds" icon={TrendingUp} loading={loading} />
          <KpiCard label="Orders" value={show(formatCount(kpis.orders))} sub="Paid or refunded orders" icon={ShoppingBag} loading={loading} />
          <KpiCard label="Average order" value={show(formatPrice(kpis.aov))} sub="Per paid order, before refunds" icon={DollarSign} loading={loading} />
          <KpiCard label="Refunds" value={show(formatPrice(kpis.refunds))} sub="Refunded on returns" icon={ArrowRightLeft} loading={loading} />
        </div>
      </section>

      <section aria-labelledby="stock-title">
        <h2 id="stock-title" className="text-sm font-bold text-slate-900 mb-3">Website stock <span className="font-normal text-slate-500">· right now</span></h2>
        <div className="grid grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
          <KpiCard
            label="Stock value"
            value={show(formatPrice(kpis.inventoryValue))}
            sub={kpis.unitsOnHand > 0 && kpis.inventoryValue <= 0 ? `${formatCount(kpis.unitsOnHand)} units, but no unit costs are set` : `${formatCount(kpis.unitsOnHand)} units at unit cost`}
            icon={Boxes}
            loading={loading}
          />
          <KpiCard label="Products" value={show(formatCount(kpis.products))} sub="Not archived" icon={Package} to="/products" loading={loading} />
          <KpiCard
            label="Low stock"
            value={show(formatCount(kpis.lowStock))}
            sub="Variants with 1 to 5 left"
            icon={AlertTriangle}
            tone={!failed && kpis.lowStock > 0 ? 'warn' : 'plain'}
            to="/products/inventory"
            loading={loading}
          />
          <KpiCard
            label="Out of stock"
            value={show(formatCount(kpis.outOfStock))}
            sub="Variants with none left"
            icon={XOctagon}
            tone={!failed && kpis.outOfStock > 0 ? 'alert' : 'plain'}
            to="/products/inventory"
            loading={loading}
          />
        </div>
      </section>

      <div className="grid lg:grid-cols-[1.5fr_1fr] gap-4 sm:gap-6 items-start">
        <SalesChart
          series={series}
          loading={chartQuery.isPending}
          subtitle={rangeId === 'today' ? 'Paid website orders, last 7 days' : `Paid website orders, ${range.heading.toLowerCase()}`}
        />
        <RecentOrders orders={recent} loading={canSeeOrders && !recentQuery.isError ? recentQuery.isPending : kpiQuery.isPending} detailed={detailedRecent} />
      </div>
    </div>
  );
}

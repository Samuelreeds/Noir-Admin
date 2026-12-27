// @ts-nocheck
import React, { useState } from 'react';
import { Download, Calendar, RefreshCcw, FileSpreadsheet, Package, Users, ShoppingCart, DollarSign, ArrowRightLeft, Target, Briefcase, CheckCircle2, Info } from 'lucide-react';
import { supabase } from '@/lib/supabase';

const EXPORT_TYPES = [
  { id: 'orders', title: 'Orders Export', icon: ShoppingCart, desc: 'Full order history including fulfilment status, couriers, and tracking info.', rpc: 'export_orders', needsDate: true },
  { id: 'payments', title: 'Payments Export', icon: DollarSign, desc: 'Verified payments, transaction references, and paid timestamps.', rpc: 'export_payments', needsDate: true },
  { id: 'stock', title: 'Current Stock Balances', icon: Package, desc: 'Real-time global snapshot of On-Hand, Reserved, and Available variants.', rpc: 'export_stock', needsDate: false },
  { id: 'ledger', title: 'Inventory Ledger', icon: FileSpreadsheet, desc: 'Immutable movement history including receipts, transfers, and adjustments.', rpc: 'export_inventory_ledger', needsDate: true },
  { id: 'returns', title: 'Returns & Credit Notes', icon: ArrowRightLeft, desc: 'Processed returns, conditions, restock locations, and financial credit notes.', rpc: 'export_returns', needsDate: true },
  { id: 'customers', title: 'Customer Demographics', icon: Users, desc: 'Customer registration dates, total lifetime value, and order frequencies.', rpc: 'export_customers', needsDate: true },
  { id: 'products', title: 'Products & SKUs', icon: Package, desc: 'Global catalogue extract including base prices, costs, and active status.', rpc: 'export_products', needsDate: false },
  { id: 'net_sales', title: 'Net Sales Report', icon: DollarSign, desc: 'Aggregated accounting calculation of Gross Sales minus Refunds over time.', rpc: 'export_net_sales', needsDate: true },
  { id: 'channels', title: 'Sales Channel Performance', icon: Target, desc: 'Revenue attribution across tracked sales channels (Website, FB, etc.).', rpc: 'export_channels', needsDate: true },
  
  // --- PHASE 4.5 FINANCIAL TRACKER EXPORTS ---
  { id: 'finance_sales', title: 'Finance Sales Log', icon: Briefcase, desc: 'Detailed financial snapshot including COGS, Output VAT, and Contribution margins.', rpc: 'export_finance_sales_log', needsDate: true, paged: true, emptyNote: 'Finance data is visible to Super Admin and Finance Manager roles only.' },
  { id: 'finance_expenses', title: 'Company Expenses', icon: FileSpreadsheet, desc: 'Operational expenses, overhead, and Input VAT tracking.', rpc: 'export_finance_expenses', needsDate: true, paged: true, emptyNote: 'Finance data is visible to Super Admin and Finance Manager roles only.' }
];

// The database returns at most this many rows per request, so table-style
// exports (paged: true) are fetched in pages until a short page comes back.
const PAGE_SIZE = 1000;

/** One CSV cell: blanks stay blank, 0 and false are kept, objects become JSON, quotes are doubled. */
const csvCell = (value) => {
  if (value === null || value === undefined) return '';
  const text = typeof value === 'object' ? JSON.stringify(value) : String(value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

/** Rows to CSV text. Starts with a byte-order mark so Excel reads Khmer and other UTF-8 text correctly. */
export const toCSV = (rows) => {
  const headers = [...new Set(rows.flatMap((row) => Object.keys(row || {})))];
  const lines = rows.map((row) => headers.map((h) => csvCell(row?.[h])).join(','));
  return '\uFEFF' + [headers.map(csvCell).join(','), ...lines].join('\r\n');
};

const downloadCSV = (text, filename) => {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
};

async function fetchRows(config, args) {
  if (!config.paged) {
    const { data, error } = await supabase.rpc(config.rpc, args);
    if (error) throw error;
    return Array.isArray(data) ? data : data ? [data] : [];
  }
  const rows = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await supabase.rpc(config.rpc, args).range(from, from + PAGE_SIZE - 1);
    if (error) throw error;
    rows.push(...(data || []));
    if (!data || data.length < PAGE_SIZE) return rows;
  }
}

const explainError = (error, config) => {
  const message = error?.message || '';
  if (/audit_logs_action_check/.test(message)) return 'The database still needs the export fix (release15-export-audit-fix.sql).';
  if (error?.code === '42501' || /RBAC/.test(message)) return "You don't have permission to run exports (exports:execute).";
  if (error?.code === 'PGRST202' || /Could not find the function/.test(message)) return `The database function ${config.rpc} is missing.`;
  return message || 'Export failed. Please try again.';
};

export default function Reports() {
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  // Per-card result: { state: 'running' | 'done' | 'empty' | 'error', text }
  const [status, setStatus] = useState(/** @type {Record<string, {state: string, text?: string}>} */ ({}));
  const rangeInvalid = Boolean(startDate && endDate && startDate > endDate);

  const setCard = (id, value) => setStatus((prev) => ({ ...prev, [id]: value }));

  const runExport = async (config) => {
    if (status[config.id]?.state === 'running') return;
    if (config.needsDate && rangeInvalid) {
      setCard(config.id, { state: 'error', text: 'The From date is after the To date.' });
      return;
    }
    setCard(config.id, { state: 'running' });
    const filtered = config.needsDate && (startDate || endDate);
    const args = config.needsDate ? { p_start_date: startDate || null, p_end_date: endDate || null } : {};
    try {
      const rows = await fetchRows(config, args);
      if (!rows.length) {
        const when = filtered ? 'for these dates' : 'yet';
        setCard(config.id, { state: 'empty', text: `No rows ${when}, so there is nothing to download.${config.emptyNote ? ' ' + config.emptyNote : ''}` });
        return;
      }
      const today = new Date().toISOString().split('T')[0];
      const range = filtered ? `_${startDate || 'start'}_to_${endDate || today}` : '';
      downloadCSV(toCSV(rows), `NOIR_${config.id.toUpperCase()}${range}_${today}.csv`);
      setCard(config.id, { state: 'done', text: `Downloaded ${rows.length.toLocaleString()} row${rows.length === 1 ? '' : 's'}.` });
    } catch (error) {
      console.error(`Export ${config.rpc} failed:`, error);
      setCard(config.id, { state: 'error', text: explainError(error, config) });
    }
  };

  return (
    <div className="w-full bg-white rounded-md shadow-sm border border-slate-200 relative flex flex-col min-h-[calc(100vh-8rem)]">
      
      <div className="p-4 sm:p-6 border-b border-slate-200 bg-slate-50 shrink-0">
        <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-wide uppercase">Reports & Exports</h1>
        <p className="text-sm text-slate-500 mt-1">Download CSV files of your store data. Open them in Excel, Numbers or Google Sheets.</p>
        
        {/* Global Date Filter */}
        <div className="mt-6 flex flex-col md:flex-row items-start md:items-center gap-4 bg-white p-4 rounded-lg border border-slate-200 shadow-sm w-full md:w-fit">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-700 uppercase tracking-wider">
            <Calendar size={16} className="text-slate-400"/> Filter Range:
          </div>
          <div className="flex flex-col sm:flex-row sm:items-center gap-3 w-full sm:w-auto">
            <label className="flex items-center border border-slate-300 rounded overflow-hidden">
              <span className="bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-500 border-r border-slate-300 w-16 sm:w-auto">FROM</span>
              <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="flex-1 min-w-0 px-3 py-1.5 text-sm outline-none focus:bg-slate-50 text-slate-700" />
            </label>
            <label className="flex items-center border border-slate-300 rounded overflow-hidden">
              <span className="bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-500 border-r border-slate-300 w-16 sm:w-auto">TO</span>
              <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className="flex-1 min-w-0 px-3 py-1.5 text-sm outline-none focus:bg-slate-50 text-slate-700" />
            </label>
          </div>
          {(startDate || endDate) && (
             <button onClick={() => {setStartDate(''); setEndDate('');}} className="text-xs text-rose-600 hover:text-rose-700 font-semibold px-2">Clear</button>
          )}
        </div>
        {rangeInvalid && <p role="alert" className="mt-2 text-xs font-semibold text-rose-600">The From date is after the To date.</p>}
        <p className="mt-3 text-xs text-slate-500">Stock Balances and Products & SKUs are always a full snapshot; the date range applies to the other reports.</p>
      </div>

      <div className="p-4 sm:p-6 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-6 bg-slate-50/50 flex-1">
        {EXPORT_TYPES.map((config) => {
          const card = status[config.id];
          const running = card?.state === 'running';
          return (
            <div key={config.id} className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm flex flex-col justify-between hover:border-slate-300 hover:shadow-md transition-all">
              <div>
                <div className="w-10 h-10 rounded-full bg-slate-100 flex items-center justify-center text-slate-700 mb-4 border border-slate-200">
                  <config.icon size={18} />
                </div>
                <h3 className="text-sm font-bold text-slate-900 uppercase tracking-wider">{config.title}</h3>
                <p className="text-xs text-slate-500 mt-2 leading-relaxed">{config.desc}</p>
              </div>

              <div>
                <button 
                  onClick={() => runExport(config)}
                  disabled={running}
                  className="mt-6 w-full flex items-center justify-center gap-2 px-4 py-2.5 bg-slate-900 text-white rounded-lg text-xs font-bold uppercase tracking-wider hover:bg-slate-800 transition-colors disabled:opacity-50"
                >
                  {running ? <RefreshCcw size={14} className="animate-spin" /> : <Download size={14} />} 
                  {running ? 'Generating...' : config.needsDate && (startDate || endDate) ? 'Export Filtered' : 'Export Full'}
                </button>
                <div role="status" aria-live="polite" className="min-h-[1rem]">
                  {card && card.state !== 'running' && (
                    <p className={`mt-2 flex items-start gap-1.5 text-xs leading-snug ${card.state === 'error' ? 'text-rose-600 font-semibold' : card.state === 'done' ? 'text-emerald-700' : 'text-slate-600'}`}>
                      {card.state === 'done' ? <CheckCircle2 size={14} className="shrink-0 mt-px" /> : <Info size={14} className="shrink-0 mt-px" />}
                      <span>{card.text}</span>
                    </p>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

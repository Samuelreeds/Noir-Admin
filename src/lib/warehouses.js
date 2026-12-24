// @ts-nocheck
// Warehouses (release 13): Main, Website (what the online shop sells), Shop and pop-up events.
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';

export const KIND_LABEL = { main: 'Main', website: 'Website', shop: 'Shop', popup: 'Pop-up' };
export const KIND_TONE = {
  main: 'bg-slate-100 text-slate-700 border-slate-200',
  website: 'bg-sky-50 text-sky-700 border-sky-200',
  shop: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  popup: 'bg-amber-50 text-amber-800 border-amber-200',
};
const KIND_ORDER = { main: 0, website: 1, shop: 2, popup: 3 };

// Missing table / function: release 13 has not been run yet
export const isMissingRelease = (error) =>
  !!error && (['42P01', '42883', 'PGRST202', 'PGRST205'].includes(error.code) || /does not exist|Could not find/i.test(error.message || ''));

export function useWarehouses() {
  return useQuery({
    queryKey: ['warehouses'],
    queryFn: async () => {
      const { data, error } = await supabase.from('warehouses').select('*');
      if (error) throw error;
      return (data || []).sort((a, b) =>
        (a.status === 'closed') - (b.status === 'closed') || KIND_ORDER[a.kind] - KIND_ORDER[b.kind] || a.name.localeCompare(b.name));
    },
    staleTime: 30_000,
  });
}

export const variantLabel = (v) => [v?.size, v?.scent, v?.package_type].filter(Boolean).join(' · ');

// Active product variants with their product name, for pickers
export function useVariants() {
  return useQuery({
    queryKey: ['variants-for-stock'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('product_variants')
        .select('id, sku, barcode, size, scent, package_type, products ( name )')
        .eq('is_active', true)
        .order('sku');
      if (error) throw error;
      return (data || []).map((v) => ({ ...v, name: v.products?.name || v.sku, label: variantLabel(v) }));
    },
    staleTime: 60_000,
  });
}

export const requestKey = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`);

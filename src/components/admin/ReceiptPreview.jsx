import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';

const SIGNED_URL_SECONDS = 10 * 60;

/**
 * Payment receipts live in the private `receipts` bucket. Orders store either
 * "receipts/<path>" (current storefront) or an old public URL
 * ".../storage/v1/object/public/receipts/<path>". Both become a short-lived
 * signed URL. Anything else (e.g. old receipts in order-proofs) is shown as is.
 * @param {string | null | undefined} value
 * @returns {string | null} object path inside the receipts bucket
 */
export const receiptObjectPath = (value) => {
  if (!value) return null;
  if (value.startsWith('receipts/')) return value.slice('receipts/'.length);
  const match = value.match(/\/storage\/v1\/object\/(?:public|sign)\/receipts\/([^?]+)/);
  return match ? decodeURIComponent(match[1]) : null;
};

/** @param {{ value: string }} props */
export default function ReceiptPreview({ value }) {
  const path = receiptObjectPath(value);

  const { data: url, isLoading, isError } = useQuery({
    queryKey: ['receipt-signed-url', path],
    enabled: !!path,
    staleTime: (SIGNED_URL_SECONDS - 60) * 1000,
    queryFn: async () => {
      const { data, error } = await supabase.storage.from('receipts').createSignedUrl(path, SIGNED_URL_SECONDS);
      if (error) throw error;
      return data.signedUrl;
    },
  });

  const href = path ? url : value;

  if (path && isLoading) return <p className="text-sm text-slate-500">Loading receipt...</p>;
  if (path && isError) return <p className="text-sm font-semibold text-rose-600">Could not load the receipt file.</p>;

  return (
    <a href={href} target="_blank" rel="noreferrer" className="block rounded-lg overflow-hidden border border-slate-200 hover:opacity-90 bg-slate-50 p-2">
      <img src={href} alt="Payment Receipt" className="w-full object-contain max-h-48 rounded" />
    </a>
  );
}

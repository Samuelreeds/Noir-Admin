// @ts-nocheck
// The list of past events shown at the bottom of the storefront's About page (`events` table).
// Lives inside Storefront Content → About page → "Past exhibitions".
import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus, Edit, Trash2, Calendar, X, UploadCloud } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { uploadSiteAsset } from '@/lib/site-content-api';

const EMPTY_EVENT = { id: null, title: '', event_date: '', location: '', description: '', image_url: '', image_file: null, image_preview: '', status: true };
const inputCls = 'w-full border border-slate-200 rounded-md px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-slate-200';

export default function PastEventsManager({ canEdit }) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState(null); // the event being created or edited
  const [deleteId, setDeleteId] = useState(null);

  const { data: events = [], isLoading } = useQuery({
    queryKey: ['admin-events'],
    queryFn: async () => {
      const { data, error } = await supabase.from('events').select('*').order('created_at', { ascending: false });
      if (error) throw error;
      return data || [];
    },
  });

  const saveMutation = useMutation({
    mutationFn: async () => {
      let imageUrl = form.image_url;
      if (form.image_file) imageUrl = await uploadSiteAsset('event', form.image_file);
      const payload = {
        title: form.title, event_date: form.event_date, location: form.location,
        description: form.description, image_url: imageUrl, status: form.status,
      };
      const { error } = form.id
        ? await supabase.from('events').update(payload).eq('id', form.id)
        : await supabase.from('events').insert([payload]);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-events'] });
      setForm(null);
    },
    onError: (err) => alert(err.message),
  });

  const deleteMutation = useMutation({
    mutationFn: async (id) => {
      const { error } = await supabase.from('events').delete().eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-events'] });
      setDeleteId(null);
    },
    onError: (err) => alert(err.message),
  });

  const set = (patch) => setForm((f) => ({ ...f, ...patch }));

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <div>
          <p className="text-xs font-medium text-slate-700">Events</p>
          <p className="text-[11px] text-slate-500">Active events appear in this section on the About page.</p>
        </div>
        {canEdit && (
          <button
            type="button"
            onClick={() => setForm(EMPTY_EVENT)}
            className="inline-flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-md bg-slate-900 text-white hover:bg-slate-800"
          >
            <Plus size={12} /> Add event
          </button>
        )}
      </div>

      {isLoading ? (
        <p className="text-xs text-slate-400 py-4">Loading events…</p>
      ) : events.length === 0 ? (
        <p className="text-xs text-slate-500 text-center py-6 bg-slate-50 rounded-md border border-dashed border-slate-200">No events yet.</p>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {events.map((ev) => (
            <div key={ev.id} className="border border-slate-200 rounded-md overflow-hidden bg-white flex flex-col">
              <div className="h-28 bg-slate-100 relative">
                {ev.image_url
                  ? <img src={ev.image_url} alt={ev.title} className="w-full h-full object-cover" />
                  : <div className="flex items-center justify-center h-full text-slate-400"><Calendar size={22} /></div>}
                {canEdit && (
                  <div className="absolute top-2 right-2 flex gap-1">
                    <button onClick={() => setForm({ ...ev, image_file: null, image_preview: ev.image_url })} className="w-7 h-7 bg-white rounded flex items-center justify-center shadow text-slate-500 hover:text-slate-900" title="Edit"><Edit size={13} /></button>
                    <button onClick={() => setDeleteId(ev.id)} className="w-7 h-7 bg-white rounded flex items-center justify-center shadow text-slate-500 hover:text-rose-600" title="Delete"><Trash2 size={13} /></button>
                  </div>
                )}
              </div>
              <div className="p-3">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="text-sm font-semibold text-slate-900 truncate">{ev.title}</h4>
                  <span className={`text-[10px] font-semibold uppercase shrink-0 ${ev.status ? 'text-emerald-600' : 'text-slate-400'}`}>{ev.status ? 'Active' : 'Draft'}</span>
                </div>
                <p className="text-[11px] text-slate-500 mt-0.5">{ev.event_date || 'No date'} · {ev.location || 'No location'}</p>
                {ev.description && <p className="text-xs text-slate-600 mt-1 line-clamp-2">{ev.description}</p>}
              </div>
            </div>
          ))}
        </div>
      )}

      {form && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-2xl overflow-hidden flex flex-col max-h-[90vh]">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between shrink-0">
              <h2 className="text-sm font-semibold text-slate-900">{form.id ? 'Edit event' : 'New event'}</h2>
              <button onClick={() => setForm(null)} className="p-1.5 hover:bg-slate-100 rounded-full text-slate-500"><X size={18} /></button>
            </div>
            <div className="p-5 overflow-y-auto space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Poster (2160 × 2700 px)</label>
                <div className="border-2 border-dashed border-slate-300 rounded-md p-4 bg-slate-50 hover:bg-slate-100 text-center relative flex flex-col items-center justify-center min-h-[200px]">
                  {form.image_preview ? (
                    <div className="w-full max-w-[160px] aspect-[4/5] rounded overflow-hidden border border-slate-200">
                      <img src={form.image_preview} alt="Poster" className="w-full h-full object-cover" />
                    </div>
                  ) : (
                    <>
                      <UploadCloud size={28} className="text-slate-400 mb-2" />
                      <p className="text-xs font-medium text-slate-700">Click to upload a poster</p>
                    </>
                  )}
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => { const f = e.target.files?.[0]; if (f) set({ image_file: f, image_preview: URL.createObjectURL(f) }); }}
                    className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="md:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1">Title *</label>
                  <input type="text" value={form.title} onChange={(e) => set({ title: e.target.value })} className={inputCls} />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Date / time</label>
                  <input type="text" placeholder="e.g. Oct 24, 2026 - 6:00 PM" value={form.event_date || ''} onChange={(e) => set({ event_date: e.target.value })} className={inputCls} />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Location</label>
                  <input type="text" placeholder="e.g. Main Atelier Gallery" value={form.location || ''} onChange={(e) => set({ location: e.target.value })} className={inputCls} />
                </div>
                <div className="md:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1">Description</label>
                  <textarea rows={4} value={form.description || ''} onChange={(e) => set({ description: e.target.value })} className={`${inputCls} resize-none`} />
                </div>
              </div>
              <label className="flex items-center justify-between pt-3 border-t border-slate-100 cursor-pointer">
                <span className="text-sm font-medium text-slate-800">Show on the About page</span>
                <input type="checkbox" checked={!!form.status} onChange={(e) => set({ status: e.target.checked })} className="w-4 h-4 accent-slate-900" />
              </label>
            </div>
            <div className="px-5 py-4 border-t border-slate-200 flex justify-end gap-2 shrink-0">
              <button type="button" onClick={() => setForm(null)} className="px-4 py-2 text-sm text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md">Cancel</button>
              <button
                type="button"
                onClick={() => saveMutation.mutate()}
                disabled={saveMutation.isPending || !form.title}
                className="px-4 py-2 text-sm bg-slate-900 text-white rounded-md hover:bg-slate-800 disabled:opacity-50"
              >
                {saveMutation.isPending ? 'Saving…' : 'Save event'}
              </button>
            </div>
          </div>
        </div>
      )}

      {deleteId && (
        <div className="fixed inset-0 z-[110] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-sm p-6 text-center">
            <h2 className="text-base font-semibold text-slate-900">Delete this event?</h2>
            <p className="text-xs text-slate-500 mt-1">It will be removed from the About page.</p>
            <div className="flex gap-2 mt-5">
              <button onClick={() => setDeleteId(null)} className="px-4 py-2 text-sm text-slate-700 bg-slate-100 rounded-md w-full">Cancel</button>
              <button onClick={() => deleteMutation.mutate(deleteId)} disabled={deleteMutation.isPending} className="px-4 py-2 text-sm bg-rose-500 text-white rounded-md w-full disabled:opacity-50">Delete</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// @ts-nocheck
// Web Setting pages that are not storefront text: the homepage slider and shipping & checkout.
// Storefront texts, pictures, contact details and past events are edited in Storefront Content;
// the popup advertisement has its own page.
import React, { useState, useEffect } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Save, RefreshCcw, CheckCircle, X, UploadCloud, Search, Plus, Edit, Trash2, ShieldAlert } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useAdminAccess } from '@/lib/useAdminAccess';
import { uploadSiteAsset, updateStoreSettings } from '@/lib/site-content-api';

// Old ?tab= links and where that setting lives now
const MOVED_TABS = {
  about: { what: 'About page texts and past events', to: '/storefront-content', place: 'Storefront Content' },
  events: { what: 'Past events', to: '/storefront-content', place: 'Storefront Content → About page' },
  contact: { what: 'Contact details and social links', to: '/storefront-content', place: 'Storefront Content' },
  product: { what: 'Product page trust lines', to: '/storefront-content', place: 'Storefront Content' },
  popup: { what: 'The popup advertisement', verb: 'is', to: '/advertisement', place: 'Popup Advertisement' },
  advertisement: { what: 'The popup advertisement', verb: 'is', to: '/advertisement', place: 'Popup Advertisement' },
};

// --- REUSABLE TOGGLE SWITCH ---
const ToggleSwitch = ({ checked, onChange, label = '', disabled = false }) => (
  <label className={`inline-flex items-center shrink-0 ${disabled ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'}`}>
    {label && <span className="mr-3 text-sm font-medium text-slate-700 whitespace-nowrap select-none">{label}</span>}
    <input type="checkbox" checked={checked} disabled={disabled} onChange={e => onChange(e.target.checked)} className="sr-only peer" />
    <div className="relative w-11 h-6 bg-slate-300 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-slate-900"></div>
  </label>
);

export default function WebSetup() {
  const queryClient = useQueryClient();
  const [searchParams] = useSearchParams();
  const activeTab = searchParams.get('tab') || 'slider';

  const { hasPermission, isLoading: permsLoading } = useAdminAccess();
  const canRead = hasPermission('settings', 'read');
  const canEdit = hasPermission('settings', 'update');

  const [sliderView, setSliderView] = useState('list');
  const [searchQuery, setSearchQuery] = useState('');
  const [deleteSliderId, setDeleteSliderId] = useState(/** @type {string | null} */ (null));
  const [saveSuccess, setSaveSuccess] = useState(false);

  const defaultStoreForm = {
    shipping_pp_price: '1.50', shipping_province_price: '2.50', enable_tax: false, tax_rate: '8.00',
    require_telegram_checkout: false,
  };

  const defaultSliderForm = { id: null, image_url: '', image_file: null, image_preview: '', ordering: 0, status: true, cta_enabled: true, cta_link: '/shop', cta_text_en: 'Shop Now', cta_text_kh: 'ទិញឥឡូវនេះ' };

  const [storeForm, setStoreForm] = useState(defaultStoreForm);
  const [sliderForm, setSliderForm] = useState(defaultSliderForm);

  const { data: storeSettings, isLoading: isStoreLoading } = useQuery({
    queryKey: ['admin-store-settings'],
    enabled: canRead && activeTab === 'shipping',
    queryFn: async () => {
      const { data, error } = await supabase.from('store_settings').select('*').eq('id', 1).maybeSingle();
      if (error) throw error;
      return data || {};
    }
  });

  const { data: sliders = [], isLoading: isSlidersLoading } = useQuery({
    queryKey: ['admin-sliders'],
    enabled: canRead && activeTab === 'slider',
    queryFn: async () => {
      const { data, error } = await supabase.from('sliders').select('*').order('ordering', { ascending: true });
      if (error) throw error;
      return data || [];
    }
  });

  useEffect(() => {
    if (storeSettings && Object.keys(storeSettings).length > 0) {
      setStoreForm({
        shipping_pp_price: storeSettings.shipping_pp_price?.toString() ?? '1.50',
        shipping_province_price: storeSettings.shipping_province_price?.toString() ?? '2.50',
        enable_tax: !!storeSettings.enable_tax,
        tax_rate: storeSettings.tax_rate?.toString() ?? '8.00',
        require_telegram_checkout: !!storeSettings.require_telegram_checkout,
      });
    }
  }, [storeSettings]);

  const saveStoreSettingsMutation = useMutation({
    mutationFn: async () => {
      // .update() (not upsert) so unrelated store_settings columns are left untouched
      const result = await updateStoreSettings({
        shipping_pp_price: parseFloat(storeForm.shipping_pp_price || '0'),
        shipping_province_price: parseFloat(storeForm.shipping_province_price || '0'),
        enable_tax: storeForm.enable_tax,
        tax_rate: parseFloat(storeForm.tax_rate || '0'),
        require_telegram_checkout: storeForm.require_telegram_checkout,
      });
      if (result.error) throw new Error(result.error);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-store-settings'] });
      setSaveSuccess(true); setTimeout(() => setSaveSuccess(false), 3000);
    },
    onError: (err) => alert(err.message)
  });

  const saveSliderMutation = useMutation({
    mutationFn: async () => {
      if (!sliderForm.image_url && !sliderForm.image_file) throw new Error("An image is required.");
      let finalImageUrl = sliderForm.image_url;
      if (sliderForm.image_file) finalImageUrl = await uploadSiteAsset('slider', sliderForm.image_file);
      const payload = { image_url: finalImageUrl, ordering: parseInt(sliderForm.ordering.toString()) || 0, status: sliderForm.status, cta_enabled: sliderForm.cta_enabled, cta_link: sliderForm.cta_link, cta_text_en: sliderForm.cta_text_en, cta_text_kh: sliderForm.cta_text_kh };
      if (sliderForm.id) { const { error } = await supabase.from('sliders').update(payload).eq('id', sliderForm.id); if (error) throw error; } else { const { error } = await supabase.from('sliders').insert([payload]); if (error) throw error; }
    },
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['admin-sliders'] }); setSliderView('list'); setSliderForm(defaultSliderForm); },
    onError: (err) => alert(err.message)
  });

  const deleteSliderMutation = useMutation({
    mutationFn: async (id) => { const { error } = await supabase.from('sliders').delete().eq('id', id); if (error) throw error; },
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['admin-sliders'] }); setDeleteSliderId(null); },
    onError: (err) => alert(err.message)
  });

  const handleSliderEdit = (slider) => { setSliderForm({ ...defaultSliderForm, ...slider, image_preview: slider.image_url, image_file: null }); setSliderView('form'); };

  const handleSliderFileChange = (e) => { const file = e.target.files?.[0]; if (!file) return; setSliderForm(prev => ({ ...prev, image_file: file, image_preview: URL.createObjectURL(file) })); };

  const filteredSliders = sliders.filter(s => s.id.toLowerCase().includes(searchQuery.toLowerCase()) || s.ordering.toString().includes(searchQuery));

  const moved = MOVED_TABS[activeTab];
  if (moved) {
    return (
      <div className="w-full max-w-2xl mx-auto bg-white border border-slate-200 rounded-xl shadow-sm p-8 text-center">
        <h2 className="text-base font-bold text-slate-800">This page has moved</h2>
        <p className="text-sm text-slate-500 mt-2">{moved.what} {moved.verb || 'are'} now edited in {moved.place}.</p>
        <Link to={moved.to} className="inline-block mt-5 px-5 py-2.5 bg-slate-900 text-white rounded text-sm font-medium hover:bg-slate-800">
          Open {moved.place.split(' → ')[0]}
        </Link>
      </div>
    );
  }

  if (permsLoading) return <div className="p-10 flex justify-center"><RefreshCcw className="animate-spin text-slate-400" /></div>;

  if (!canRead) {
    return (
      <div className="bg-red-50 border border-red-200 text-red-800 px-6 py-4 rounded-lg flex items-center gap-3">
        <ShieldAlert size={20} />
        <strong>Access Denied:</strong> You do not have permission to view the web settings.
      </div>
    );
  }

  if (!['slider', 'shipping'].includes(activeTab)) {
    return (
      <div className="w-full max-w-2xl mx-auto bg-white border border-slate-200 rounded-xl shadow-sm p-8 text-center">
        <h2 className="text-base font-bold text-slate-800">Nothing to set up here</h2>
        <p className="text-sm text-slate-500 mt-2">Choose a page under Web Setting in the menu.</p>
      </div>
    );
  }

  if (isStoreLoading || isSlidersLoading) return <div className="p-10 flex justify-center"><RefreshCcw className="animate-spin text-slate-400" /></div>;

  return (
    <div className="w-full bg-white border border-slate-200 rounded-lg shadow-sm flex flex-col overflow-hidden animate-in fade-in">

      <div className="flex-1 bg-slate-50 overflow-y-auto custom-scrollbar p-3 sm:p-6 md:p-8 md:min-h-[calc(100vh-10rem)]">

        {!canEdit && (
          <p className="mb-4 text-xs text-slate-600 bg-white border border-slate-200 rounded-lg px-4 py-2.5">You can view these settings. Changing them needs the settings update permission.</p>
        )}

        {activeTab === 'slider' && (
          <div className="w-full">
            {sliderView === 'list' && (
              <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-sm flex flex-col animate-in fade-in">
                <div className="p-4 sm:p-6 border-b border-slate-200 flex flex-col md:flex-row items-center justify-between gap-4 bg-white">
                  <div className="relative w-full max-w-md">
                    <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                    <input type="text" value={searchQuery} onChange={e => setSearchQuery(e.target.value)} placeholder="Search sliders..." className="border border-slate-300 rounded pl-9 pr-4 py-2 text-sm w-full outline-none focus:border-slate-500 bg-white" />
                  </div>
                  {canEdit && <button onClick={() => { setSliderForm(defaultSliderForm); setSliderView('form'); }} className="flex items-center gap-2 px-5 py-2.5 bg-slate-900 text-white rounded font-medium hover:bg-slate-800 transition-colors w-full md:w-auto shrink-0">
                    <Plus size={16} /> Create Slider
                  </button>}
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm whitespace-nowrap">
                    <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                      <tr>
                        <th className="px-6 py-4 w-16">ID</th>
                        <th className="px-6 py-4">Thumbnail</th>
                        <th className="px-6 py-4">Ordering</th>
                        <th className="px-6 py-4">Status</th>
                        <th className="px-6 py-4 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredSliders.length === 0 ? (
                        <tr><td colSpan={5} className="px-6 py-12 text-center text-slate-500">No sliders found.</td></tr>
                      ) : (
                        filteredSliders.map((slider, index) => (
                          <tr key={slider.id} className="hover:bg-slate-50/50">
                            <td className="px-6 py-4 font-mono text-slate-600">{index + 1}</td>
                            <td className="px-6 py-4"><div className="h-14 w-32 bg-slate-100 border border-slate-200 rounded overflow-hidden"><img src={slider.image_url} alt="Thumbnail" className="w-full h-full object-cover" /></div></td>
                            <td className="px-6 py-4 font-mono">{slider.ordering}</td>
                            <td className="px-6 py-4"><span className={`inline-flex px-3 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider ${slider.status ? 'bg-emerald-50 border border-emerald-200 text-emerald-700' : 'bg-slate-100 border border-slate-200 text-slate-500'}`}>{slider.status ? 'ACTIVE' : 'INACTIVE'}</span></td>
                            <td className="px-6 py-4">
                              <div className="flex items-center justify-end gap-3">
                                <button onClick={() => handleSliderEdit(slider)} className="text-slate-400 hover:text-slate-800 transition-colors"><Edit size={16} /></button>
                                {canEdit && <button onClick={() => setDeleteSliderId(slider.id)} className="text-rose-400 hover:text-rose-600 transition-colors"><Trash2 size={16} /></button>}
                              </div>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {sliderView === 'form' && (
              <div className="bg-slate-50 rounded-xl border border-slate-200 overflow-hidden shadow-sm flex flex-col w-full animate-in slide-in-from-right-4 duration-300">
                <div className="bg-white p-4 sm:p-6 flex justify-between items-center border-b border-slate-200 shrink-0">
                  <h1 className="text-lg sm:text-2xl font-bold text-slate-900 tracking-wide uppercase">SLIDER MENU</h1>
                  <div className="flex items-center gap-3">
                    <button onClick={() => setSliderView('list')} className="flex items-center gap-2 px-4 py-2 bg-rose-500 text-white rounded font-medium text-sm hover:bg-rose-600 transition-colors">
                      <X size={16} /> {canEdit ? 'Discard' : 'Back'}
                    </button>
                    {canEdit && <button onClick={() => saveSliderMutation.mutate()} disabled={saveSliderMutation.isPending} className="flex items-center gap-2 px-5 py-2 bg-slate-900 text-white rounded font-medium text-sm hover:bg-slate-800 transition-colors disabled:opacity-50">
                      {saveSliderMutation.isPending ? <RefreshCcw size={16} className="animate-spin" /> : <Save size={16} />} Save Slider
                    </button>}
                  </div>
                </div>

                <fieldset disabled={!canEdit} className="p-4 sm:p-6 md:p-8 space-y-6 w-full max-w-6xl mx-auto">
                  <h2 className="text-xl font-semibold text-slate-800 border-b border-slate-200 pb-2">{!canEdit ? 'View Slider' : sliderForm.id ? 'Edit Slider' : 'Create Slider'}</h2>

                  <div className="bg-white p-4 sm:p-6 rounded-lg border border-slate-200 shadow-sm w-full">
                    <label className="block text-sm font-semibold text-slate-800 mb-2">Slider Layout</label>
                    <select className="w-full border border-slate-300 rounded p-2.5 text-sm bg-white outline-none focus:border-slate-500">
                      <option>1 Image</option>
                    </select>
                  </div>

                  <div className="bg-white p-4 sm:p-6 rounded-lg border border-slate-200 shadow-sm flex flex-col sm:flex-row sm:items-start justify-between gap-4 w-full">
                    <div>
                      <h3 className="text-base font-semibold text-slate-800">CTA Button</h3>
                      <p className="text-xs text-slate-500 mt-1 max-w-3xl">Enable or disable the CTA button for this slider.</p>
                    </div>
                    <ToggleSwitch checked={sliderForm.cta_enabled} onChange={val => setSliderForm({...sliderForm, cta_enabled: val})} />
                  </div>

                  <div className="bg-slate-100 p-4 sm:p-6 rounded-lg border border-slate-200 w-full">
                    <h3 className="text-sm font-semibold text-slate-800 mb-1">Global Slider Settings</h3>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-8 mt-4">
                      <div><p className="text-[10px] text-slate-500 uppercase font-semibold mb-1">CTA Link URL</p><input type="text" value={sliderForm.cta_link} onChange={e => setSliderForm({...sliderForm, cta_link: e.target.value})} className="w-full bg-transparent border-b border-slate-300 py-1 text-sm font-medium text-slate-900 outline-none focus:border-slate-900" /></div>
                      <div><p className="text-[10px] text-slate-500 uppercase font-semibold mb-1">Button Text (EN)</p><input type="text" value={sliderForm.cta_text_en} onChange={e => setSliderForm({...sliderForm, cta_text_en: e.target.value})} className="w-full bg-transparent border-b border-slate-300 py-1 text-sm font-medium text-slate-900 outline-none focus:border-slate-900" /></div>
                    </div>
                  </div>

                  <div className="bg-white rounded-lg border border-slate-200 shadow-sm overflow-hidden w-full">
                    <div className="px-6 pt-5 text-sm font-semibold text-slate-800">Image</div>
                    <div className="p-4 sm:p-6 md:p-8">
                        <div className="space-y-4 w-full">
                          <div className="border-2 border-dashed border-slate-300 rounded-lg p-10 bg-white text-center relative flex flex-col items-center justify-center min-h-[300px] overflow-hidden w-full">
                            {sliderForm.image_preview ? (
                              <div className="absolute inset-2"><img src={sliderForm.image_preview} alt="Slider" className="w-full h-full object-contain" /></div>
                            ) : (
                              <>
                                <UploadCloud size={32} className="text-slate-400 mb-3" />
                                <p className="text-sm font-medium text-slate-700 mb-1">Click to upload image</p>
                              </>
                            )}
                            <input type="file" accept="image/*" onChange={handleSliderFileChange} className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10" />
                          </div>
                        </div>
                    </div>
                  </div>

                  <div className="bg-white p-4 sm:p-6 rounded-lg border border-slate-200 shadow-sm w-full">
                    <label className="block text-sm font-semibold text-slate-800 mb-2">Ordering</label>
                    <input type="number" value={sliderForm.ordering} onChange={e => setSliderForm({...sliderForm, ordering: parseInt(e.target.value) || 0})} className="w-full border border-slate-300 rounded p-3 text-sm bg-white outline-none" />
                  </div>

                  <div className="bg-white p-4 sm:p-6 rounded-lg border border-slate-200 shadow-sm flex items-center justify-between w-full">
                    <span className="text-sm font-semibold text-slate-800">Status: {sliderForm.status ? 'Active' : 'Inactive'}</span>
                    <ToggleSwitch checked={sliderForm.status} onChange={val => setSliderForm({...sliderForm, status: val})} />
                  </div>
                </fieldset>
              </div>
            )}
          </div>
        )}

        {activeTab === 'shipping' && (
          <div className="w-full">
            <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden flex flex-col w-full">

              <div className="bg-slate-50 p-4 sm:p-6 flex justify-between items-center border-b border-slate-200">
                <h1 className="text-base sm:text-xl font-bold text-slate-800 uppercase tracking-wide">Shipping &amp; Checkout</h1>
                {canEdit && (
                  <button onClick={() => saveStoreSettingsMutation.mutate()} disabled={saveStoreSettingsMutation.isPending} className="flex items-center gap-2 px-5 py-2.5 bg-slate-900 text-white hover:bg-slate-800 rounded font-medium text-sm transition-all disabled:opacity-50">
                    {saveStoreSettingsMutation.isPending ? <RefreshCcw size={16} className="animate-spin" /> : saveSuccess ? <CheckCircle size={16} className="text-emerald-400" /> : <Save size={16} />} Save Changes
                  </button>
                )}
              </div>

              <fieldset disabled={!canEdit} className="p-4 sm:p-6 md:p-8 w-full max-w-4xl mx-auto">
                  <div className="space-y-8">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                      <div><label className="block text-xs font-semibold text-slate-600 uppercase mb-2">Phnom Penh Delivery Fee ($)</label><input type="number" step="0.01" value={storeForm.shipping_pp_price} onChange={e => setStoreForm({...storeForm, shipping_pp_price: e.target.value})} className="w-full border border-slate-300 rounded p-3 text-sm font-mono" /></div>
                      <div><label className="block text-xs font-semibold text-slate-600 uppercase mb-2">Provinces Delivery Fee ($)</label><input type="number" step="0.01" value={storeForm.shipping_province_price} onChange={e => setStoreForm({...storeForm, shipping_province_price: e.target.value})} className="w-full border border-slate-300 rounded p-3 text-sm font-mono" /></div>
                    </div>
                    <div className="border-t border-slate-200 pt-6">
                      <div className="flex items-center justify-between bg-slate-50 p-5 rounded-lg border border-slate-200">
                        <div><h3 className="text-sm font-semibold text-slate-800">Enable Tax</h3></div>
                        <ToggleSwitch disabled={!canEdit} checked={storeForm.enable_tax} onChange={val => setStoreForm({...storeForm, enable_tax: val})} />
                      </div>
                      {storeForm.enable_tax && (
                        <div className="mt-6">
                          <label className="block text-xs font-semibold text-slate-600 uppercase mb-2">Tax Rate Percentage (%)</label>
                          <input type="number" step="0.01" value={storeForm.tax_rate} onChange={e => setStoreForm({...storeForm, tax_rate: e.target.value})} className="w-full max-w-sm border border-slate-300 rounded p-3 text-sm font-mono" />
                        </div>
                      )}
                    </div>

                    {/* REQUIRE TELEGRAM FOR CHECKOUT */}
                    <div className="border-t border-slate-200 pt-6">
                      <div className="flex items-center justify-between bg-emerald-50 p-5 rounded-lg border border-emerald-200">
                        <div>
                          <h3 className="text-sm font-semibold text-slate-800">Require Telegram for Checkout</h3>
                          <p className="text-xs text-slate-500 mt-1">When active, users who registered via email will be blocked from checking out until they connect a Telegram account.</p>
                        </div>
                        <ToggleSwitch disabled={!canEdit} checked={storeForm.require_telegram_checkout} onChange={val => setStoreForm({...storeForm, require_telegram_checkout: val})} />
                      </div>
                    </div>
                  </div>
              </fieldset>
            </div>
          </div>
        )}
      </div>

      {deleteSliderId && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-sm overflow-hidden p-8 text-center">
            <h2 className="text-xl font-bold text-slate-900 mb-2">Delete Slider?</h2>
            <div className="flex justify-center gap-3 mt-6">
              <button onClick={() => setDeleteSliderId(null)} className="px-5 py-2.5 text-sm font-medium text-slate-700 bg-slate-100 rounded-lg w-full">Cancel</button>
              <button onClick={() => deleteSliderMutation.mutate(deleteSliderId)} disabled={deleteSliderMutation.isPending} className="px-5 py-2.5 text-sm font-medium bg-rose-500 text-white rounded-lg w-full">Delete</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

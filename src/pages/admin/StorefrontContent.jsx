// @ts-nocheck
// Storefront content editor: every text, image, link and section switch the customer
// storefront reads from the `site_content` table (see the storefront's docs/ADMIN_CONTENT.md).
// An empty value (null) means "use the storefront's built-in default"; '' means "show nothing".
import React, { useEffect, useMemo, useState } from 'react';
import { Save, Search, RotateCcw, EyeOff, UploadCloud, ShieldAlert, Undo2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAdminAccess } from '@/lib/useAdminAccess';

const IMAGE_BUCKET = 'site-assets';
const TEXT_TYPES = ['text', 'textarea', 'markdown', 'list', 'url'];

const isSet = (v) => v !== null && v !== undefined;
const placeholdersIn = (s) => String(s || '').match(/\{\w+\}/g) || [];

// Same compression the other admin pages use before uploading to site-assets
const processImageToWebP = (file) =>
  new Promise((resolve, reject) => {
    if (file.size > 10 * 1024 * 1024) return reject(new Error('File too large (Max 10MB).'));
    if (file.type === 'image/svg+xml' || file.type === 'image/gif') return resolve(file); // keep vectors/animations as-is
    const reader = new FileReader();
    reader.readAsDataURL(file);
    reader.onload = (event) => {
      const img = new Image();
      img.src = event.target?.result;
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const MAX = 2500;
        let { width, height } = img;
        if (width > height && width > MAX) { height *= MAX / width; width = MAX; }
        else if (height > MAX) { width *= MAX / height; height = MAX; }
        canvas.width = width; canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) return reject(new Error('Failed to get canvas context'));
        ctx.drawImage(img, 0, 0, width, height);
        canvas.toBlob((blob) => {
          if (!blob) return reject(new Error('Canvas conversion failed'));
          resolve(new File([blob], file.name.replace(/\.[^/.]+$/, '') + '.webp', { type: 'image/webp' }));
        }, 'image/webp', 0.85);
      };
      img.onerror = () => reject(new Error('Could not read that image.'));
    };
    reader.onerror = () => reject(new Error('Could not read that file.'));
  });

export default function StorefrontContent() {
  const { hasPermission } = useAdminAccess();
  const canRead = hasPermission('settings', 'read');
  const canEdit = hasPermission('settings', 'update');

  const [rows, setRows] = useState([]);
  const [drafts, setDrafts] = useState({}); // key -> { en, km } (unsaved edits)
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [section, setSection] = useState('');
  const [busy, setBusy] = useState({}); // key -> true while saving / uploading
  const [notice, setNotice] = useState(null); // { text, tone }

  useEffect(() => {
    if (!canRead) return;
    (async () => {
      setLoading(true);
      const { data, error } = await supabase
        .from('site_content')
        .select('*')
        .order('section')
        .order('ordering');
      if (error) setError(error.message);
      else {
        setRows(data || []);
        if (data?.length) setSection((s) => s || data[0].section);
      }
      setLoading(false);
    })();
  }, [canRead]);

  const flash = (text, tone = 'ok') => {
    setNotice({ text, tone });
    setTimeout(() => setNotice(null), 3500);
  };

  const sections = useMemo(() => {
    const counts = {};
    rows.forEach((r) => { counts[r.section] = (counts[r.section] || 0) + 1; });
    return Object.entries(counts);
  }, [rows]);

  const q = search.trim().toLowerCase();
  const visible = rows.filter((r) =>
    q
      ? [r.key, r.label, r.default_en, r.default_km, r.value_en, r.value_km]
          .some((v) => String(v || '').toLowerCase().includes(q))
      : r.section === section
  );

  // Value shown in the input: unsaved draft → saved value → '' (the default shows as placeholder)
  const current = (r, lang) => {
    const d = drafts[r.key];
    if (d && d[lang] !== undefined) return d[lang];
    return r[`value_${lang}`] ?? '';
  };
  const isDirty = (r) => {
    const d = drafts[r.key];
    if (!d) return false;
    return ['en', 'km'].some((l) => d[l] !== undefined && (d[l] || null) !== (r[`value_${l}`] ?? null));
  };
  const dirtyRows = rows.filter(isDirty);
  const dirtyBySection = useMemo(() => {
    const m = {};
    dirtyRows.forEach((r) => { m[r.section] = (m[r.section] || 0) + 1; });
    return m;
  }, [dirtyRows]);

  // Warn before leaving the page with unsaved edits
  useEffect(() => {
    if (!dirtyRows.length) return;
    const onBeforeUnload = (e) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [dirtyRows.length]);

  const setDraft = (key, lang, value) =>
    setDrafts((p) => ({ ...p, [key]: { ...p[key], [lang]: value } }));

  const discard = (key) => setDrafts((p) => { const n = { ...p }; delete n[key]; return n; });

  // Writes value_en / value_km. null = use default, '' = show nothing.
  const write = async (key, values, { quiet = false } = {}) => {
    setBusy((b) => ({ ...b, [key]: true }));
    const { data, error } = await supabase.from('site_content').update(values).eq('key', key).select();
    setBusy((b) => ({ ...b, [key]: false }));
    if (error) { flash(`Error: ${error.message}`, 'error'); return false; }
    // RLS silently filters the update when the account lacks settings:update
    if (!data?.length) { flash('Not saved: your account has no permission to edit settings.', 'error'); return false; }
    setRows((rs) => rs.map((r) => (r.key === key ? data[0] : r)));
    discard(key);
    if (!quiet) flash('Saved. The store shows it within about 5 minutes.');
    return true;
  };

  // An empty input saves null (use the default). "Show nothing" saves a deliberate blank.
  const save = (r, opts) => {
    const v = (lang) => { const s = current(r, lang); return s === '' ? null : s; };
    return write(r.key, { value_en: v('en'), value_km: r.translatable ? v('km') : null }, opts);
  };

  const saveAll = async () => {
    const list = [...dirtyRows];
    let ok = 0;
    for (const r of list) if (await save(r, { quiet: true })) ok++;
    flash(`Saved ${ok} of ${list.length} changes.`, ok === list.length ? 'ok' : 'error');
  };

  const upload = async (r, file) => {
    if (!file) return;
    setBusy((b) => ({ ...b, [r.key]: true }));
    try {
      const processed = await processImageToWebP(file);
      const ext = (processed.name.split('.').pop() || 'webp').toLowerCase().replace(/[^a-z0-9]/g, '');
      const path = `${r.key.replace(/[^a-z0-9]+/gi, '_')}_${Date.now()}.${ext}`;
      const { error } = await supabase.storage.from(IMAGE_BUCKET).upload(path, processed);
      if (error) throw error;
      const { data } = supabase.storage.from(IMAGE_BUCKET).getPublicUrl(path);
      setDraft(r.key, 'en', data.publicUrl);
      flash('Image uploaded. Press Save to put it on the store.');
    } catch (e) {
      flash(`Upload failed: ${e.message}`, 'error');
    } finally {
      setBusy((b) => ({ ...b, [r.key]: false }));
    }
  };

  if (!canRead) {
    return (
      <div className="max-w-6xl">
        <div className="bg-red-50 border border-red-200 text-red-800 px-6 py-4 rounded-lg flex items-center gap-3">
          <ShieldAlert size={20} />
          <strong>Access Denied:</strong> You do not have permission to view the storefront settings.
        </div>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-24">
        <div className="w-8 h-8 border-4 border-slate-200 border-t-slate-800 rounded-full animate-spin"></div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="bg-red-50 border border-red-200 text-red-800 px-6 py-4 rounded-lg text-sm">
        Could not load storefront content: {error}
        {/relation .*site_content.* does not exist/i.test(error) && (
          <p className="mt-1 text-red-700">Run supabase/sql/site_content.sql and site_content_seed.sql from the storefront project first.</p>
        )}
      </div>
    );
  }

  return (
    <div className="max-w-7xl space-y-4">
      {/* Toolbar */}
      <div className="bg-white border border-slate-200 rounded-lg px-5 py-4 flex flex-wrap items-center gap-3">
        <div className="mr-auto">
          <h2 className="text-base font-semibold text-slate-900">Storefront content</h2>
          <p className="text-xs text-slate-500">
            Every text, image and section on the customer store. Leave a box empty to use the default shown in grey.
          </p>
        </div>
        <div className="relative">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={`Search all ${rows.length} items…`}
            className="border border-slate-200 rounded-md pl-8 pr-3 py-2 text-sm w-64 focus:outline-none focus:ring-2 focus:ring-slate-200"
          />
        </div>
        {canEdit && (
          <button
            onClick={saveAll}
            disabled={!dirtyRows.length}
            className="inline-flex items-center gap-2 bg-slate-900 text-white text-sm px-4 py-2 rounded-md disabled:opacity-40"
          >
            <Save size={14} /> Save all{dirtyRows.length ? ` (${dirtyRows.length})` : ''}
          </button>
        )}
      </div>

      {!canEdit && (
        <div className="bg-amber-50 border border-amber-200 text-amber-800 px-4 py-2.5 rounded-lg text-sm">
          Read only: your role can view storefront settings but not change them.
        </div>
      )}

      {notice && (
        <div
          className={`fixed bottom-6 right-6 z-50 rounded-md text-sm px-4 py-2.5 shadow-lg ${
            notice.tone === 'error' ? 'bg-red-600 text-white' : 'bg-slate-900 text-white'
          }`}
        >
          {notice.text}
        </div>
      )}

      <div className="flex gap-4 items-start">
        {/* Sections */}
        {!q && (
          <nav className="w-56 shrink-0 bg-white border border-slate-200 rounded-lg py-2 sticky top-20 max-h-[calc(100vh-6rem)] overflow-y-auto">
            {sections.map(([name, count]) => (
              <button
                key={name}
                onClick={() => setSection(name)}
                className={`w-full text-left px-4 py-2 text-sm flex items-center justify-between gap-2 ${
                  name === section ? 'bg-slate-100 text-slate-900 font-medium' : 'text-slate-600 hover:bg-slate-50'
                }`}
              >
                <span className="truncate">{name}</span>
                <span className="flex items-center gap-1.5 shrink-0">
                  {dirtyBySection[name] > 0 && <span className="w-1.5 h-1.5 rounded-full bg-amber-500" title="Unsaved changes" />}
                  <span className="text-xs text-slate-400">{count}</span>
                </span>
              </button>
            ))}
          </nav>
        )}

        {/* Fields */}
        <div className="flex-1 min-w-0 space-y-3">
          {q && <p className="text-xs text-slate-500">{visible.length} results for “{search}”</p>}
          {visible.map((r) => (
            <Field
              key={r.key}
              row={r}
              showSection={!!q}
              en={current(r, 'en')}
              km={current(r, 'km')}
              dirty={isDirty(r)}
              busy={!!busy[r.key]}
              canEdit={canEdit}
              onChange={(lang, v) => setDraft(r.key, lang, v)}
              onSave={() => save(r)}
              onDiscard={() => discard(r.key)}
              onReset={() => write(r.key, { value_en: null, value_km: null })}
              onBlank={() => write(r.key, { value_en: '', value_km: r.translatable ? '' : null })}
              onUpload={(file) => upload(r, file)}
            />
          ))}
          {!visible.length && <p className="text-sm text-slate-500 py-8 text-center">Nothing found.</p>}
        </div>
      </div>
    </div>
  );
}

function Field({ row: r, showSection, en, km, dirty, busy, canEdit, onChange, onSave, onDiscard, onReset, onBlank, onUpload }) {
  const title = r.label || r.default_en || r.key;
  const overridden = isSet(r.value_en) || isSet(r.value_km);
  const multiline = ['textarea', 'markdown', 'list'].includes(r.type);
  const bilingual = r.translatable && r.type !== 'boolean';

  // Warn when an edit drops a {placeholder} the storefront fills in
  const missing = (value, def) => (value ? placeholdersIn(def).filter((p) => !value.includes(p)) : []);
  const warnings = [...new Set([...missing(en, r.default_en), ...(r.translatable ? missing(km, r.default_km) : [])])];

  const input = (lang, value, placeholder) => {
    const cls = 'w-full border border-slate-200 rounded-md px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-slate-200 disabled:bg-slate-50';
    if (r.type === 'boolean') {
      const on = (value === '' ? r.default_en : value) === 'true';
      return (
        <button
          type="button"
          disabled={!canEdit}
          onClick={() => onChange(lang, on ? 'false' : 'true')}
          className="inline-flex items-center gap-3 text-sm disabled:opacity-60"
        >
          <span className={`relative w-10 h-6 rounded-full transition-colors ${on ? 'bg-slate-900' : 'bg-slate-300'}`}>
            <span className={`absolute top-1 w-4 h-4 bg-white rounded-full transition-all ${on ? 'left-5' : 'left-1'}`} />
          </span>
          {on ? 'Shown' : 'Hidden'}
        </button>
      );
    }
    if (multiline) {
      return (
        <textarea
          rows={r.type === 'markdown' ? 12 : r.type === 'list' ? 6 : 3}
          className={`${cls} ${r.type === 'markdown' ? 'font-mono text-xs' : ''}`}
          value={value}
          disabled={!canEdit}
          placeholder={placeholder || ''}
          onChange={(e) => onChange(lang, e.target.value)}
        />
      );
    }
    return (
      <input
        type={r.type === 'number' ? 'number' : 'text'}
        className={cls}
        value={value}
        disabled={!canEdit}
        placeholder={placeholder || ''}
        onChange={(e) => onChange(lang, e.target.value)}
      />
    );
  };

  const imageUrl = r.type === 'image' ? en || r.default_en : null;
  const btn = 'inline-flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-md';

  return (
    <div className={`bg-white border rounded-lg p-4 ${dirty ? 'border-amber-400' : 'border-slate-200'}`}>
      <div className="flex flex-wrap items-start gap-2 mb-3">
        <div className="mr-auto min-w-0">
          <p className="text-sm font-medium text-slate-900 truncate">{title}</p>
          <p className="text-[11px] text-slate-400 font-mono">
            {showSection ? `${r.section} · ` : ''}{r.key}
          </p>
        </div>
        {r.value_en === '' && !dirty && (
          <span className="text-[10px] uppercase tracking-wide bg-slate-100 text-slate-600 px-2 py-0.5 rounded">Hidden</span>
        )}
        {overridden && r.value_en !== '' && !dirty && (
          <span className="text-[10px] uppercase tracking-wide bg-emerald-50 text-emerald-700 px-2 py-0.5 rounded">Edited</span>
        )}
        {dirty && <span className="text-[10px] uppercase tracking-wide bg-amber-50 text-amber-700 px-2 py-0.5 rounded">Unsaved</span>}
      </div>

      {imageUrl && (
        <img src={imageUrl} alt="" className="h-28 mb-3 rounded border border-slate-200 object-contain bg-slate-50" />
      )}

      <div className={`grid gap-3 ${bilingual ? 'md:grid-cols-2' : ''}`}>
        <div>
          {bilingual && <p className="text-[11px] text-slate-500 mb-1">English</p>}
          {input('en', en, r.default_en)}
        </div>
        {bilingual && (
          <div>
            <p className="text-[11px] text-slate-500 mb-1">ខ្មែរ (Khmer)</p>
            {input('km', km, r.default_km || r.default_en)}
          </div>
        )}
      </div>

      {r.help && <p className="text-xs text-slate-500 mt-2">{r.help}</p>}
      {warnings.length > 0 && (
        <p className="text-xs text-amber-700 mt-2">
          Keep {warnings.join(', ')} in the text: the store fills it in automatically.
        </p>
      )}

      {canEdit && (
        <div className="flex flex-wrap gap-2 mt-3">
          <button onClick={onSave} disabled={!dirty || busy} className={`${btn} bg-slate-900 text-white disabled:opacity-30`}>
            <Save size={12} /> {busy ? 'Saving…' : 'Save'}
          </button>
          {dirty && (
            <button onClick={onDiscard} className={`${btn} border border-slate-200 text-slate-700 hover:bg-slate-50`}>
              <Undo2 size={12} /> Discard
            </button>
          )}
          {r.type === 'image' && (
            <label className={`${btn} border border-slate-200 text-slate-700 hover:bg-slate-50 cursor-pointer ${busy ? 'opacity-50 pointer-events-none' : ''}`}>
              <UploadCloud size={12} /> Upload image
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => { onUpload(e.target.files?.[0]); e.target.value = ''; }}
              />
            </label>
          )}
          {overridden && (
            <button onClick={onReset} disabled={busy} className={`${btn} border border-slate-200 text-slate-700 hover:bg-slate-50`}>
              <RotateCcw size={12} /> Reset to default
            </button>
          )}
          {TEXT_TYPES.includes(r.type) && r.value_en !== '' && (
            <button
              onClick={onBlank}
              disabled={busy}
              className={`${btn} border border-slate-200 text-slate-500 hover:bg-slate-50`}
              title="Save an empty value: optional text such as trust lines is hidden on the store"
            >
              <EyeOff size={12} /> Show nothing
            </button>
          )}
        </div>
      )}
    </div>
  );
}

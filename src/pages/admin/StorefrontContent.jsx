// @ts-nocheck
// Storefront content editor. The customer storefront reads its editable text, images, links
// and section switches from the `site_content` table (see the storefront's docs/ADMIN_CONTENT.md).
// A saved value of null means "use the storefront's built-in default"; '' means "show nothing".
//
// The default view lists only the sections staff normally change (GROUPS below), in the order
// they appear on the store. "All settings" shows every row of site_content.
import React, { useEffect, useMemo, useState } from 'react';
import { Save, Search, RotateCcw, EyeOff, UploadCloud, ShieldAlert, Undo2, ChevronLeft, SlidersHorizontal } from 'lucide-react';
import { useAdminAccess } from '@/lib/useAdminAccess';
import { fetchSiteContent, updateContent, updateStoreSettings, uploadSiteAsset } from '@/lib/site-content-api';
import StorefrontPreview from '@/components/admin/StorefrontPreview';
import PastEventsManager from '@/components/admin/PastEventsManager';
import { storeAsset } from '@/lib/store-asset';

const TEXT_TYPES = ['text', 'textarea', 'markdown', 'list', 'url'];

// The scent homepage (storefront src/components/store/noir/NoirCollection.jsx). Its text and
// pictures are the home.scents.* rows; a few rarely changed screen-reader labels stay in
// "All settings".
const S = (name) => `home.scents.${name}`;
const SCENTS = [['apple', 'Green Apple'], ['lemon', 'Lemon'], ['lychee', 'Lychee'], ['passion', 'Passion']];

// Fields come from site_content (`key`) or from the store_settings row (`store`: column name).
// `hide: true` means an empty box hides the item on the store instead of using the default.
// `builtIn: true` (pictures) means an empty value shows the store's built-in illustration.
const PAGES = [
  {
    id: 'home',
    title: 'Homepage',
    groups: [
      {
        title: 'Scent homepage',
        hint: 'The homepage with the four scents. Turn it off to show the original homepage instead (see Original homepage).',
        toggle: S('enabled'),
        toggleLabels: ['Shown on store', 'Off: original homepage shown'],
        fields: [
          { key: S('extra_sections'), label: 'Also show the original homepage sections below the scents', hint: 'Shows the sections that are switched on under Original homepage.' },
        ],
      },
      {
        title: 'Welcome banner',
        preview: 'scent_hero',
        hint: 'The first slide at the top of the homepage. The next four slides show each scent (edit them below).',
        fields: [
          { key: S('hero_image'), label: 'Picture', hint: 'Wide picture, about 1944 × 809 px. The text sits over its left side.' },
          { key: S('homecare'), label: 'Small label above the heading' },
          { key: S('product'), label: 'Heading (product name)', hint: 'Also shown on the product tiles. In English the last word goes on a second line in italics.' },
          { key: S('tagline'), label: 'Text under the heading' },
          { key: S('shopAll'), label: 'Button text' },
          { key: S('finder'), label: 'Scent finder button text', hint: 'Also used beside the collection heading and at the top of the finder.' },
          { key: S('details'), label: 'Button on each scent slide' },
        ],
      },
      ...SCENTS.map(([k, name]) => ({
        title: name,
        preview: `scent_${k}`,
        hint: `The ${name} slide, product tile and quick view.`,
        collapsed: true,
        fields: [
          { key: S(k), label: 'Name' },
          { key: S(`${k}Hint`), label: 'Short description', hint: 'Under the name in the row of fruit pictures.' },
          { key: S(`${k}Desc`), label: 'Description', hint: 'On the scent slide and in the quick view.' },
          { key: S(`${k}_photo`), label: 'Scent picture', builtIn: true, hint: 'Square. On the product tile and the Scent tab of the quick view.' },
          { key: S(`${k}_splash`), label: 'Splash picture', builtIn: true, hint: '4:3. On this scent\'s slide, when a shopper points at the tile, and on the Splash tab.' },
          { key: S(`${k}_bottle`), label: 'Bottle picture', hint: 'Square bottle photo on the Bottle tab of the quick view.' },
        ],
      })),
      {
        title: 'The Collection',
        preview: 'scent_collection',
        hint: 'The four product tiles. Prices, sale prices and stock come from Products and Campaigns.',
        fields: [
          { key: S('collection_title'), label: 'Heading', hint: 'In English the last word is shown in italics.' },
          { key: S('vol'), label: 'Bottle size' },
          { key: S('view'), label: 'Label shown when pointing at a tile' },
          { key: S('out'), label: 'Out of stock note' },
          { key: S('format'), label: 'Line after each description in the quick view' },
          { key: S('order'), label: 'Quick view button when in stock' },
          { key: S('check'), label: 'Quick view button when out of stock' },
          { key: S('styled'), label: 'Quick view tab: scent picture' },
          { key: S('campaign'), label: 'Quick view tab: splash picture' },
          { key: S('bottle'), label: 'Quick view tab: bottle picture' },
        ],
      },
      {
        title: 'Scent finder',
        preview: 'scent_finder',
        hint: 'Two questions that suggest a scent. Opens from the homepage and from Find your scent in the menu.',
        fields: [
          { key: S('quizQ'), label: 'First question' },
          { key: S('fresh'), label: 'First answer (leads to Green Apple or Lemon)' },
          { key: S('sweet'), label: 'Second answer (leads to Lychee or Passion)' },
          { key: S('secondQ'), label: 'Second question' },
          { key: S('tart'), label: 'Answer for Green Apple' },
          { key: S('citrus'), label: 'Answer for Lemon' },
          { key: S('floral'), label: 'Answer for Lychee' },
          { key: S('tropical'), label: 'Answer for Passion' },
          { key: S('recommendation'), label: 'Label above the suggested scent' },
          { key: S('again'), label: 'Try again button' },
          { key: S('back'), label: 'Back button' },
        ],
      },
      {
        title: 'Our story',
        preview: 'scent_story',
        hint: 'Picture and text about the company, with a link to the company profile PDF.',
        fields: [
          { key: S('story_image'), label: 'Picture', hint: 'Square picture on the left.' },
          { key: S('story'), label: 'Small label above the heading' },
          { key: S('storyTitle'), label: 'Heading' },
          { key: S('intro'), label: 'First paragraph' },
          { key: S('storyBody'), label: 'Second paragraph' },
          { key: S('profile'), label: 'Company profile link text' },
          { key: S('pdf'), label: 'Note beside the link' },
        ],
      },
      {
        title: 'Wholesale banner',
        preview: 'scent_trade',
        hint: 'Dark banner at the bottom of the homepage. The button opens the wholesale application page.',
        fields: [
          { key: S('trade_image'), label: 'Background picture' },
          { key: S('trade'), label: 'Small label above the heading' },
          { key: S('tradeTitle'), label: 'Heading' },
          { key: S('tradeBody'), label: 'Text' },
          { key: S('apply'), label: 'Button text' },
        ],
      },
      {
        title: 'Saved scents',
        hint: 'Shoppers tap the heart on a tile to save a scent on their device.',
        collapsed: true,
        fields: [
          { key: S('saved'), label: 'Title of the saved list' },
          { key: S('noSaved'), label: 'Text when nothing is saved' },
          { key: S('browse'), label: 'Button under the list' },
          { key: S('add'), label: 'Heart button name for screen readers (save)' },
          { key: S('remove'), label: 'Heart button name for screen readers (remove)' },
          { key: S('savedMsg'), label: 'Message after saving' },
          { key: S('removedMsg'), label: 'Message after removing' },
        ],
      },
    ],
  },
  {
    id: 'home_classic',
    title: 'Original homepage',
    note: 'These sections are the original homepage. The store shows them when Scent homepage is off, or below the scents when "Also show the original homepage sections" is on.',
    groups: [
      {
        title: 'Welcome banner',
        preview: 'hero',
        hint: 'The big text over the slideshow at the top of the original homepage. Slide images are in General Setup → Slider.',
        toggle: 'home.hero.enabled',
        fields: [
          { key: 'home.hero.heading', label: 'Heading' },
          { key: 'home.hero.subheading', label: 'Text under the heading' },
          { key: 'home.hero.button_text', label: 'Button text' },
          { key: 'home.hero.button_link', label: 'Button link', hint: 'A page on the store such as /shop, or a full web address.' },
        ],
      },
      {
        title: 'Featured products',
        preview: 'featured',
        hint: 'Row of featured products.',
        toggle: 'home.featured.enabled',
        fields: [
          { key: 'home.featured', label: 'Small label above the heading' },
          { key: 'home.the_edit', label: 'Heading' },
        ],
      },
      {
        title: 'Categories',
        preview: 'categories',
        hint: 'Category tiles.',
        toggle: 'home.categories.enabled',
        fields: [
          { key: 'home.departments', label: 'Small label above the heading' },
          { key: 'home.browse_by_category', label: 'Heading' },
        ],
      },
      {
        title: 'Promotion banner',
        preview: 'promo',
        hint: 'Full-width picture with a heading and a button.',
        toggle: 'home.promo.enabled',
        fields: [
          { key: 'home.promo.image', label: 'Picture' },
          { key: 'home.promo.subheading', label: 'Small label above the heading' },
          { key: 'home.promo.heading', label: 'Heading' },
          { key: 'home.promo.button_text', label: 'Button text' },
          { key: 'home.promo.button_link', label: 'Button link', hint: 'A page on the store such as /shop, or a full web address.' },
        ],
      },
      {
        title: 'Best sellers',
        preview: 'best_sellers',
        hint: 'Row of best-selling products.',
        toggle: 'home.best_sellers.enabled',
        fields: [
          { key: 'home.most_coveted', label: 'Small label above the heading' },
          { key: 'home.cult_favorites', label: 'Heading' },
        ],
      },
    ],
  },
  {
    id: 'about',
    title: 'About page',
    groups: [
      {
        title: 'Top of the page',
        preview: 'about_top',
        fields: [
          { key: 'about.about', label: 'Small label above the heading' },
          { key: 'about.heading', label: 'Heading' },
          { key: 'about.text', label: 'Text', multiline: true },
          { key: 'about.image', label: 'Picture' },
        ],
      },
      {
        title: 'Story / principles',
        preview: 'principles',
        hint: 'A heading and three short points side by side.',
        toggle: 'about.principles.enabled',
        fields: [
          { key: 'about.principles', label: 'Small label above the heading' },
          { key: 'about.principles.heading', label: 'Heading' },
          { key: 'about.principles.1_title', label: 'Point 1 title' },
          { key: 'about.principles.1_text', label: 'Point 1 text', multiline: true },
          { key: 'about.principles.2_title', label: 'Point 2 title' },
          { key: 'about.principles.2_text', label: 'Point 2 text', multiline: true },
          { key: 'about.principles.3_title', label: 'Point 3 title' },
          { key: 'about.principles.3_text', label: 'Point 3 text', multiline: true },
        ],
      },
      {
        title: 'Past exhibitions',
        preview: 'archive',
        toggle: 'about.archive.enabled',
        extra: 'events',
        fields: [
          { key: 'about.archive', label: 'Small label above the heading' },
          { key: 'about.past_exhibitions_and_pop_ups', label: 'Heading' },
        ],
      },
      {
        title: 'Closing banner',
        preview: 'about_cta',
        hint: 'The large heading and button at the bottom of the page.',
        toggle: 'about.cta.enabled',
        fields: [
          { key: 'about.cta.heading', label: 'Heading' },
          { key: 'about.cta.button_text', label: 'Button text' },
          { key: 'about.cta.button_link', label: 'Button link', hint: 'A page on the store such as /shop, or a full web address.' },
        ],
      },
    ],
  },
  {
    id: 'contact',
    title: 'Contact page',
    groups: [
      {
        title: 'Top of the page',
        preview: 'contact_top',
        fields: [
          { key: 'contact.get_in_touch', label: 'Small label above the heading' },
          { key: 'contact.contact', label: 'Heading' },
          { key: 'contact.for_orders_wholesale_or_general_enquirie', label: 'Text', multiline: true },
        ],
      },
      {
        title: 'Contact details',
        preview: 'contact_details',
        hint: 'Also shown in the footer and on the legal pages.',
        fields: [
          { store: 'contact_email', label: 'Email' },
          { store: 'contact_phone', label: 'Telephone' },
          { store: 'contact_address', label: 'Address', multiline: true },
          { key: 'contact.email', label: 'Label for email', hint: 'Also the label of the email box in the message form.' },
          { key: 'contact.telephone', label: 'Label for telephone' },
          { key: 'contact.address', label: 'Label for address' },
        ],
      },
      {
        title: 'Message form',
        preview: 'contact_form',
        fields: [
          { key: 'contact.name', label: 'Name box label' },
          { key: 'contact.subject', label: 'Subject box label' },
          { key: 'contact.message', label: 'Message box label' },
          { key: 'contact.send_message', label: 'Button text' },
          { key: 'contact.message_received_we_will_respond_shortly', label: 'Message after sending' },
          { key: 'contact.failed_to_send_message_please_try', label: 'Message if sending fails' },
        ],
      },
    ],
  },
  {
    id: 'footer',
    title: 'Footer',
    groups: [
      {
        title: 'Newsletter',
        preview: 'newsletter',
        hint: 'The dark sign-up block above the footer links.',
        toggle: 'footer.newsletter.enabled',
        fields: [
          { key: 'footer.newsletter', label: 'Small label above the heading' },
          { key: 'footer.join', label: 'Heading', hint: 'The store name is added after it, e.g. “JOIN NOIR MTD.”' },
          { key: 'footer.be_the_first_to_hear_about', label: 'Text' },
          { key: 'footer.newsletter_placeholder', label: 'Text inside the email box' },
          { key: 'footer.subscribe', label: 'Button text' },
          { key: 'footer.newsletter_sign_up_coming_soon', label: 'Note under the email box' },
        ],
      },
      {
        title: 'Store name and contact',
        preview: 'footer',
        fields: [
          { key: 'store.name', label: 'Store name', hint: 'Used across the whole store, not only the footer.' },
          { key: 'footer.beauty_and_skincare_curated_by_noir', label: 'Short description under the name' },
          { store: 'contact_phone', label: 'Telephone' },
          { store: 'contact_email', label: 'Email' },
          { key: 'footer.all_rights_reserved', label: 'Copyright text', hint: '“© year store name —” is added in front.' },
        ],
      },
      {
        title: 'Social media',
        preview: 'footer',
        hint: 'Full links to your pages. Leave a box empty to hide that icon.',
        fields: [
          { key: 'social.instagram', label: 'Instagram', hide: true },
          { key: 'social.facebook', label: 'Facebook', hide: true },
          { key: 'social.telegram', label: 'Telegram', hide: true },
          { key: 'social.tiktok', label: 'TikTok', hide: true },
        ],
      },
      {
        title: 'Footer menu names',
        preview: 'footer',
        hint: 'The names of the links in the three footer columns.',
        collapsed: true,
        fields: [
          { key: 'footer.shop', label: 'Column 1 title' },
          { key: 'footer.all_products', label: 'All products link' },
          { key: 'footer.new_arrivals', label: 'New arrivals link' },
          { key: 'footer.best_sellers', label: 'Best sellers link' },
          { key: 'footer.company', label: 'Column 2 title' },
          { key: 'footer.about', label: 'About link' },
          { key: 'footer.contact', label: 'Contact link' },
          { key: 'footer.wholesale', label: 'Wholesale link' },
          { key: 'footer.legal', label: 'Column 3 title' },
          { key: 'footer.privacy', label: 'Privacy link' },
          { key: 'footer.terms', label: 'Terms link' },
          { key: 'footer.shipping', label: 'Shipping link' },
          { key: 'footer.returns', label: 'Returns link' },
        ],
      },
    ],
  },
];

// Keys whose empty box means "hide" rather than "use the default"
const HIDE_WHEN_EMPTY = new Set(PAGES.flatMap((p) => p.groups.flatMap((g) => g.fields.filter((f) => f.hide).map((f) => f.key))));

const isSet = (v) => v !== null && v !== undefined;
const placeholdersIn = (s) => String(s || '').match(/\{\w+\}/g) || [];
const inputCls = 'w-full border border-slate-200 rounded-md px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-slate-200 disabled:bg-slate-50';
const btn = 'inline-flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-md';

export default function StorefrontContent() {
  const { hasPermission } = useAdminAccess();
  const canRead = hasPermission('settings', 'read');
  const canEdit = hasPermission('settings', 'update');

  const [rows, setRows] = useState([]);
  const [store, setStore] = useState({}); // store_settings row (contact details)
  const [drafts, setDrafts] = useState({}); // site_content key -> { en, km }
  const [storeDrafts, setStoreDrafts] = useState({}); // store_settings column -> value
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [page, setPage] = useState(PAGES[0].id); // a PAGES id, or 'all'
  const [busy, setBusy] = useState({});
  const [notice, setNotice] = useState(null); // { text, tone }
  const [previewLang, setPreviewLang] = useState('en');

  useEffect(() => {
    if (!canRead) return;
    (async () => {
      setLoading(true);
      try {
        const { rows, store } = await fetchSiteContent();
        setRows(rows);
        setStore(store);
      } catch (e) {
        setError(e.message);
      }
      setLoading(false);
    })();
  }, [canRead]);

  const flash = (text, tone = 'ok') => {
    setNotice({ text, tone });
    setTimeout(() => setNotice(null), 3500);
  };

  const byKey = useMemo(() => Object.fromEntries(rows.map((r) => [r.key, r])), [rows]);

  // --- site_content values ---
  // Saved value shown in the box. Normally an unsaved value shows as '' (the default appears as
  // grey placeholder). For "empty hides" fields the box shows what the store really uses, so an
  // empty box always means hidden.
  const saved = (r, lang) =>
    r[`value_${lang}`] ?? (HIDE_WHEN_EMPTY.has(r.key) ? r[`default_${lang}`] ?? '' : '');
  const current = (r, lang) => {
    const d = drafts[r.key];
    if (d && d[lang] !== undefined) return d[lang];
    return saved(r, lang);
  };
  const isDirty = (r) => {
    const d = drafts[r.key];
    if (!d) return false;
    return ['en', 'km'].some((l) => d[l] !== undefined && (d[l] || '') !== (saved(r, l) || ''));
  };
  const setDraft = (key, lang, value) => setDrafts((p) => ({ ...p, [key]: { ...p[key], [lang]: value } }));
  const discard = (key) => setDrafts((p) => { const n = { ...p }; delete n[key]; return n; });

  // --- store_settings values ---
  const storeValue = (col) => storeDrafts[col] ?? store[col] ?? '';
  const storeDirty = (col) => storeDrafts[col] !== undefined && storeDrafts[col] !== (store[col] ?? '');
  const setStoreDraft = (col, value) => setStoreDrafts((p) => ({ ...p, [col]: value }));
  const discardStore = (col) => setStoreDrafts((p) => { const n = { ...p }; delete n[col]; return n; });

  // --- previews ---
  // The text the store shows for `key`, using the same fallbacks as its t()/setting():
  // saved (or edited) value → built-in default; Khmer falls back to the Khmer default, then English.
  const previewText = (key, lang, after) => {
    const r = byKey[key];
    if (!r) return '';
    const get = (l) => (after ? current(r, l) : saved(r, l));
    const has = (x) => x !== null && x !== undefined && x !== '';
    const en = get('en');
    if (HIDE_WHEN_EMPTY.has(key)) return en || ''; // empty means hidden
    if (lang === 'km' && r.translatable) {
      const km = get('km');
      if (has(km)) return km;
      if (has(r.default_km)) return r.default_km;
    }
    return has(en) ? en : r.default_en || '';
  };
  const previewStore = (col, after) => (after ? storeValue(col) : store[col] ?? '');

  const dirtyRows = rows.filter(isDirty);
  const dirtyStoreCols = Object.keys(storeDrafts).filter(storeDirty);
  const dirtyCount = dirtyRows.length + dirtyStoreCols.length;

  // Warn before leaving the page with unsaved edits
  useEffect(() => {
    if (!dirtyCount) return;
    const onBeforeUnload = (e) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [dirtyCount]);

  // Writes value_en / value_km. null = use default, '' = show nothing.
  const write = async (key, values, { quiet = false } = {}) => {
    setBusy((b) => ({ ...b, [key]: true }));
    const { row, error } = await updateContent(key, values);
    setBusy((b) => ({ ...b, [key]: false }));
    if (error) { flash(error, 'error'); return false; }
    setRows((rs) => rs.map((r) => (r.key === key ? row : r)));
    discard(key);
    if (!quiet) flash('Saved. The store shows it within about 5 minutes.');
    return true;
  };

  // An empty box saves null (use the default), or '' for fields where empty means "hide".
  const save = (r, opts) => {
    const empty = HIDE_WHEN_EMPTY.has(r.key) ? '' : null;
    const v = (lang) => { const s = current(r, lang); return s === '' ? empty : s; };
    return write(r.key, { value_en: v('en'), value_km: r.translatable ? v('km') : null }, opts);
  };

  const saveStore = async (cols) => {
    if (!cols.length) return true;
    const payload = Object.fromEntries(cols.map((c) => [c, storeDrafts[c]]));
    const { row, error } = await updateStoreSettings(payload);
    if (error) { flash(error, 'error'); return false; }
    setStore(row);
    cols.forEach(discardStore);
    return true;
  };

  const saveMany = async (contentRows, storeCols) => {
    let ok = 0;
    for (const r of contentRows) if (await save(r, { quiet: true })) ok++;
    const storeOk = await saveStore(storeCols);
    const total = contentRows.length + (storeCols.length ? 1 : 0);
    ok += storeCols.length && storeOk ? 1 : 0;
    if (ok === total) flash('Saved. The store shows it within about 5 minutes.');
    else flash(`Saved ${ok} of ${total}. Check the boxes still marked unsaved.`, 'error');
  };

  const saveAll = () => saveMany(dirtyRows, dirtyStoreCols);

  const upload = async (key, file) => {
    if (!file) return;
    setBusy((b) => ({ ...b, [key]: true }));
    try {
      setDraft(key, 'en', await uploadSiteAsset(key, file));
      flash('Picture uploaded. Press Save to put it on the store.');
    } catch (e) {
      flash(`Upload failed: ${e.message}`, 'error');
    } finally {
      setBusy((b) => ({ ...b, [key]: false }));
    }
  };

  const toggleSection = async (key, on) => {
    if (await write(key, { value_en: on ? 'true' : 'false', value_km: null }, { quiet: true })) {
      flash(on ? 'Section is shown on the store.' : 'Section is hidden from the store.');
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

  const ctx = {
    byKey, canEdit, busy, current, isDirty, setDraft, discard, write, save,
    storeValue, storeDirty, setStoreDraft, discardStore, saveMany, upload, toggleSection,
    previewText, previewStore, previewLang, setPreviewLang,
  };
  const activePage = PAGES.find((p) => p.id === page);
  const dirtyInPage = (p) =>
    p.groups.some((g) => g.fields.some((f) => (f.store ? storeDirty(f.store) : byKey[f.key] && isDirty(byKey[f.key]))));

  return (
    <div className="max-w-6xl space-y-4">
      {/* Toolbar */}
      <div className="bg-white border border-slate-200 rounded-lg px-4 sm:px-5 py-4 flex flex-wrap items-center gap-3">
        <div className="mr-auto">
          <h2 className="text-base font-semibold text-slate-900">Storefront content</h2>
          <p className="text-xs text-slate-500">
            Change the text and pictures on the customer store. An empty box uses the text shown in grey.
          </p>
        </div>
        {canEdit && (
          <button
            onClick={saveAll}
            disabled={!dirtyCount}
            className="inline-flex items-center gap-2 bg-slate-900 text-white text-sm px-4 py-2 rounded-md disabled:opacity-40"
          >
            <Save size={14} /> Save all{dirtyCount ? ` (${dirtyCount})` : ''}
          </button>
        )}
      </div>

      {!canEdit && (
        <div className="bg-amber-50 border border-amber-200 text-amber-800 px-4 py-2.5 rounded-lg text-sm">
          Read only: your role can view storefront settings but not change them.
        </div>
      )}

      {notice && (
        <div className={`fixed bottom-4 right-4 left-4 sm:left-auto sm:bottom-6 sm:right-6 z-50 rounded-md text-sm px-4 py-2.5 shadow-lg text-white ${notice.tone === 'error' ? 'bg-red-600' : 'bg-slate-900'}`}>
          {notice.text}
        </div>
      )}

      {page === 'all' ? (
        <AllSettings ctx={ctx} rows={rows} onBack={() => setPage(PAGES[0].id)} />
      ) : (
        <div className="flex flex-col md:flex-row gap-3 md:gap-4 md:items-start">
          <nav className="flex md:block overflow-x-auto md:overflow-visible md:w-52 shrink-0 bg-white border border-slate-200 rounded-lg p-1 md:p-0 md:py-2 md:sticky md:top-20">
            {PAGES.map((p) => (
              <button
                key={p.id}
                onClick={() => setPage(p.id)}
                className={`shrink-0 md:w-full text-left px-4 py-2.5 text-sm whitespace-nowrap rounded md:rounded-none flex items-center justify-between gap-2 ${
                  p.id === page ? 'bg-slate-100 text-slate-900 font-medium' : 'text-slate-600 hover:bg-slate-50'
                }`}
              >
                {p.title}
                {dirtyInPage(p) && <span className="w-1.5 h-1.5 rounded-full bg-amber-500" title="Unsaved changes" />}
              </button>
            ))}
            <div className="shrink-0 md:border-t border-slate-100 md:mt-2 md:pt-2 flex">
              <button
                onClick={() => setPage('all')}
                className="md:w-full text-left px-4 py-2 text-xs text-slate-400 hover:text-slate-700 whitespace-nowrap flex items-center gap-2"
              >
                <SlidersHorizontal size={12} /> All settings (advanced)
              </button>
            </div>
          </nav>

          <div className="flex-1 min-w-0 space-y-4">
            <PageNote page={activePage} byKey={byKey} />
            {activePage.groups.map((g) => (
              <GroupCard key={g.title} group={g} ctx={ctx} />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

const isOn = (row) => !!row && (row.value_en ?? row.default_en) === 'true';
const hasRows = (group, byKey) => !!(group.toggle && byKey[group.toggle]) || group.fields.some((f) => f.store || byKey[f.key]);

// Notes at the top of a page: what the page is, whether the store shows it, missing settings.
function PageNote({ page, byKey }) {
  if (!page.groups.some((g) => hasRows(g, byKey))) {
    return (
      <div className="bg-amber-50 border border-amber-200 text-amber-800 px-4 py-3 rounded-lg text-sm">
        These settings are not in the database yet. Run supabase/sql/site_content_seed.sql from the storefront project in the
        Supabase SQL Editor, then reload this page.
      </div>
    );
  }
  if (page.id !== 'home_classic') return null;
  const scent = byKey[S('enabled')];
  const visible = !scent || !isOn(scent) || isOn(byKey[S('extra_sections')]);
  return (
    <div className={`border px-4 py-3 rounded-lg text-sm ${visible ? 'bg-white border-slate-200 text-slate-600' : 'bg-amber-50 border-amber-200 text-amber-800'}`}>
      {page.note}
      {!visible && <strong className="block mt-1 font-medium">Not on the store right now: the scent homepage is shown instead.</strong>}
    </div>
  );
}

// One section of a storefront page, e.g. "Promotion banner", with its own Save button.
function GroupCard({ group, ctx }) {
  const { byKey, canEdit, busy, isDirty, storeDirty, saveMany, toggleSection } = ctx;
  const fields = group.fields.filter((f) => f.store || byKey[f.key]);
  const toggleRow = group.toggle && byKey[group.toggle];
  const shown = toggleRow ? isOn(toggleRow) : true;
  const [onLabel, offLabel] = group.toggleLabels || ['Shown on store', 'Hidden'];

  const dirtyRows = fields.filter((f) => f.key && isDirty(byKey[f.key])).map((f) => byKey[f.key]);
  const dirtyCols = [...new Set(fields.filter((f) => f.store && storeDirty(f.store)).map((f) => f.store))];
  const dirty = dirtyRows.length + dirtyCols.length > 0;
  const saving = fields.some((f) => f.key && busy[f.key]);
  const [open, setOpen] = useState(!group.collapsed);
  const [compare, setCompare] = useState('after'); // 'before' = what the store shows now

  if (!fields.length && !toggleRow) return null; // settings not seeded yet

  return (
    <section className={`bg-white border rounded-lg ${dirty ? 'border-amber-400' : 'border-slate-200'}`}>
      <header className="flex flex-wrap items-start gap-3 px-4 sm:px-5 py-4 border-b border-slate-100">
        <div className="mr-auto min-w-0">
          <h3 className="text-sm font-semibold text-slate-900">{group.title}</h3>
          {group.hint && <p className="text-xs text-slate-500 mt-0.5">{group.hint}</p>}
        </div>
        {group.collapsed && (
          <button onClick={() => setOpen((o) => !o)} className={`${btn} border border-slate-200 text-slate-700 hover:bg-slate-50 shrink-0`}>
            {open ? 'Close' : 'Edit'}
          </button>
        )}
        {toggleRow && (
          <Switch
            on={shown}
            disabled={!canEdit || busy[group.toggle]}
            onChange={(on) => toggleSection(group.toggle, on)}
            label={shown ? onLabel : offLabel}
          />
        )}
      </header>

      {(open || dirty) && group.preview && (
        <div className="px-4 sm:px-5 pt-4">
          <div className="flex flex-wrap items-center gap-2 mb-2">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 mr-auto">
              {dirty && compare === 'after' ? 'Preview after saving' : 'On the store now'}
            </p>
            {dirty && (
              <Segmented
                value={compare}
                onChange={setCompare}
                options={[{ value: 'before', label: 'On the store now' }, { value: 'after', label: 'After saving' }]}
              />
            )}
            <Segmented
              value={ctx.previewLang}
              onChange={ctx.setPreviewLang}
              options={[{ value: 'en', label: 'English' }, { value: 'km', label: 'ខ្មែរ' }]}
            />
          </div>
          <StorefrontPreview
            kind={group.preview}
            lang={ctx.previewLang}
            hidden={!shown}
            v={(key) => ctx.previewText(key, ctx.previewLang, compare === 'after')}
            sv={(col) => ctx.previewStore(col, compare === 'after')}
          />
        </div>
      )}

      {(open || dirty) && (
        <div className={`px-4 sm:px-5 py-4 space-y-4 ${toggleRow && !shown ? 'opacity-50' : ''}`}>
          {fields.map((f) => (
            <SimpleField key={f.key || `store:${f.store}`} field={f} ctx={ctx} />
          ))}
          {group.extra === 'events' && (
            <div className="pt-4 border-t border-slate-100">
              <PastEventsManager canEdit={canEdit} />
            </div>
          )}
        </div>
      )}

      {canEdit && dirty && (
        <footer className="flex items-center gap-2 px-4 sm:px-5 py-3 border-t border-slate-100 bg-amber-50/40 rounded-b-lg">
          <button
            onClick={() => saveMany(dirtyRows, dirtyCols)}
            disabled={saving}
            className={`${btn} bg-slate-900 text-white disabled:opacity-40`}
          >
            <Save size={12} /> {saving ? 'Saving…' : 'Save changes'}
          </button>
          <button
            onClick={() => { dirtyRows.forEach((r) => ctx.discard(r.key)); dirtyCols.forEach(ctx.discardStore); }}
            className={`${btn} border border-slate-200 text-slate-700 hover:bg-white`}
          >
            <Undo2 size={12} /> Discard
          </button>
        </footer>
      )}
    </section>
  );
}

function SimpleField({ field: f, ctx }) {
  const { byKey, canEdit, busy, current, isDirty, setDraft, write, storeValue, setStoreDraft, upload } = ctx;

  // store_settings field: one value, no default
  if (f.store) {
    const value = storeValue(f.store);
    return (
      <div>
        <label className="block text-xs font-medium text-slate-700 mb-1">{f.label}</label>
        {f.multiline ? (
          <textarea rows={2} className={inputCls} value={value} disabled={!canEdit} onChange={(e) => setStoreDraft(f.store, e.target.value)} />
        ) : (
          <input type="text" className={inputCls} value={value} disabled={!canEdit} onChange={(e) => setStoreDraft(f.store, e.target.value)} />
        )}
      </div>
    );
  }

  const r = byKey[f.key];
  const en = current(r, 'en');
  const km = current(r, 'km');
  const overridden = isSet(r.value_en) || isSet(r.value_km);
  const multiline = f.multiline || ['textarea', 'markdown', 'list'].includes(r.type);
  const bilingual = r.translatable;

  const missing = (value, def) => (value ? placeholdersIn(def).filter((p) => !value.includes(p)) : []);
  const warnings = [...new Set([...missing(en, r.default_en), ...(bilingual ? missing(km, r.default_km) : [])])];

  const box = (lang, value, placeholder) =>
    multiline ? (
      <textarea
        rows={r.type === 'markdown' ? 10 : 3}
        className={inputCls}
        value={value}
        disabled={!canEdit}
        placeholder={placeholder || ''}
        onChange={(e) => setDraft(r.key, lang, e.target.value)}
      />
    ) : (
      <input
        type={r.type === 'number' ? 'number' : 'text'}
        className={inputCls}
        value={value}
        disabled={!canEdit}
        placeholder={placeholder || ''}
        onChange={(e) => setDraft(r.key, lang, e.target.value)}
      />
    );

  // "Use default" only makes sense where empty means default and a value is saved
  const canReset = canEdit && overridden && !f.hide && !isDirty(r);

  // On/off setting: saved at once, like a section switch.
  if (r.type === 'boolean') {
    const on = isOn(r);
    return (
      <div className="flex flex-wrap items-center gap-3">
        <div className="mr-auto min-w-0">
          <p className="text-xs font-medium text-slate-700">{f.label}</p>
          {f.hint && <p className="text-[11px] text-slate-500 mt-0.5">{f.hint}</p>}
        </div>
        <Switch on={on} disabled={!canEdit || busy[r.key]} onChange={(v) => ctx.toggleSection(r.key, v)} label={on ? 'On' : 'Off'} />
      </div>
    );
  }

  if (r.type === 'image') {
    const url = storeAsset(en || r.default_en);
    return (
      <div>
        <label className="block text-xs font-medium text-slate-700 mb-1">{f.label}</label>
        <div className="flex flex-wrap items-end gap-3">
          {url ? (
            <img src={url} alt="" className="h-32 max-w-full sm:max-w-xs rounded border border-slate-200 object-contain bg-slate-50" />
          ) : (
            <div className="h-32 w-48 rounded border border-dashed border-slate-300 flex items-center justify-center text-center px-3 text-xs text-slate-400">
              {f.builtIn ? 'Built-in illustration (see the preview)' : 'No picture'}
            </div>
          )}
          {canEdit && (
            <div className="flex flex-col gap-2">
              <label className={`${btn} border border-slate-200 text-slate-700 hover:bg-slate-50 cursor-pointer ${busy[r.key] ? 'opacity-50 pointer-events-none' : ''}`}>
                <UploadCloud size={12} /> {busy[r.key] ? 'Uploading…' : 'Change picture'}
                <input type="file" accept="image/*" className="hidden" onChange={(e) => { upload(r.key, e.target.files?.[0]); e.target.value = ''; }} />
              </label>
              {canReset && (r.default_en || f.builtIn) && (
                <button onClick={() => write(r.key, { value_en: null, value_km: null })} className={`${btn} text-slate-500 hover:text-slate-800`}>
                  <RotateCcw size={12} /> {r.default_en ? 'Use default picture' : 'Use built-in illustration'}
                </button>
              )}
            </div>
          )}
        </div>
        {f.hint && <p className="text-[11px] text-slate-500 mt-1">{f.hint}</p>}
      </div>
    );
  }

  return (
    <div>
      <div className="flex items-center gap-2 mb-1">
        <label className="text-xs font-medium text-slate-700">{f.label}</label>
        {canReset && (
          <button
            onClick={() => write(r.key, { value_en: null, value_km: null })}
            className="ml-auto text-[11px] text-slate-400 hover:text-slate-700 inline-flex items-center gap-1"
            title={`Go back to: ${r.default_en || '(empty)'}`}
          >
            <RotateCcw size={10} /> Use default
          </button>
        )}
      </div>
      <div className={`grid gap-2 ${bilingual ? 'md:grid-cols-2' : ''}`}>
        <div>
          {bilingual && <p className="text-[10px] uppercase tracking-wide text-slate-400 mb-0.5">English</p>}
          {box('en', en, r.default_en)}
        </div>
        {bilingual && (
          <div>
            <p className="text-[10px] uppercase tracking-wide text-slate-400 mb-0.5">ខ្មែរ Khmer</p>
            {box('km', km, r.default_km || en || r.default_en)}
          </div>
        )}
      </div>
      {f.hint && <p className="text-[11px] text-slate-500 mt-1">{f.hint}</p>}
      {warnings.length > 0 && (
        <p className="text-[11px] text-amber-700 mt-1">Keep {warnings.join(', ')} in the text: the store fills it in automatically.</p>
      )}
    </div>
  );
}

function Segmented({ value, onChange, options }) {
  return (
    <div className="inline-flex rounded-md border border-slate-200 overflow-hidden text-[11px]">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          onClick={() => onChange(o.value)}
          className={`px-2.5 py-1 ${value === o.value ? 'bg-slate-900 text-white' : 'bg-white text-slate-600 hover:bg-slate-50'}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

function Switch({ on, disabled, onChange, label }) {
  return (
    <button type="button" disabled={disabled} onClick={() => onChange(!on)} className="inline-flex items-center gap-2 text-xs text-slate-600 disabled:opacity-60 shrink-0">
      <span className={`relative w-10 h-6 rounded-full transition-colors ${on ? 'bg-slate-900' : 'bg-slate-300'}`}>
        <span className={`absolute top-1 w-4 h-4 bg-white rounded-full transition-all ${on ? 'left-5' : 'left-1'}`} />
      </span>
      {label}
    </button>
  );
}

// ---------------------------------------------------------------------------
// Advanced: every row of site_content, grouped by its section, with search.
function AllSettings({ ctx, rows, onBack }) {
  const [search, setSearch] = useState('');
  const [section, setSection] = useState(rows[0]?.section || '');

  const sections = useMemo(() => {
    const counts = {};
    rows.forEach((r) => { counts[r.section] = (counts[r.section] || 0) + 1; });
    return Object.entries(counts);
  }, [rows]);

  const q = search.trim().toLowerCase();
  const visible = rows.filter((r) =>
    q
      ? [r.key, r.label, r.default_en, r.default_km, r.value_en, r.value_km].some((v) => String(v || '').toLowerCase().includes(q))
      : r.section === section
  );

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <button onClick={onBack} className={`${btn} border border-slate-200 bg-white text-slate-700 hover:bg-slate-50`}>
          <ChevronLeft size={12} /> Back to simple view
        </button>
        <p className="text-xs text-slate-500 mr-auto">All {rows.length} settings the store reads, including legal pages, checkout and account screens.</p>
        <div className="relative w-full sm:w-auto">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={`Search all ${rows.length} items…`}
            className="border border-slate-200 rounded-md pl-8 pr-3 py-2 text-sm w-full sm:w-64 bg-white focus:outline-none focus:ring-2 focus:ring-slate-200"
          />
        </div>
      </div>

      <div className="flex flex-col md:flex-row gap-3 md:gap-4 md:items-start">
        {!q && (
          <nav className="flex md:block overflow-x-auto md:w-52 shrink-0 bg-white border border-slate-200 rounded-lg p-1 md:p-0 md:py-2 md:sticky md:top-20 md:max-h-[calc(100vh-6rem)] md:overflow-y-auto">
            {sections.map(([name, count]) => (
              <button
                key={name}
                onClick={() => setSection(name)}
                className={`shrink-0 md:w-full text-left px-4 py-2 text-sm whitespace-nowrap rounded md:rounded-none flex items-center justify-between gap-2 ${
                  name === section ? 'bg-slate-100 text-slate-900 font-medium' : 'text-slate-600 hover:bg-slate-50'
                }`}
              >
                <span className="truncate">{name}</span>
                <span className="text-xs text-slate-400">{count}</span>
              </button>
            ))}
          </nav>
        )}
        <div className="flex-1 min-w-0 space-y-3">
          {q && <p className="text-xs text-slate-500">{visible.length} results for “{search}”</p>}
          {visible.map((r) => (
            <AdvancedField key={r.key} row={r} showSection={!!q} ctx={ctx} />
          ))}
          {!visible.length && <p className="text-sm text-slate-500 py-8 text-center">Nothing found.</p>}
        </div>
      </div>
    </div>
  );
}

function AdvancedField({ row: r, showSection, ctx }) {
  const { canEdit, busy: busyMap, current, isDirty, setDraft, discard, write, save, upload } = ctx;
  const en = current(r, 'en');
  const km = current(r, 'km');
  const dirty = isDirty(r);
  const busy = !!busyMap[r.key];
  const title = r.label || r.default_en || r.key;
  const overridden = isSet(r.value_en) || isSet(r.value_km);
  const multiline = ['textarea', 'markdown', 'list'].includes(r.type);
  const bilingual = r.translatable && r.type !== 'boolean';
  const onChange = (lang, v) => setDraft(r.key, lang, v);

  const missing = (value, def) => (value ? placeholdersIn(def).filter((p) => !value.includes(p)) : []);
  const warnings = [...new Set([...missing(en, r.default_en), ...(r.translatable ? missing(km, r.default_km) : [])])];

  const input = (lang, value, placeholder) => {
    if (r.type === 'boolean') {
      const on = (value === '' ? r.default_en : value) === 'true';
      return <Switch on={on} disabled={!canEdit} onChange={(v) => onChange(lang, v ? 'true' : 'false')} label={on ? 'Shown' : 'Hidden'} />;
    }
    if (multiline) {
      return (
        <textarea
          rows={r.type === 'markdown' ? 12 : r.type === 'list' ? 6 : 3}
          className={`${inputCls} ${r.type === 'markdown' ? 'font-mono text-xs' : ''}`}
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
        className={inputCls}
        value={value}
        disabled={!canEdit}
        placeholder={placeholder || ''}
        onChange={(e) => onChange(lang, e.target.value)}
      />
    );
  };

  const imageUrl = r.type === 'image' ? storeAsset(en || r.default_en) : null;

  return (
    <div className={`bg-white border rounded-lg p-4 ${dirty ? 'border-amber-400' : 'border-slate-200'}`}>
      <div className="flex flex-wrap items-start gap-2 mb-3">
        <div className="mr-auto min-w-0">
          <p className="text-sm font-medium text-slate-900 truncate">{title}</p>
          <p className="text-[11px] text-slate-400 font-mono">{showSection ? `${r.section} · ` : ''}{r.key}</p>
        </div>
        {r.value_en === '' && !dirty && <span className="text-[10px] uppercase tracking-wide bg-slate-100 text-slate-600 px-2 py-0.5 rounded">Hidden</span>}
        {overridden && r.value_en !== '' && !dirty && <span className="text-[10px] uppercase tracking-wide bg-emerald-50 text-emerald-700 px-2 py-0.5 rounded">Edited</span>}
        {dirty && <span className="text-[10px] uppercase tracking-wide bg-amber-50 text-amber-700 px-2 py-0.5 rounded">Unsaved</span>}
      </div>

      {imageUrl && <img src={imageUrl} alt="" className="h-28 mb-3 rounded border border-slate-200 object-contain bg-slate-50" />}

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
      {warnings.length > 0 && <p className="text-xs text-amber-700 mt-2">Keep {warnings.join(', ')} in the text: the store fills it in automatically.</p>}

      {canEdit && (
        <div className="flex flex-wrap gap-2 mt-3">
          <button onClick={() => save(r)} disabled={!dirty || busy} className={`${btn} bg-slate-900 text-white disabled:opacity-30`}>
            <Save size={12} /> {busy ? 'Saving…' : 'Save'}
          </button>
          {dirty && (
            <button onClick={() => discard(r.key)} className={`${btn} border border-slate-200 text-slate-700 hover:bg-slate-50`}>
              <Undo2 size={12} /> Discard
            </button>
          )}
          {r.type === 'image' && (
            <label className={`${btn} border border-slate-200 text-slate-700 hover:bg-slate-50 cursor-pointer ${busy ? 'opacity-50 pointer-events-none' : ''}`}>
              <UploadCloud size={12} /> Upload image
              <input type="file" accept="image/*" className="hidden" onChange={(e) => { upload(r.key, e.target.files?.[0]); e.target.value = ''; }} />
            </label>
          )}
          {overridden && (
            <button onClick={() => write(r.key, { value_en: null, value_km: null })} disabled={busy} className={`${btn} border border-slate-200 text-slate-700 hover:bg-slate-50`}>
              <RotateCcw size={12} /> Reset to default
            </button>
          )}
          {TEXT_TYPES.includes(r.type) && r.value_en !== '' && (
            <button
              onClick={() => write(r.key, { value_en: '', value_km: r.translatable ? '' : null })}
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

// @ts-nocheck
// Small copies of the customer storefront's sections, used by the Storefront Content page to show
// how a section will look with the values being edited. They mirror the markup and classes of the
// storefront project (src/pages/Home.jsx, About.jsx, Contact.jsx, components/store/Footer.jsx):
// when a section's design changes there, update its preview here.
//
// Each preview is drawn at desktop width (DESIGN_WIDTH) and scaled down to fit the card.
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ArrowRight, ArrowUpRight, Instagram, Facebook, Send, Mail, Phone, MapPin } from 'lucide-react';

const DESIGN_WIDTH = 1280;

const MUTED = 'text-[#525252]';
const HAIRLINE = 'border-[#e5e5e5]';

// Khmer: the storefront switches to Kantumruy Pro and drops wide letter-spacing / uppercase
const PREVIEW_CSS = `
.store-preview { font-family: var(--font-body); color: #0a0a0a; line-height: 1.6; }
.store-preview[lang="km"] {
  --font-heading: 'Kantumruy Pro', ui-sans-serif, system-ui, sans-serif;
  --font-body: 'Kantumruy Pro', ui-sans-serif, system-ui, sans-serif;
  --font-display: 'Kantumruy Pro', ui-sans-serif, system-ui, sans-serif;
  --font-mono: 'Kantumruy Pro', ui-sans-serif, system-ui, sans-serif;
}
.store-preview[lang="km"] .font-display,
.store-preview[lang="km"] .label-mono,
.store-preview[lang="km"] [class*="tracking-"] { letter-spacing: normal; text-transform: none; }
.store-preview[lang="km"] .font-display { line-height: 1.3; }
`;

let assetsAdded = false;
function usePreviewAssets() {
  useEffect(() => {
    if (assetsAdded) return;
    assetsAdded = true;
    const style = document.createElement('style');
    style.textContent = PREVIEW_CSS;
    document.head.appendChild(style);
    const font = document.createElement('link');
    font.rel = 'stylesheet';
    font.href = 'https://fonts.googleapis.com/css2?family=Kantumruy+Pro:wght@300;400;500;600;700&display=swap';
    document.head.appendChild(font);
  }, []);
}

/** Draws children at desktop width and scales them to the available width. */
function Scaled({ children }) {
  const outer = useRef(null);
  const inner = useRef(null);
  const [scale, setScale] = useState(0.6);
  const [height, setHeight] = useState(0);

  useLayoutEffect(() => {
    const measure = () => {
      if (!outer.current || !inner.current) return;
      const s = outer.current.clientWidth / DESIGN_WIDTH;
      setScale(s);
      setHeight(inner.current.offsetHeight * s);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(outer.current);
    ro.observe(inner.current);
    return () => ro.disconnect();
  }, []);

  return (
    <div ref={outer} className="relative overflow-hidden" style={{ height }}>
      <div ref={inner} style={{ width: DESIGN_WIDTH, transform: `scale(${scale})`, transformOrigin: 'top left', position: 'absolute', top: 0, left: 0 }}>
        {children}
      </div>
    </div>
  );
}

const Eyebrow = ({ children, className = '' }) => (
  <p className={`label-mono ${MUTED} mb-3 ${className}`}>— {children}</p>
);

const ProductPlaceholders = ({ count = 4, tall = true }) => (
  <div className="grid gap-5" style={{ gridTemplateColumns: `repeat(${count}, minmax(0, 1fr))` }}>
    {Array.from({ length: count }).map((_, i) => (
      <div key={i}>
        <div className={`${tall ? 'aspect-[3/4]' : 'aspect-[4/5]'} bg-[#f5f5f5] flex items-center justify-center text-[#a3a3a3] text-sm`}>
          {i === 0 ? 'Products appear here' : ''}
        </div>
        {tall && (
          <>
            <div className="h-3 bg-[#f0f0f0] mt-4 w-2/3" />
            <div className="h-3 bg-[#f0f0f0] mt-2 w-1/4" />
          </>
        )}
      </div>
    ))}
  </div>
);

const TikTokIcon = (props) => (
  <svg viewBox="0 0 24 24" width={18} height={18} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...props}>
    <path d="M9 12a4 4 0 1 0 4 4V4a5 5 0 0 0 5 5" />
  </svg>
);

// --- sections --------------------------------------------------------------------------------
// `v(key)` gives the text the store would show for a site_content key, `sv(column)` a
// store_settings value.

const previews = {
  hero: ({ v }) => (
    <div className="flex flex-col items-center justify-center text-center py-16 px-6 bg-white">
      <h1 className="font-display text-4xl tracking-[-0.03em] max-w-4xl whitespace-pre-wrap">{v('home.hero.heading')}</h1>
      <p className={`${MUTED} mt-3 text-sm tracking-wider whitespace-pre-wrap`}>{v('home.hero.subheading')}</p>
      {v('home.hero.button_text') && (
        <div className="mt-8">
          <span className="inline-block bg-black text-white px-8 py-3.5 label-mono text-xs uppercase tracking-widest">{v('home.hero.button_text')}</span>
        </div>
      )}
    </div>
  ),

  featured: ({ v }) => (
    <section className="py-24 px-8 bg-white">
      <div className="flex items-end justify-between mb-10">
        <div>
          <Eyebrow>{v('home.featured')}</Eyebrow>
          <h2 className="font-display text-6xl tracking-[-0.04em]">{v('home.the_edit')}</h2>
        </div>
        <div className="flex items-center gap-2">
          <span className={`w-11 h-11 border ${HAIRLINE} flex items-center justify-center`}>←</span>
          <span className={`w-11 h-11 border ${HAIRLINE} flex items-center justify-center`}>→</span>
        </div>
      </div>
      <ProductPlaceholders />
    </section>
  ),

  categories: ({ v }) => (
    <section className={`border-y ${HAIRLINE} py-24 px-8 bg-white`}>
      <div className="mb-10">
        <Eyebrow>{v('home.departments')}</Eyebrow>
        <h2 className="font-display text-6xl tracking-[-0.04em]">{v('home.browse_by_category')}</h2>
      </div>
      <div className="grid grid-cols-4 gap-5">
        {['Category', 'Category', 'Category', 'Category'].map((c, i) => (
          <div key={i} className="relative aspect-[4/5] bg-[#e5e5e5] overflow-hidden">
            <div className="absolute inset-0 bg-gradient-to-t from-black/50 to-transparent" />
            <div className="absolute bottom-0 left-0 right-0 p-6 text-white flex items-end justify-between">
              <span className="font-display text-2xl tracking-[-0.04em]">{c}</span>
              <ArrowUpRight size={18} strokeWidth={1.5} />
            </div>
          </div>
        ))}
      </div>
    </section>
  ),

  promo: ({ v }) => {
    const image = v('home.promo.image');
    return (
      <section className="relative overflow-hidden">
        <div className="relative h-[620px] bg-[#262626]">
          {image && <img src={image} alt="" className="absolute inset-0 w-full h-full object-cover object-center" />}
          <div className="absolute inset-0 bg-black/40" />
          <div className="absolute inset-0 flex flex-col items-center justify-center text-center text-white px-6">
            <p className="label-mono text-white/80 mb-4">— {v('home.promo.subheading')}</p>
            <h2 className="font-display text-8xl tracking-[-0.05em] leading-[0.9] whitespace-pre-line">{v('home.promo.heading')}</h2>
            <span className="inline-flex items-center gap-2 mt-8 label-mono border border-white/50 px-6 py-3 text-white">
              {v('home.promo.button_text')} <ArrowRight size={14} />
            </span>
          </div>
        </div>
      </section>
    );
  },

  best_sellers: ({ v }) => (
    <section className="py-24 px-8 bg-white">
      <div className="flex items-end justify-between mb-10">
        <div>
          <Eyebrow>{v('home.most_coveted')}</Eyebrow>
          <h2 className="font-display text-6xl tracking-[-0.04em]">{v('home.cult_favorites')}</h2>
        </div>
        <span className="label-mono border-b border-[#0a0a0a] pb-1">View All</span>
      </div>
      <ProductPlaceholders count={3} />
    </section>
  ),

  about_top: ({ v }) => {
    const image = v('about.image');
    return (
      <section className={`grid grid-cols-2 min-h-[620px] border-b ${HAIRLINE} bg-white`}>
        <div className={`flex flex-col justify-center p-14 border-r ${HAIRLINE}`}>
          <p className={`label-mono ${MUTED} mb-4`}>— {v('about.about')}</p>
          <h1 className="font-display text-7xl tracking-[-0.05em] leading-[0.9] whitespace-pre-wrap">{v('about.heading')}</h1>
          {v('about.text') && <p className={`${MUTED} mt-6 max-w-md whitespace-pre-wrap`}>{v('about.text')}</p>}
        </div>
        <div className="relative bg-[#f5f5f5]">
          {image ? (
            <img src={image} alt="" className="absolute inset-0 w-full h-full object-cover" />
          ) : (
            <div className="absolute inset-0 flex items-center justify-center text-[#a3a3a3]">No picture</div>
          )}
        </div>
      </section>
    );
  },

  principles: ({ v }) => (
    <section className="py-24 px-8 bg-white">
      <div className="mb-12">
        <Eyebrow>{v('about.principles')}</Eyebrow>
        {v('about.principles.heading') && (
          <h2 className="font-display text-6xl tracking-[-0.04em] whitespace-pre-wrap">{v('about.principles.heading')}</h2>
        )}
      </div>
      <div className="grid grid-cols-3 gap-px bg-[#e5e5e5]">
        {[1, 2, 3].map((n) => (
          <div key={n} className="bg-white p-10">
            <p className={`font-mono text-sm ${MUTED} mb-6`}>0{n}</p>
            <h3 className="font-display text-2xl tracking-[-0.04em] mb-4">{v(`about.principles.${n}_title`)}</h3>
            <p className={`text-sm ${MUTED} leading-relaxed whitespace-pre-wrap`}>{v(`about.principles.${n}_text`)}</p>
          </div>
        ))}
      </div>
    </section>
  ),

  archive: ({ v }) => (
    <section className={`py-24 px-8 border-t ${HAIRLINE} bg-white`}>
      <div className="mb-12">
        <Eyebrow>{v('about.archive')}</Eyebrow>
        <h2 className="font-display text-6xl tracking-[-0.04em]">{v('about.past_exhibitions_and_pop_ups')}</h2>
      </div>
      <div className="grid grid-cols-3 gap-12">
        {[0, 1, 2].map((i) => (
          <div key={i}>
            <div className="aspect-[4/3] bg-[#f5f5f5] flex items-center justify-center text-[#a3a3a3] text-sm">{i === 0 ? 'Your events appear here' : ''}</div>
            <div className="h-5 bg-[#f0f0f0] mt-5 w-1/2" />
            <div className="h-3 bg-[#f0f0f0] mt-3 w-5/6" />
          </div>
        ))}
      </div>
    </section>
  ),

  about_cta: ({ v }) => (
    <section className={`border-t ${HAIRLINE} py-32 text-center px-6 bg-white`}>
      <h2 className="font-display text-7xl tracking-[-0.05em] leading-[0.95] whitespace-pre-wrap">{v('about.cta.heading')}</h2>
      <span className="inline-flex items-center gap-2 mt-10 label-mono border-b border-[#0a0a0a] pb-1">
        {v('about.cta.button_text')} <ArrowRight size={14} />
      </span>
    </section>
  ),

  contact_top: ({ v }) => (
    <div className="bg-white">
      <section className={`border-b ${HAIRLINE}`}>
        <div className="px-8 py-16">
          <Eyebrow>{v('contact.get_in_touch')}</Eyebrow>
          <h1 className="font-display text-7xl tracking-[-0.05em]">{v('contact.contact')}</h1>
        </div>
      </section>
      <div className="px-8 py-12">
        <p className={`${MUTED} max-w-sm`}>{v('contact.for_orders_wholesale_or_general_enquirie')}</p>
      </div>
    </div>
  ),

  contact_details: ({ v, sv }) => {
    const items = [
      { icon: Mail, label: v('contact.email'), value: sv('contact_email') },
      { icon: Phone, label: v('contact.telephone'), value: sv('contact_phone') },
      { icon: MapPin, label: v('contact.address'), value: sv('contact_address') },
    ].filter((c) => c.value);
    return (
      <div className="bg-white px-8 py-12 max-w-[620px] space-y-6">
        {items.map((c) => (
          <div key={c.label} className={`flex items-start gap-4 border-b ${HAIRLINE} pb-6`}>
            <c.icon size={18} strokeWidth={1.5} className="mt-1 shrink-0" />
            <div>
              <p className={`label-mono ${MUTED} text-[10px] mb-1`}>{c.label}</p>
              <p className="text-sm font-mono whitespace-pre-wrap">{c.value}</p>
            </div>
          </div>
        ))}
        {!items.length && <p className={MUTED}>No contact details: this block is hidden on the store.</p>}
      </div>
    );
  },

  contact_form: ({ v }) => {
    const input = `w-full border ${HAIRLINE} px-4 py-3 bg-white h-12`;
    return (
      <div className="bg-white px-8 py-12">
        <div className="max-w-[700px] space-y-5">
          <div className="grid grid-cols-2 gap-5">
            <div><p className={`label-mono ${MUTED} mb-2`}>{v('contact.name')}</p><div className={input} /></div>
            <div><p className={`label-mono ${MUTED} mb-2`}>{v('contact.email')}</p><div className={input} /></div>
          </div>
          <div><p className={`label-mono ${MUTED} mb-2`}>{v('contact.subject')}</p><div className={input} /></div>
          <div><p className={`label-mono ${MUTED} mb-2`}>{v('contact.message')}</p><div className={`${input} h-36`} /></div>
          <div className="w-full bg-[#0a0a0a] text-white py-4 label-mono flex items-center justify-center gap-2">
            {v('contact.send_message')} <ArrowRight size={14} />
          </div>
          <p className={`label-mono text-center ${MUTED}`}>— {v('contact.message_received_we_will_respond_shortly')}</p>
          <p className="text-center text-sm text-red-600">{v('contact.failed_to_send_message_please_try')}</p>
        </div>
      </div>
    );
  },

  newsletter: ({ v }) => (
    <div className="bg-[#0a0a0a] text-white px-8 py-20">
      <div className="grid grid-cols-2 gap-12 items-end">
        <div>
          <p className="label-mono text-xs text-slate-400 mb-6 tracking-widest uppercase">— {v('footer.newsletter')}</p>
          <h2 className="font-display text-6xl tracking-[-0.04em] leading-tight mb-6">
            {v('footer.join')}<br />{v('store.name')}.
          </h2>
          <p className="text-slate-400 text-sm max-w-md leading-relaxed">{v('footer.be_the_first_to_hear_about')}</p>
        </div>
        <div>
          <div className="relative opacity-50">
            <div className="w-full border-b border-slate-700 py-4 pr-32 font-mono text-sm text-slate-500">{v('footer.newsletter_placeholder')}</div>
            <span className="absolute right-0 top-1/2 -translate-y-1/2 label-mono text-xs tracking-widest uppercase flex items-center gap-2">
              {v('footer.subscribe')} <ArrowRight size={14} />
            </span>
          </div>
          <p className="label-mono text-[10px] text-slate-500 mt-3">{v('footer.newsletter_sign_up_coming_soon')}</p>
        </div>
      </div>
    </div>
  ),

  footer: ({ v, sv }) => {
    const storeName = v('store.name');
    const socials = [
      { name: 'Instagram', icon: Instagram, url: v('social.instagram') },
      { name: 'Facebook', icon: Facebook, url: v('social.facebook') },
      { name: 'Telegram', icon: Send, url: v('social.telegram') },
      { name: 'TikTok', icon: TikTokIcon, url: v('social.tiktok') },
    ].filter((s) => s.url);
    const col = 'label-mono text-[10px] text-slate-500 tracking-widest uppercase mb-6';
    return (
      <footer className="bg-[#0a0a0a] text-white pt-16 pb-10">
        <div className="px-8 grid grid-cols-4 gap-12 pb-16 border-b border-slate-900">
          <div>
            <h3 className="font-display text-lg tracking-[-0.02em] mb-4 uppercase">{storeName}</h3>
            <p className="text-slate-400 text-sm leading-relaxed max-w-xs">{v('footer.beauty_and_skincare_curated_by_noir')}</p>
          </div>
          <div>
            <h4 className={col}>{v('footer.shop')}</h4>
            <ul className="space-y-4 text-sm text-slate-300">
              <li>{v('footer.all_products')}</li><li>{v('footer.new_arrivals')}</li><li>{v('footer.best_sellers')}</li>
            </ul>
          </div>
          <div>
            <h4 className={col}>{v('footer.company')}</h4>
            <ul className="space-y-4 text-sm text-slate-300">
              <li>{v('footer.about')}</li><li>{v('footer.contact')}</li><li>{v('footer.wholesale') || 'Wholesale'}</li>
              <li className="pt-2 font-mono text-xs text-slate-400">{sv('contact_phone') || '096 665 6698'}</li>
              <li className="font-mono text-xs text-slate-400">{sv('contact_email') || 'noirmtd@gmail.com'}</li>
            </ul>
          </div>
          <div>
            <h4 className={col}>{v('footer.legal')}</h4>
            <ul className="space-y-4 text-sm text-slate-300">
              <li>{v('footer.privacy')}</li><li>{v('footer.terms')}</li><li>{v('footer.shipping')}</li><li>{v('footer.returns')}</li>
            </ul>
          </div>
        </div>
        <div className="px-8 pt-8 flex items-center justify-between gap-6">
          <p className="label-mono text-[10px] text-slate-500 tracking-widest uppercase">
            © {new Date().getFullYear()} {storeName} — {v('footer.all_rights_reserved')}
          </p>
          <div className="flex items-center gap-6 text-slate-400">
            {socials.map(({ name, icon: Icon }) => <Icon key={name} size={18} />)}
          </div>
        </div>
      </footer>
    );
  },
};

export const hasPreview = (kind) => !!previews[kind];

/**
 * A storefront section drawn with the given values.
 * @param {{ kind: string, v: (key: string) => string, sv: (column: string) => string, lang: 'en'|'km', hidden?: boolean }} props
 */
export default function StorefrontPreview({ kind, v, sv, lang, hidden }) {
  usePreviewAssets();
  const Preview = previews[kind];
  if (!Preview) return null;
  return (
    <div className="relative border border-slate-200 rounded-md overflow-hidden bg-white">
      <Scaled>
        <div className="store-preview" lang={lang}>
          <Preview v={v} sv={sv} />
        </div>
      </Scaled>
      {hidden && (
        <div className="absolute inset-0 bg-white/70 flex items-center justify-center">
          <span className="text-xs font-medium text-slate-600 bg-white border border-slate-200 rounded-full px-3 py-1 shadow-sm">
            Hidden on the store
          </span>
        </div>
      )}
    </div>
  );
}

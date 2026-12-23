// @ts-nocheck
// Reads and writes the storefront's editable content: the `site_content` table and the
// contact columns of `store_settings`. Used by the Storefront Content and Live Editor pages.
// A site_content value of null means "use the storefront's built-in default"; '' means "show nothing".
import { supabase } from '@/lib/supabase';

export const IMAGE_BUCKET = 'site-assets';
export const DENIED_MESSAGE = 'Not saved: your account has no permission to edit settings.';

/** site_content keys whose empty box means "hide it" rather than "use the default". */
export const hidesWhenEmpty = (key) => key.startsWith('social.');

/** store_settings columns the editors can change, keyed as the storefront tags them. */
export const STORE_FIELDS = {
  'store_settings.contact_email': { column: 'contact_email', label: 'Email' },
  'store_settings.contact_phone': { column: 'contact_phone', label: 'Telephone' },
  'store_settings.contact_address': { column: 'contact_address', label: 'Address', multiline: true },
};

export async function fetchSiteContent() {
  const [content, settings] = await Promise.all([
    supabase.from('site_content').select('*').order('section').order('ordering'),
    supabase.from('store_settings').select('*').eq('id', 1).maybeSingle(),
  ]);
  if (content.error) throw content.error;
  return { rows: content.data || [], store: settings.data || {} };
}

/** Updates one site_content row. Returns { row } or { error }. */
export async function updateContent(key, values) {
  const { data, error } = await supabase.from('site_content').update(values).eq('key', key).select();
  if (error) return { error: error.message };
  // RLS silently filters the update when the account lacks settings:update
  if (!data?.length) return { error: DENIED_MESSAGE };
  return { row: data[0] };
}

/** Updates columns of the store_settings row. Returns { row } or { error }. */
export async function updateStoreSettings(payload) {
  const { data, error } = await supabase.from('store_settings').update(payload).eq('id', 1).select();
  if (error) return { error: error.message };
  if (!data?.length) return { error: DENIED_MESSAGE };
  return { row: data[0] };
}

// Same compression the other admin pages use before uploading to site-assets
export const processImageToWebP = (file) =>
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

/** Compresses and uploads a picture for `key`; returns its public URL. Throws on failure. */
export async function uploadSiteAsset(key, file) {
  const processed = await processImageToWebP(file);
  const ext = (processed.name.split('.').pop() || 'webp').toLowerCase().replace(/[^a-z0-9]/g, '');
  const path = `${key.replace(/[^a-z0-9]+/gi, '_')}_${Date.now()}.${ext}`;
  const { error } = await supabase.storage.from(IMAGE_BUCKET).upload(path, processed);
  if (error) throw error;
  return supabase.storage.from(IMAGE_BUCKET).getPublicUrl(path).data.publicUrl;
}

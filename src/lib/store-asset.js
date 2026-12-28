// Pictures saved in site_content are either full addresses (uploads) or paths on the customer
// store such as /noir-home/assets/fruit.jpg (the store's built-in defaults). Paths only exist on
// the store's own domain, so the admin portal has to load them from there.
export const STORE_ORIGIN = String(import.meta.env.VITE_STOREFRONT_URL || 'https://noirmtd.com').replace(/\/+$/, '');

/** A loadable address for a storefront picture value. */
export const storeAsset = (url) => {
  const value = String(url || '').trim();
  if (!value) return '';
  return value.startsWith('/') && !value.startsWith('//') ? STORE_ORIGIN + value : value;
};

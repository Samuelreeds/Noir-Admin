// @ts-nocheck
import React, { useEffect, useState } from "react";
import { Link, Outlet, useNavigate, useLocation, useSearchParams } from "react-router-dom";
import { useAuth } from "@/lib/AuthContext";
import { useAdminAccess } from "@/lib/useAdminAccess";
import { 
  LayoutDashboard, ShoppingCart, CreditCard, Users, 
  Package, Settings, LogOut, ChevronDown, ChevronRight, FileText, Briefcase, Menu, X, UserCog, Megaphone, Warehouse, Store
} from "lucide-react";

export default function AdminLayout() {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const { user, logout } = useAuth();
  
  const [openMenus, setOpenMenus] = useState({ products: false, webSetting: true, staffAccess: true, b2b: false });
  const [mobileNavOpen, setMobileNavOpen] = useState(false); // sidebar drawer below the md breakpoint

  // Close the drawer after navigating
  useEffect(() => { setMobileNavOpen(false); }, [location.pathname, location.search]);

  // Keep the page behind the open drawer from scrolling
  useEffect(() => {
    if (!mobileNavOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = prev; };
  }, [mobileNavOpen]);

  const actualUser = user?.email ? user : user?.user;

  // Menu visibility follows the permissions actually mapped to the user's active role(s).
  // No email/owner bypass and no role-name bypass: SUPER_ADMIN sees what SUPER_ADMIN holds.
  const { hasPermission, isLoading: permsLoading } = useAdminAccess();
  const hasAccess = (/** @type {string} */ resource, /** @type {string} */ action = 'read') =>
    hasPermission(resource, action);
  const canSeeCustomers = hasAccess('customers') || hasAccess('users');
  const canSeeStaff = hasAccess('users');
  const canSeeRoles = hasAccess('roles') || hasAccess('roles', 'manage');
  const canSeeWarehouses = hasAccess('products') || hasAccess('inventory', 'transfer') || hasAccess('warehouses', 'manage');

  useEffect(() => {
    const handleKeyDown = (/** @type {KeyboardEvent} */ e) => {
      if (e.key === 'Escape') {
        if (mobileNavOpen) { setMobileNavOpen(false); return; }
        const activeTag = document.activeElement?.tagName?.toLowerCase();
        if (activeTag === 'input' || activeTag === 'textarea' || activeTag === 'select') return; 
        navigate(-1);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [navigate, mobileNavOpen]);

  const toggleMenu = (/** @type {string} */ key) => {
    setOpenMenus(prev => ({ ...prev, [key]: !prev[key] }));
  };

  // The page you are on is shown in black in the menu; its group opens and its heading turns bold.
  const { pathname } = location;
  const onPath = (/** @type {string} */ path) => pathname === path || pathname.startsWith(path + '/');
  const currentTab = searchParams.get('tab') || 'slider'; // Web Setup opens on the slider tab

  const ITEM_ACTIVE = 'bg-slate-900 text-white';
  const navItemClass = (/** @type {string} */ path, exact = false) => {
    const isActive = exact ? pathname === path : onPath(path);
    return `flex items-center gap-3 px-4 py-3 text-sm font-medium transition-colors ${
      isActive ? ITEM_ACTIVE : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
    }`;
  };
  const subClass = (/** @type {boolean} */ isActive) => `block px-12 py-2.5 text-sm transition-colors ${
    isActive ? `${ITEM_ACTIVE} font-semibold` : "text-slate-500 hover:bg-slate-100 hover:text-slate-900"
  }`;
  const isTabActive = (/** @type {string} */ tabName) => pathname === '/web-setup' && currentTab === tabName;
  const subItemClass = (/** @type {string} */ tabName) => subClass(isTabActive(tabName));
  const activeSubClass = (/** @type {string} */ path, /** @type {string[]} */ alsoPaths = []) => subClass(onPath(path) || alsoPaths.some(onPath));
  const current = (/** @type {boolean} */ isActive) => (isActive ? { 'aria-current': /** @type {'page'} */ ('page') } : {});

  const PRODUCT_LINKS = [
    { label: 'Product', path: '/products/product', also: ['/products'] },
    { label: 'Category', path: '/products/category' },
    { label: 'Product Type', path: '/products/product-type' },
    { label: 'Color', path: '/products/color' },
    { label: 'Size', path: '/products/size' },
    { label: 'Inventory', path: '/products/inventory' },
  ];
  const productActive = (/** @type {any} */ l) => onPath(l.path) || (l.also || []).includes(pathname);
  const groupActive = {
    b2b: onPath('/b2b'),
    products: PRODUCT_LINKS.some(productActive),
    staffAccess: ['/users', '/roles', '/activity-logs', '/security'].some(onPath),
    webSetting: ['/storefront-content', '/web-setup', '/advertisement', '/products/advertisement'].some(onPath),
  };
  const groupClass = (/** @type {boolean} */ isActive) => `w-full flex items-center justify-between px-4 py-3 text-sm transition-colors hover:bg-slate-100 ${
    isActive ? 'font-semibold text-slate-900' : 'font-medium text-slate-600'
  }`;

  // Open the group that holds the current page (other groups keep how you left them)
  useEffect(() => {
    const open = Object.keys(groupActive).filter((k) => groupActive[k]);
    if (open.length) setOpenMenus((prev) => open.every((k) => prev[k]) ? prev : { ...prev, ...Object.fromEntries(open.map((k) => [k, true])) });
  }, [pathname]);

  // Header title: the page's name as it appears in the menu
  const PAGE_TITLES = [
    ['/orders', 'Product Orders'], ['/payments', 'Payment History'], ['/pos', 'POS'], ['/warehouses', 'Warehouses'],
    ['/b2b/companies', 'B2B Portal / Companies'], ['/b2b/tiers', 'B2B Portal / Tiers'], ['/b2b/quotations', 'B2B Portal / Quotations'],
    ['/campaigns', 'Campaigns'], ['/reports', 'Reports & Exports'], ['/customers', 'Customers'],
    ['/products/product-type', 'Product Management / Product Type'], ['/products/product', 'Product Management / Product'],
    ['/products/category', 'Product Management / Category'], ['/products/color', 'Product Management / Color'],
    ['/products/size', 'Product Management / Size'], ['/products/inventory', 'Product Management / Inventory'],
    ['/products/advertisement', 'Web Setting / Popup Advertisement'], ['/products', 'Product Management / Product'],
    ['/users', 'Staff & Access / Staff accounts'], ['/roles', 'Staff & Access / Roles & permissions'],
    ['/activity-logs', 'Staff & Access / Activity log'], ['/security', 'Staff & Access / Security (2FA)'],
    ['/storefront-content', 'Web Setting / Storefront Content'], ['/advertisement', 'Web Setting / Popup Advertisement'],
    ['/web-setup', currentTab === 'shipping' ? 'Web Setting / Shipping & Checkout' : 'Web Setting / Homepage Slider'],
  ];
  const pageTitle = pathname === '/' ? 'Dashboard' : (PAGE_TITLES.find(([path]) => onPath(path))?.[1] || pathname.replace('/', '').replace('-', ' '));

  if (permsLoading) {
    return (
      <div className="min-h-screen bg-[#F8F9FA] flex items-center justify-center">
        <div className="w-8 h-8 border-4 border-slate-200 border-t-slate-800 rounded-full animate-spin"></div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F8F9FA] flex font-sans">
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 md:hidden" onClick={() => setMobileNavOpen(false)} aria-hidden="true" />
      )}
      <aside
        className={`w-64 max-w-[85vw] shrink-0 flex flex-col fixed inset-y-0 left-0 bg-white border-r border-slate-200 z-[60] md:z-50 transition-transform duration-200 md:translate-x-0 ${
          mobileNavOpen ? 'translate-x-0 shadow-xl' : '-translate-x-full'
        }`}
        aria-label="Main menu"
      >
        <div className="h-16 flex items-center justify-between px-6 border-b border-slate-200">
          <a href="/" className="flex items-center gap-2">
            <img src="/logo.png" alt="NOIR MTD Logo" className="h-8 w-auto object-contain" />
          </a>
          <button onClick={() => setMobileNavOpen(false)} className="md:hidden p-2 -mr-2 text-slate-500 hover:text-slate-900" aria-label="Close menu">
            <X size={20} />
          </button>
        </div>
        
        <nav className="flex-1 overflow-y-auto py-4 custom-scrollbar">
          
          <Link to="/" className={navItemClass("/", true)} {...current(pathname === "/")}>
            <LayoutDashboard size={18} /> Dashboard
          </Link>

          {hasAccess('orders') && (
            <Link to="/orders" className={navItemClass("/orders")} {...current(onPath('/orders'))}>
              <ShoppingCart size={18} /> Product Orders
            </Link>
          )}
          
          {hasAccess('orders') && (
            <Link to="/payments" className={navItemClass("/payments")} {...current(onPath('/payments'))}>
              <CreditCard size={18} /> Payment History
            </Link>
          )}

          {hasAccess('pos', 'manage') && (
            <Link to="/pos" className={navItemClass("/pos")} {...current(onPath('/pos'))}>
              <Store size={18} /> POS
            </Link>
          )}

          {canSeeWarehouses && (
            <Link to="/warehouses" className={navItemClass("/warehouses")} {...current(onPath('/warehouses'))}>
              <Warehouse size={18} /> Warehouses
            </Link>
          )}

          {/* B2B Management Section */}
          {hasAccess('b2b', 'manage') && (
            <div>
              <button onClick={() => toggleMenu('b2b')} aria-expanded={!!openMenus.b2b} className={groupClass(groupActive.b2b)}>
                <div className="flex items-center gap-3"><Briefcase size={18} /> B2B Portal</div>
                {openMenus.b2b ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
              </button>
              {openMenus.b2b && (
                <div className="bg-slate-50 py-1 border-y border-slate-100">
                  <Link to="/b2b/companies" className={activeSubClass('/b2b/companies')} {...current(onPath('/b2b/companies'))}>— Companies</Link>
                  <Link to="/b2b/tiers" className={activeSubClass('/b2b/tiers')} {...current(onPath('/b2b/tiers'))}>— Tiers</Link>
                  <Link to="/b2b/quotations" className={activeSubClass('/b2b/quotations')} {...current(onPath('/b2b/quotations'))}>— Quotations</Link>
                </div>
              )}
            </div>
          )}

          {(hasAccess('promotions') || hasAccess('promotions', 'manage')) && (
            <Link to="/campaigns" className={navItemClass("/campaigns")} {...current(onPath('/campaigns'))}>
              <Megaphone size={18} /> Campaigns
            </Link>
          )}

          {hasAccess('exports', 'execute') && (
            <Link to="/reports" className={navItemClass("/reports")} {...current(onPath('/reports'))}>
              <FileText size={18} /> Reports & Exports
            </Link>
          )}
          
          {canSeeCustomers && (
            <Link to="/customers" className={navItemClass("/customers")} {...current(onPath('/customers'))}>
              <Users size={18} /> Customer
            </Link>
          )}
          
          {hasAccess('products') && (
            <div>
              <button onClick={() => toggleMenu('products')} aria-expanded={!!openMenus.products} className={groupClass(groupActive.products)}>
                <div className="flex items-center gap-3"><Package size={18} /> Product Management</div>
                {openMenus.products ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
              </button>
              {openMenus.products && (
                <div className="bg-slate-50 py-1 border-y border-slate-100">
                  {PRODUCT_LINKS.map((l) => (
                    <Link key={l.path} to={l.path} className={subClass(productActive(l))} {...current(productActive(l))}>— {l.label}</Link>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Staff & Access: who can sign in to this portal and what they can do.
              Security (your own two-factor) is open to every staff member. */}
          <div>
            <button onClick={() => toggleMenu('staffAccess')} aria-expanded={!!openMenus.staffAccess} className={groupClass(groupActive.staffAccess)}>
              <div className="flex items-center gap-3"><UserCog size={18} /> Staff &amp; Access</div>
              {openMenus.staffAccess ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
            </button>
            {openMenus.staffAccess && (
              <div className="bg-slate-50 py-1 border-y border-slate-100">
                {canSeeStaff && <Link to="/users" className={activeSubClass('/users')} {...current(onPath('/users'))}>— Staff accounts</Link>}
                {canSeeRoles && <Link to="/roles" className={activeSubClass('/roles')} {...current(onPath('/roles'))}>— Roles &amp; permissions</Link>}
                {(canSeeStaff || canSeeRoles) && <Link to="/activity-logs" className={activeSubClass('/activity-logs')} {...current(onPath('/activity-logs'))}>— Activity log</Link>}
                <Link to="/security" className={activeSubClass('/security')} {...current(onPath('/security'))}>— Security (2FA)</Link>
              </div>
            )}
          </div>

          {hasAccess('settings') && (
            <div>
              <button onClick={() => toggleMenu('webSetting')} aria-expanded={!!openMenus.webSetting} className={groupClass(groupActive.webSetting)}>
                <div className="flex items-center gap-3"><Settings size={18} /> Web Setting</div>
                {openMenus.webSetting ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
              </button>
              {openMenus.webSetting && (
                <div className="bg-slate-50 py-1 border-y border-slate-100">
                  <Link to="/storefront-content" className={activeSubClass('/storefront-content')} {...current(onPath('/storefront-content'))}>— Storefront Content</Link>
                  <Link to="/web-setup?tab=slider" className={subItemClass('slider')} {...current(isTabActive('slider'))}>— Homepage Slider</Link>
                  <Link to="/advertisement" className={activeSubClass('/advertisement', ['/products/advertisement'])} {...current(onPath('/advertisement') || onPath('/products/advertisement'))}>— Popup Advertisement</Link>
                  <Link to="/web-setup?tab=shipping" className={subItemClass('shipping')} {...current(isTabActive('shipping'))}>— Shipping & Checkout</Link>
                </div>
              )}
            </div>
          )}

        </nav>
      </aside>

      <div className="flex-1 min-w-0 md:ml-64 flex flex-col min-h-screen">
        <header className="h-16 bg-white border-b border-slate-200 flex items-center justify-between gap-3 px-3 sm:px-6 sticky top-0 z-40">
           <div className="flex items-center gap-2 sm:gap-4 min-w-0">
             <button onClick={() => setMobileNavOpen(true)} className="md:hidden p-2 -ml-1 text-slate-700 hover:text-slate-900" aria-label="Open menu">
               <Menu size={22} />
             </button>
             <h1 className="text-base sm:text-lg font-semibold text-slate-800 uppercase truncate">
               {pageTitle}
             </h1>
           </div>
           <div className="flex items-center gap-4 text-sm shrink-0">
             <button 
               onClick={async () => {
                 try { await logout(); window.location.href = "/"; } catch (error) { console.error("Logout failed", error); window.location.href = "/"; }
               }} 
               className="flex items-center gap-2 text-slate-600 hover:text-slate-900 sm:ml-4 sm:border-l sm:pl-4 transition-colors"
               title="Sign out"
               aria-label="Sign out"
             >
               <LogOut size={16} /> <span className="text-xs hidden sm:inline max-w-[220px] truncate">{actualUser?.email}</span>
             </button>
           </div>
        </header>
        <main className="flex-1 min-w-0 p-3 sm:p-6 overflow-x-hidden">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
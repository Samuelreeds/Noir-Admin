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

  const navItemClass = (/** @type {string} */ path, exact = false) => {
    const isActive = exact ? location.pathname === path : location.pathname.startsWith(path);
    return `flex items-center gap-3 px-4 py-3 text-sm font-medium transition-colors ${
      isActive ? "bg-slate-100 text-slate-900 border-r-4 border-slate-900" : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
    }`;
  };

  const currentTab = searchParams.get('tab') || '';
  const subItemClass = (/** @type {string} */ tabName) => `block px-12 py-2.5 text-sm transition-colors ${
    location.pathname === '/web-setup' && currentTab === tabName ? "text-slate-900 font-semibold" : "text-slate-500 hover:text-slate-900"
  }`;
  
  const activeSubClass = (/** @type {string} */ path) => `block px-12 py-2.5 text-sm transition-colors ${
    location.pathname.startsWith(path) ? "text-slate-900 font-semibold" : "text-slate-500 hover:text-slate-900"
  }`;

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
          
          <Link to="/" className={navItemClass("/", true)}>
            <LayoutDashboard size={18} /> Dashboard
          </Link>

          {hasAccess('orders') && (
            <Link to="/orders" className={navItemClass("/orders")}>
              <ShoppingCart size={18} /> Product Orders
            </Link>
          )}
          
          {hasAccess('orders') && (
            <Link to="/payments" className={navItemClass("/payments")}>
              <CreditCard size={18} /> Payment History
            </Link>
          )}

          {hasAccess('pos', 'manage') && (
            <Link to="/pos" className={navItemClass("/pos")}>
              <Store size={18} /> POS
            </Link>
          )}

          {canSeeWarehouses && (
            <Link to="/warehouses" className={navItemClass("/warehouses")}>
              <Warehouse size={18} /> Warehouses
            </Link>
          )}

          {/* B2B Management Section */}
          {hasAccess('b2b', 'manage') && (
            <div>
              <button onClick={() => toggleMenu('b2b')} className="w-full flex items-center justify-between px-4 py-3 text-sm font-medium text-slate-600 hover:bg-slate-50">
                <div className="flex items-center gap-3"><Briefcase size={18} /> B2B Portal</div>
                {openMenus.b2b ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
              </button>
              {openMenus.b2b && (
                <div className="bg-slate-50 py-1 border-y border-slate-100">
                  <Link to="/b2b/companies" className={activeSubClass('/b2b/companies')}>— Companies</Link>
                  <Link to="/b2b/tiers" className={activeSubClass('/b2b/tiers')}>— Tiers</Link>
                  <Link to="/b2b/quotations" className={activeSubClass('/b2b/quotations')}>— Quotations</Link>
                </div>
              )}
            </div>
          )}

          {(hasAccess('promotions') || hasAccess('promotions', 'manage')) && (
            <Link to="/campaigns" className={navItemClass("/campaigns")}>
              <Megaphone size={18} /> Campaigns
            </Link>
          )}

          {hasAccess('exports', 'execute') && (
            <Link to="/reports" className={navItemClass("/reports")}>
              <FileText size={18} /> Reports & Exports
            </Link>
          )}
          
          {canSeeCustomers && (
            <Link to="/customers" className={navItemClass("/customers")}>
              <Users size={18} /> Customer
            </Link>
          )}
          
          {hasAccess('products') && (
            <div>
              <button onClick={() => toggleMenu('products')} className="w-full flex items-center justify-between px-4 py-3 text-sm font-medium text-slate-600 hover:bg-slate-50">
                <div className="flex items-center gap-3"><Package size={18} /> Product Management</div>
                {openMenus.products ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
              </button>
              {openMenus.products && (
                <div className="bg-slate-50 py-1 border-y border-slate-100">
                  {["Product", "Category", "Product Type", "Color", "Size", "Inventory"].map(sub => (
                    <Link key={sub} to={`/products/${sub.toLowerCase().replace(' ', '-')}`} className="block px-12 py-2.5 text-sm text-slate-500 hover:text-slate-900">— {sub}</Link>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Staff & Access: who can sign in to this portal and what they can do.
              Security (your own two-factor) is open to every staff member. */}
          <div>
            <button onClick={() => toggleMenu('staffAccess')} className="w-full flex items-center justify-between px-4 py-3 text-sm font-medium text-slate-600 hover:bg-slate-50">
              <div className="flex items-center gap-3"><UserCog size={18} /> Staff &amp; Access</div>
              {openMenus.staffAccess ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
            </button>
            {openMenus.staffAccess && (
              <div className="bg-slate-50 py-1 border-y border-slate-100">
                {canSeeStaff && <Link to="/users" className={activeSubClass('/users')}>— Staff accounts</Link>}
                {canSeeRoles && <Link to="/roles" className={activeSubClass('/roles')}>— Roles &amp; permissions</Link>}
                {(canSeeStaff || canSeeRoles) && <Link to="/activity-logs" className={activeSubClass('/activity-logs')}>— Activity log</Link>}
                <Link to="/security" className={activeSubClass('/security')}>— Security (2FA)</Link>
              </div>
            )}
          </div>

          {hasAccess('settings') && (
            <div>
              <button onClick={() => toggleMenu('webSetting')} className="w-full flex items-center justify-between px-4 py-3 text-sm font-medium text-slate-600 hover:bg-slate-50">
                <div className="flex items-center gap-3"><Settings size={18} /> Web Setting</div>
                {openMenus.webSetting ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
              </button>
              {openMenus.webSetting && (
                <div className="bg-slate-50 py-1 border-y border-slate-100">
                  <Link to="/storefront-content" className={activeSubClass('/storefront-content')}>— Storefront Content</Link>
                  <Link to="/web-setup?tab=slider" className={subItemClass('slider')}>— Homepage Slider</Link>
                  <Link to="/advertisement" className={activeSubClass('/advertisement')}>— Popup Advertisement</Link>
                  <Link to="/web-setup?tab=shipping" className={subItemClass('shipping')}>— Shipping & Checkout</Link>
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
               {location.pathname === "/" ? "Dashboard" : location.pathname.replace('/', '').replace('-', ' ')}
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
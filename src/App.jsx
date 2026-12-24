import { Toaster } from "@/components/ui/toaster"
import { QueryClientProvider } from '@tanstack/react-query'
import { queryClientInstance } from '@/lib/query-client'
import { BrowserRouter as Router, Route, Routes, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from '@/lib/AuthContext';
import UserNotRegisteredError from '@/components/UserNotRegisteredError';
import ScrollToTop from './components/ScrollToTop';

// --- ADMIN IMPORTS ONLY ---
import AdminLayout from '@/components/admin/AdminLayout';
import AdminDashboard from '@/pages/admin/Dashboard';
import AdminOrders from '@/pages/admin/Orders';
import AdminCustomers from '@/pages/admin/Customers';
import AdminPaymentHistory from '@/pages/admin/PaymentHistory';
import AdminCategories from '@/pages/admin/Categories';
import AdminProductTypes from '@/pages/admin/ProductTypes';
import AdminProducts from '@/pages/admin/Products';
import AdminAdvertisement from '@/pages/admin/Advertisement';
import AdminColors from '@/pages/admin/Colors';
import AdminSizes from '@/pages/admin/Sizes';
import AdminInventory from '@/pages/admin/Inventory';
import AdminWebSetup from '@/pages/admin/WebSetup';
import AdminStorefrontContent from '@/pages/admin/StorefrontContent';
import AdminRoles from '@/pages/admin/Roles';
import AdminCreateRole from '@/pages/admin/CreateRole';
import AdminUsers from '@/pages/admin/Users';
import AdminActivityLogs from '@/pages/admin/ActivityLogs';
import AdminSecurity from '@/pages/admin/Security';
import AdminReports from '@/pages/admin/Reports';

// --- B2B IMPORTS ---
import AdminB2BCompanies from '@/pages/admin/B2BCompanies';
import AdminB2BPriceLists from '@/pages/admin/B2BPriceLists';
import AdminB2BQuotations from '@/pages/admin/B2BQuotations';
import AdminCampaigns from '@/pages/admin/Campaigns';
import AdminWarehouses from '@/pages/admin/Warehouses';
import AdminPosSales from '@/pages/admin/PosSales';

// Auth Imports
import Login from '@/pages/Login';
import SetPassword from '@/pages/SetPassword';

import {initGlobalErrorMonitor, AppErrorBoundary } from '@/lib/error-monitor';
import { useAdminAccess } from '@/lib/useAdminAccess';

initGlobalErrorMonitor();

const AdminApp = () => {
  const { isLoadingAuth, authError, navigateToLogin } = useAuth();
  const { userId, isStaff, isLoading: accessLoading, isError: accessError, refetch } = useAdminAccess();

  if (isLoadingAuth || accessLoading) {
    return (
      <div className="fixed inset-0 flex items-center justify-center">
        <div className="w-8 h-8 border-4 border-slate-200 border-t-slate-800 rounded-full animate-spin"></div>
      </div>
    );
  }

  if (authError) {
    if (authError.type === 'user_not_registered') return <UserNotRegisteredError />;
    if (authError.type === 'auth_required') {
      navigateToLogin();
      return null;
    }
  }

  // Couldn't verify access (e.g. network error): don't sign the user out, let them retry
  if (userId && accessError) {
    return (
      <div className="fixed inset-0 flex flex-col items-center justify-center gap-3 text-sm text-slate-600">
        <p>Could not verify your admin access.</p>
        <button onClick={() => refetch()} className="px-4 py-2 rounded-md bg-slate-800 text-white">Retry</button>
      </div>
    );
  }

  // Only users with an active admin role assignment get the admin UI.
  // Everyone else goes to the login screen (which signs non-staff out).
  if (!userId || !isStaff) {
    return (
      <Routes>
        <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>
    );
  }

  // Admin Routes - Base path is now "/" instead of "/admin"
  return (
    <Routes>
      <Route path="/" element={<AdminLayout />}>
        <Route index element={<AdminDashboard />} />
        
        {/* B2B Routes */}
        <Route path="b2b/companies" element={<AdminB2BCompanies />} />
        <Route path="b2b/tiers" element={<AdminB2BPriceLists />} />
        <Route path="b2b/price-lists" element={<Navigate to="/b2b/tiers" replace />} /> {/* old link */}
        <Route path="b2b/quotations" element={<AdminB2BQuotations />} />

        <Route path="campaigns" element={<AdminCampaigns />} />
        <Route path="warehouses" element={<AdminWarehouses />} />
        <Route path="pos" element={<AdminPosSales />} />

        <Route path="products" element={<AdminProducts />} />
        <Route path="products/inventory" element={<AdminInventory />} />
        <Route path="products/size" element={<AdminSizes />} />
        <Route path="products/color" element={<AdminColors />} />
        <Route path="advertisement" element={<AdminAdvertisement />} />
        <Route path="products/advertisement" element={<AdminAdvertisement />} /> {/* old link */}
        <Route path="products/product" element={<AdminProducts />} />
        <Route path="products/product-type" element={<AdminProductTypes />} />
        <Route path="products/category" element={<AdminCategories />} />
        <Route path="customers" element={<AdminCustomers />} />
        <Route path="payments" element={<AdminPaymentHistory />} />
        <Route path="orders" element={<AdminOrders />} />
        <Route path="reports" element={<AdminReports />} />
        <Route path="web-setup" element={<AdminWebSetup />} />
        <Route path="storefront-content" element={<AdminStorefrontContent />} />
        <Route path="roles" element={<AdminRoles />} />
        <Route path="roles/create" element={<AdminCreateRole />} />
        <Route path="roles/:id" element={<AdminCreateRole />} />
        <Route path="permissions" element={<Navigate to="/roles" replace />} /> {/* merged into Roles */}
        <Route path="users" element={<AdminUsers />} />
        <Route path="activity-logs" element={<AdminActivityLogs />} />
        <Route path="security" element={<AdminSecurity />} />
      </Route>
      
      {/* Catch-all to redirect back to dashboard */}
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
};

export default function App() {
  return (
    <AppErrorBoundary>
      <AuthProvider>
        <QueryClientProvider client={queryClientInstance}>
          <Router>
            <ScrollToTop />
            <Routes>
              <Route path="/login" element={<Login />} />
              <Route path="/set-password" element={<SetPassword />} />
              <Route path="/*" element={<AdminApp />} />
            </Routes>
          </Router>
          <Toaster />
        </QueryClientProvider>
      </AuthProvider>
    </AppErrorBoundary>
  )
}
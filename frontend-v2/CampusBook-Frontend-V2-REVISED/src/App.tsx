import { Navigate, Route, Routes } from "react-router-dom";
import { Layout } from "./components/layout";
import { RequireAuth } from "./components/guards";
import { HomePage } from "./pages/HomePage";
import { CatalogPage, DiscoverPage, SearchPage } from "./pages/BrowsePages";
import { BookDetailPage, ListingDetailPage } from "./pages/BookListingPages";
import { AuthPage } from "./pages/AuthPage";
import { CartPage, CheckoutPage } from "./pages/CartCheckoutPages";
import {
  AccountPage,
  NotificationsPage,
  UnavailableFeaturePage,
  VerificationPage,
} from "./pages/AccountPages";
import { OrderDetailPage, OrdersPage } from "./pages/OrderPages";
import {
  NewListingPage,
  SellerDashboardPage,
  SellerListingEditorPage,
  SellerListingsPage,
  SellerOrdersPage,
  SellerPayoutsPage,
} from "./pages/SellerPages";
import { SourcingPage } from "./pages/SourcingPage";
import {
  AdminCancellationsPage,
  AdminDashboardPage,
  AdminDisputesPage,
  AdminListingsPage,
  AdminOrdersPage,
  AdminPaymentsPage,
  AdminRefundsPage,
  AdminReportsPage,
  AdminUsersPage,
  AdminVerificationsPage,
} from "./pages/AdminPages";
import {
  AdminAuditPage,
  AdminCatalogPage,
  AdminSettingsPage,
  AdminSourcingPage,
} from "./pages/AdminSystemPages";
import {
  AboutPage,
  CommunityChatPage,
  NotFoundPage,
  PublicProfilePage,
  SupportPage,
} from "./pages/StaticPages";

export default function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<HomePage />} />

        <Route path="search" element={<SearchPage />} />
        <Route path="catalog" element={<CatalogPage />} />
        <Route path="discover" element={<DiscoverPage />} />
        <Route path="books/:id" element={<BookDetailPage />} />
        <Route path="listings/:id" element={<ListingDetailPage />} />

        <Route path="auth" element={<AuthPage />} />
        <Route path="login" element={<Navigate to="/auth" replace />} />
        <Route path="register" element={<Navigate to="/auth" replace />} />

        <Route path="cart" element={<CartPage />} />
        <Route
          path="checkout"
          element={
            <RequireAuth>
              <CheckoutPage />
            </RequireAuth>
          }
        />

        <Route
          path="sourcing"
          element={
            <RequireAuth>
              <SourcingPage />
            </RequireAuth>
          }
        />

        <Route
          path="account"
          element={
            <RequireAuth>
              <AccountPage />
            </RequireAuth>
          }
        />
        <Route
          path="account/orders"
          element={
            <RequireAuth>
              <OrdersPage />
            </RequireAuth>
          }
        />
        <Route
          path="account/orders/:id"
          element={
            <RequireAuth>
              <OrderDetailPage />
            </RequireAuth>
          }
        />
        <Route
          path="account/verification"
          element={
            <RequireAuth>
              <VerificationPage />
            </RequireAuth>
          }
        />
        <Route
          path="account/notifications"
          element={
            <RequireAuth>
              <NotificationsPage />
            </RequireAuth>
          }
        />
        <Route
          path="account/book-requests"
          element={
            <RequireAuth>
              <SourcingPage />
            </RequireAuth>
          }
        />
        <Route
          path="account/wishlist"
          element={
            <RequireAuth>
              <UnavailableFeaturePage kind="wishlist" />
            </RequireAuth>
          }
        />
        <Route
          path="account/chats"
          element={
            <RequireAuth>
              <UnavailableFeaturePage kind="chat" />
            </RequireAuth>
          }
        />
        <Route
          path="account/reviews"
          element={
            <RequireAuth>
              <UnavailableFeaturePage kind="reviews" />
            </RequireAuth>
          }
        />
        <Route
          path="account/sessions"
          element={
            <RequireAuth>
              <UnavailableFeaturePage kind="sessions" />
            </RequireAuth>
          }
        />

        <Route
          path="seller"
          element={
            <RequireAuth>
              <SellerDashboardPage />
            </RequireAuth>
          }
        />
        <Route
          path="seller/listings"
          element={
            <RequireAuth>
              <SellerListingsPage />
            </RequireAuth>
          }
        />
        <Route
          path="seller/listings/new"
          element={
            <RequireAuth>
              <NewListingPage />
            </RequireAuth>
          }
        />
        <Route
          path="seller/listings/:id"
          element={
            <RequireAuth>
              <SellerListingEditorPage />
            </RequireAuth>
          }
        />
        <Route
          path="seller/orders"
          element={
            <RequireAuth>
              <SellerOrdersPage />
            </RequireAuth>
          }
        />
        <Route
          path="seller/payouts"
          element={
            <RequireAuth>
              <SellerPayoutsPage />
            </RequireAuth>
          }
        />

        <Route
          path="admin"
          element={
            <RequireAuth admin>
              <AdminDashboardPage />
            </RequireAuth>
          }
        />
        <Route
          path="admin/verifications"
          element={
            <RequireAuth admin>
              <AdminVerificationsPage />
            </RequireAuth>
          }
        />
        <Route
          path="admin/cancellations"
          element={
            <RequireAuth admin>
              <AdminCancellationsPage />
            </RequireAuth>
          }
        />
        <Route
          path="admin/refunds"
          element={
            <RequireAuth admin>
              <AdminRefundsPage />
            </RequireAuth>
          }
        />
        <Route
          path="admin/disputes"
          element={
            <RequireAuth admin>
              <AdminDisputesPage />
            </RequireAuth>
          }
        />
        <Route
          path="admin/reports"
          element={
            <RequireAuth admin>
              <AdminReportsPage />
            </RequireAuth>
          }
        />
        <Route
          path="admin/listings"
          element={
            <RequireAuth admin>
              <AdminListingsPage />
            </RequireAuth>
          }
        />
        <Route
          path="admin/payments"
          element={
            <RequireAuth admin>
              <AdminPaymentsPage />
            </RequireAuth>
          }
        />
        <Route
          path="admin/orders"
          element={
            <RequireAuth admin>
              <AdminOrdersPage />
            </RequireAuth>
          }
        />
        <Route
          path="admin/users"
          element={
            <RequireAuth admin>
              <AdminUsersPage />
            </RequireAuth>
          }
        />
        <Route
          path="admin/catalog"
          element={
            <RequireAuth admin>
              <AdminCatalogPage />
            </RequireAuth>
          }
        />
        <Route
          path="admin/sourcing"
          element={
            <RequireAuth admin>
              <AdminSourcingPage />
            </RequireAuth>
          }
        />
        <Route
          path="admin/settings"
          element={
            <RequireAuth admin>
              <AdminSettingsPage />
            </RequireAuth>
          }
        />
        <Route
          path="admin/audit"
          element={
            <RequireAuth admin>
              <AdminAuditPage />
            </RequireAuth>
          }
        />

        <Route path="about" element={<AboutPage />} />
        <Route path="support" element={<SupportPage />} />
        <Route path="community/chat" element={<CommunityChatPage />} />
        <Route path="community" element={<Navigate to="/community/chat" replace />} />
        <Route path="u/:username" element={<PublicProfilePage />} />

        <Route path="orders" element={<Navigate to="/account/orders" replace />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}

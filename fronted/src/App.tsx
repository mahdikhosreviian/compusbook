import { lazy, Suspense } from "react";
import { Route, Routes } from "react-router-dom";
import AppShell from "./components/layout/AppShell";
import { RequireAuth, RequireStaff } from "./components/layout/Guards";
import { PageLoader } from "./components/ui/States";

const HomePage = lazy(() => import("./pages/HomePage"));
const SearchPage = lazy(() => import("./pages/SearchPage"));
const BookDetailPage = lazy(() => import("./pages/BookDetailPage"));
const EditionDetailPage = lazy(() => import("./pages/EditionDetailPage"));
const ListingDetailPage = lazy(() => import("./pages/ListingDetailPage"));
const DiscoverPage = lazy(() => import("./pages/DiscoverPage"));
const CartPage = lazy(() => import("./pages/CartPage"));
const CheckoutPage = lazy(() => import("./pages/CheckoutPage"));
const AuthPage = lazy(() => import("./pages/AuthPage"));
const AccountPage = lazy(() => import("./pages/AccountPage"));
const OrdersPage = lazy(() => import("./pages/OrdersPage"));
const OrderDetailPage = lazy(() => import("./pages/OrderDetailPage"));
const VerificationPage = lazy(() => import("./pages/VerificationPage"));
const NotificationsPage = lazy(() => import("./pages/NotificationsPage"));
const RequestsPage = lazy(() => import("./pages/RequestsPage"));
const WishlistPage = lazy(() => import("./pages/WishlistPage"));
const SellPage = lazy(() => import("./pages/SellPage"));
const SupportPage = lazy(() => import("./pages/SupportPage"));
const AdminPage = lazy(() => import("./pages/AdminPage"));
const NotFoundPage = lazy(() => import("./pages/NotFoundPage"));

export default function App() {
  return (
    <Suspense
      fallback={
        <div className="container page">
          <PageLoader />
        </div>
      }
    >
      <Routes>
        <Route element={<AppShell />}>
          <Route index element={<HomePage />} />
          <Route path="search" element={<SearchPage />} />
          <Route path="books/:id" element={<BookDetailPage />} />
          <Route path="editions/:id" element={<EditionDetailPage />} />
          <Route path="listings/:id" element={<ListingDetailPage />} />
          <Route path="discover" element={<DiscoverPage />} />
          <Route path="cart" element={<CartPage />} />
          <Route path="checkout" element={<CheckoutPage />} />
          <Route path="auth" element={<AuthPage />} />
          <Route path="wishlist" element={<WishlistPage />} />
          <Route path="support" element={<SupportPage />} />
          <Route
            path="account"
            element={
              <RequireAuth>
                <AccountPage />
              </RequireAuth>
            }
          />
          <Route
            path="orders"
            element={
              <RequireAuth>
                <OrdersPage />
              </RequireAuth>
            }
          />
          <Route
            path="orders/:id"
            element={
              <RequireAuth>
                <OrderDetailPage />
              </RequireAuth>
            }
          />
          <Route
            path="verification"
            element={
              <RequireAuth>
                <VerificationPage />
              </RequireAuth>
            }
          />
          <Route
            path="notifications"
            element={
              <RequireAuth>
                <NotificationsPage />
              </RequireAuth>
            }
          />
          <Route
            path="requests"
            element={
              <RequireAuth>
                <RequestsPage />
              </RequireAuth>
            }
          />
          <Route
            path="sell"
            element={
              <RequireAuth>
                <SellPage />
              </RequireAuth>
            }
          />
          <Route
            path="admin"
            element={
              <RequireStaff>
                <AdminPage />
              </RequireStaff>
            }
          />
          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Routes>
    </Suspense>
  );
}

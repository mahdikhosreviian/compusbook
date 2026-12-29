import { apiBlob, apiRequest, newIdempotencyKey, type QueryValue } from "./client";
import type {
  AdminAnalytics,
  AdminCancellation,
  AdminListing,
  AdminListingReport,
  AdminPayment,
  AdminSettings,
  AdminUser,
  AdminVerification,
  AuditLog,
  AuthRegisterResponse,
  AuthRegisterCompleteResponse,
  BankAccount,
  Book,
  BookEdition,
  BookRequest,
  Category,
  Dispute,
  Listing,
  ListingCondition,
  LoginResponse,
  Notification,
  Order,
  OtpChallenge,
  Paginated,
  Payment,
  Refund,
  SellerPayout,
  AdminSourcingOffer,
  SourcingOffer,
  StudentProfile,
  Supplier,
  University,
  User,
  VerificationOverview,
  VerificationRequest,
} from "./types";

type Params = Record<string, QueryValue>;

export type CategoryInput = {
  name: string;
  slug: string;
  parent: number | null;
  is_active: boolean;
  sort_order: number;
};

export type BookInput = {
  title: string;
  author: string;
  isbn: string | null;
  category: number | null;
  description: string;
  language: string;
  is_active: boolean;
};

export type EditionInput = {
  book: number;
  publisher: string;
  edition_number: string;
  print_year: number | null;
  language: string;
  page_count: number | null;
  isbn: string;
  cover_type: string;
  is_active: boolean;
};

export const authApi = {
  login(phone: string, password: string) {
    return apiRequest<LoginResponse>("/auth/token/", {
      method: "POST",
      auth: false,
      body: { phone, password },
    });
  },
  requestOtp(phone: string) {
    return apiRequest<OtpChallenge>("/auth/request-otp/", {
      method: "POST",
      auth: false,
      body: { phone, purpose: "LOGIN" },
    });
  },
  requestRegisterOtp(phone: string) {
    return apiRequest<OtpChallenge>("/auth/register/request-otp/", {
      method: "POST",
      auth: false,
      body: { phone },
    });
  },
  registerComplete(input: {
    phone: string;
    code: string;
    password: string;
    password_confirm: string;
    full_name: string;
    university?: number | null;
    student_number?: string;
  }) {
    return apiRequest<AuthRegisterCompleteResponse>("/auth/register/complete/", {
      method: "POST",
      auth: false,
      body: input,
    });
  },
  verifyOtp(phone: string, code: string) {
    return apiRequest<LoginResponse>("/auth/verify-otp/", {
      method: "POST",
      auth: false,
      body: { phone, code, purpose: "LOGIN" },
    });
  },
  register(input: {
    phone: string;
    password: string;
    password_confirm: string;
    full_name: string;
    university?: number | null;
    student_number?: string;
  }) {
    return apiRequest<AuthRegisterResponse>("/auth/register/", {
      method: "POST",
      auth: false,
      body: input,
    });
  },
  me() {
    return apiRequest<User>("/users/me/");
  },
  updateMe(input: { full_name?: string; email?: string }) {
    return apiRequest<User>("/users/me/", { method: "PATCH", body: input });
  },
  changePassword(currentPassword: string, newPassword: string, confirmPassword: string) {
    return apiRequest<{ access: string; refresh: string; detail: string }>(
      "/auth/password/change/",
      {
        method: "POST",
        body: {
          current_password: currentPassword,
          new_password: newPassword,
          new_password_confirm: confirmPassword,
        },
      },
    );
  },
  logout(refresh: string) {
    return apiRequest<undefined>("/auth/logout/", {
      method: "POST",
      body: { refresh },
    });
  },
  studentMe() {
    return apiRequest<StudentProfile>("/students/me/");
  },
  updateStudentMe(input: { full_name?: string; student_number?: string }) {
    return apiRequest<StudentProfile>("/students/me/", {
      method: "PATCH",
      body: input,
    });
  },
  verificationStatus() {
    return apiRequest<VerificationOverview>("/students/verification-status/");
  },
  submitVerification(document: File, note: string) {
    const form = new FormData();
    form.append("document", document);
    if (note) form.append("note", note);
    return apiRequest<VerificationRequest>("/students/verification-requests/", {
      method: "POST",
      formData: form,
    });
  },
};

export const catalogApi = {
  categories(params?: Params) {
    return apiRequest<Paginated<Category>>("/categories/", {
      query: { is_active: true, page_size: 100, ordering: "sort_order", ...params },
      auth: false,
    });
  },
  books(params?: Params) {
    return apiRequest<Paginated<Book>>("/books/", {
      query: { is_active: true, page_size: 100, ...params },
      auth: false,
    });
  },
  book(id: number | string) {
    return apiRequest<Book>(`/books/${id}/`, { auth: false });
  },
  editions(params?: Params) {
    return apiRequest<Paginated<BookEdition>>("/book-editions/", {
      query: { is_active: true, page_size: 100, ...params },
      auth: false,
    });
  },
  edition(id: number | string) {
    return apiRequest<BookEdition>(`/book-editions/${id}/`, { auth: false });
  },
};

export const catalogAdminApi = {
  categories(params?: Params) {
    return apiRequest<Paginated<Category>>("/categories/", {
      query: { page_size: 100, ordering: "sort_order", ...params },
    });
  },
  createCategory(input: CategoryInput) {
    return apiRequest<Category>("/categories/", { method: "POST", body: input });
  },
  updateCategory(id: number, input: CategoryInput) {
    return apiRequest<Category>(`/categories/${id}/`, { method: "PATCH", body: input });
  },
  deleteCategory(id: number) {
    return apiRequest<undefined>(`/categories/${id}/`, { method: "DELETE" });
  },
  books(params?: Params) {
    return apiRequest<Paginated<Book>>("/books/", {
      query: { page_size: 100, ordering: "title", ...params },
    });
  },
  createBook(input: BookInput) {
    return apiRequest<Book>("/books/", { method: "POST", body: input });
  },
  updateBook(id: number, input: BookInput) {
    return apiRequest<Book>(`/books/${id}/`, { method: "PATCH", body: input });
  },
  deleteBook(id: number) {
    return apiRequest<undefined>(`/books/${id}/`, { method: "DELETE" });
  },
  editions(params?: Params) {
    return apiRequest<Paginated<BookEdition>>("/book-editions/", {
      query: { page_size: 100, ordering: "-created_at", ...params },
    });
  },
  createEdition(input: EditionInput) {
    return apiRequest<BookEdition>("/book-editions/", { method: "POST", body: input });
  },
  updateEdition(id: number, input: EditionInput) {
    return apiRequest<BookEdition>(`/book-editions/${id}/`, { method: "PATCH", body: input });
  },
  deleteEdition(id: number) {
    return apiRequest<undefined>(`/book-editions/${id}/`, { method: "DELETE" });
  },
};

export const listingsApi = {
  list(params?: Params) {
    return apiRequest<Paginated<Listing>>("/listings/", {
      query: { page_size: 100, ordering: "-created_at", ...params },
      auth: false,
    });
  },
  listMine(params?: Params) {
    return apiRequest<Paginated<Listing>>("/listings/", {
      query: { page_size: 100, ordering: "-created_at", ...params },
    });
  },
  detail(id: number | string) {
    return apiRequest<Listing>(`/listings/${id}/`, { auth: false });
  },
  create(input: {
    book_edition: number;
    condition: ListingCondition;
    description: string;
    defects_description: string;
    price_rial: number;
  }) {
    return apiRequest<Listing>("/listings/", { method: "POST", body: input });
  },
  update(
    id: number,
    input: Partial<{
      condition: ListingCondition;
      description: string;
      defects_description: string;
      price_rial: number;
    }>,
  ) {
    return apiRequest<Listing>(`/listings/${id}/`, { method: "PATCH", body: input });
  },
  publish(id: number) {
    return apiRequest<Listing>(`/listings/${id}/publish/`, { method: "POST" });
  },
  markUnavailable(id: number) {
    return apiRequest<Listing>(`/listings/${id}/mark-unavailable/`, { method: "POST" });
  },
  uploadImage(
    id: number,
    image: File,
    options: { isPrimary?: boolean; sortOrder?: number } = {},
  ) {
    const form = new FormData();
    form.append("image", image);
    form.append("is_primary", String(options.isPrimary ?? false));
    form.append("sort_order", String(options.sortOrder ?? 0));
    return apiRequest<{ id: number; is_primary: boolean; image: string }>(
      `/listings/${id}/images/`,
      { method: "POST", formData: form },
    );
  },
  deleteImage(id: number, imageId: number) {
    return apiRequest<undefined>(`/listings/${id}/images/${imageId}/`, {
      method: "DELETE",
    });
  },
  report(
    id: number,
    reason: "WRONG_INFO" | "FRAUD" | "PROHIBITED" | "OTHER",
    description: string,
  ) {
    return apiRequest<unknown>(`/listings/${id}/report/`, {
      method: "POST",
      body: { reason, description },
    });
  },
};

export const ordersApi = {
  list(params?: Params) {
    return apiRequest<Paginated<Order>>("/orders/", {
      query: { page_size: 50, ordering: "-created_at", ...params },
    });
  },
  detail(id: string) {
    return apiRequest<Order>(`/orders/${id}/`);
  },
  create(listingId: number) {
    return apiRequest<Order>("/orders/", {
      method: "POST",
      body: { listing: listingId },
    });
  },
  cancelRequest(id: string, reason: string) {
    return apiRequest<{
      order: Order;
      cancellation_request: unknown | null;
    }>(`/orders/${id}/cancel-request/`, {
      method: "POST",
      body: { reason },
    });
  },
  confirmDelivery(id: string, note: string) {
    return apiRequest<{ order: Order; delivery: unknown; created: boolean }>(
      `/orders/${id}/confirm-delivery/`,
      { method: "POST", body: { note } },
    );
  },
  initiatePayment(id: string) {
    return apiRequest<Payment>(`/orders/${id}/payments/`, {
      method: "POST",
      headers: { "Idempotency-Key": newIdempotencyKey() },
      body: {},
    });
  },
};

export const paymentsApi = {
  detail(id: string) {
    return apiRequest<Payment>(`/payments/${id}/`);
  },
};

export const refundsApi = {
  list(params?: Params) {
    return apiRequest<Paginated<Refund>>("/refunds/", {
      query: { page_size: 20, ordering: "-created_at", ...params },
    });
  },
  request(orderId: string, input: { amount_rial?: number | null; reason: string }) {
    return apiRequest<Refund>(`/orders/${orderId}/refund-requests/`, {
      method: "POST",
      body: input,
    });
  },
};

export const disputesApi = {
  list(params?: Params) {
    return apiRequest<Paginated<Dispute>>("/disputes/", {
      query: { page_size: 20, ...params },
    });
  },
  create(
    orderId: string,
    input: { reason: Dispute["reason"]; description: string },
  ) {
    return apiRequest<Dispute>(`/orders/${orderId}/disputes/`, {
      method: "POST",
      body: input,
    });
  },
};

export const notificationsApi = {
  list(params?: Params) {
    return apiRequest<Paginated<Notification>>("/notifications/", {
      query: { page_size: 20, ordering: "-created_at", ...params },
    });
  },
  unreadCount() {
    return apiRequest<{ unread_count: number }>("/notifications/unread-count/");
  },
  markRead(id: number) {
    return apiRequest<Notification>(`/notifications/${id}/read/`, { method: "POST" });
  },
  markAllRead() {
    return apiRequest<{ marked_read: number }>("/notifications/read-all/", {
      method: "POST",
    });
  },
};

export const sourcingApi = {
  requests(params?: Params) {
    return apiRequest<Paginated<BookRequest>>("/book-requests/", {
      query: { page_size: 50, ordering: "-created_at", ...params },
    });
  },
  createRequest(input: {
    title: string;
    author: string;
    isbn: string;
    edition_notes: string;
    max_budget_rial: number | null;
  }) {
    return apiRequest<BookRequest>("/book-requests/", {
      method: "POST",
      body: input,
    });
  },
  cancelRequest(id: number, reason: string) {
    return apiRequest<BookRequest>(`/book-requests/${id}/cancel/`, {
      method: "POST",
      body: { reason },
    });
  },
  offers(params?: Params) {
    return apiRequest<Paginated<SourcingOffer>>("/sourcing-offers/", {
      query: { page_size: 50, ordering: "-created_at", ...params },
    });
  },
  acceptOffer(id: number) {
    return apiRequest<{
      order_id: string;
      order_status: string;
      quote_expires_at: string | null;
      total_amount_rial: number;
    }>(`/sourcing-offers/${id}/accept/`, { method: "POST" });
  },
};

export const universitiesApi = {
  list(params?: Params) {
    return apiRequest<Paginated<University>>("/universities/", {
      query: { is_active: true, page_size: 100, ...params },
      auth: false,
    });
  },
};

export const sellerApi = {
  payouts(params?: Params) {
    return apiRequest<Paginated<SellerPayout>>("/seller/payouts/", {
      query: { page_size: 50, ordering: "-created_at", ...params },
    });
  },
  bankAccounts() {
    return apiRequest<{ results: BankAccount[] }>("/seller/bank-accounts/");
  },
  createBankAccount(input: {
    iban: string;
    account_holder_name: string;
    bank_name: string;
  }) {
    return apiRequest<BankAccount>("/seller/bank-accounts/", {
      method: "POST",
      body: input,
    });
  },
};

export const adminApi = {
  analytics() {
    return apiRequest<AdminAnalytics>("/admin/analytics/");
  },
  verifications(params?: Params) {
    return apiRequest<Paginated<AdminVerification>>("/admin/student-verifications/", {
      query: { page_size: 50, ...params },
    });
  },
  reviewVerification(id: number, decision: "APPROVE" | "REJECT", note: string) {
    return apiRequest<AdminVerification>(`/admin/student-verifications/${id}/review/`, {
      method: "POST",
      body: { decision, note },
    });
  },
  verificationDocument(id: number) {
    return apiBlob(`/admin/student-verifications/${id}/document/`);
  },
  cancellations(params?: Params) {
    return apiRequest<{ count: number; results: AdminCancellation[] }>(
      "/admin/cancellation-requests/",
      { query: params },
    );
  },
  decideCancellation(id: number, decision: "APPROVE" | "REJECT", note: string) {
    return apiRequest<AdminCancellation>(`/admin/cancellation-requests/${id}/decision/`, {
      method: "POST",
      body: { decision, note },
    });
  },
  payments(params?: Params) {
    return apiRequest<Paginated<AdminPayment>>("/admin/payments/", {
      query: { page_size: 50, ...params },
    });
  },
  verifyPayment(id: string) {
    return apiRequest<Payment>(`/payments/${id}/verify/`, { method: "POST" });
  },
  refunds(params?: Params) {
    return apiRequest<Paginated<Refund>>("/admin/refunds/", {
      query: { page_size: 50, ...params },
    });
  },
  decideRefund(id: string, decision: "APPROVE" | "REJECT", note: string) {
    return apiRequest<Refund>(`/admin/refunds/${id}/decision/`, {
      method: "POST",
      body: { decision, note },
    });
  },
  processRefund(id: string) {
    return apiRequest<Refund>(`/admin/refunds/${id}/process/`, { method: "POST" });
  },
  bookRequests(params?: Params) {
    return apiRequest<Paginated<BookRequest>>("/admin/book-requests/", {
      query: { page_size: 50, ...params },
    });
  },
  sourcingOffers() {
    return apiRequest<{ results: AdminSourcingOffer[] }>("/admin/sourcing-offers/");
  },
  createSourcingOffer(input: {
    book_request: number;
    supplier: number;
    book_edition: number | null;
    title_snapshot: string;
    sale_price_rial: number;
    supply_cost_rial: number;
    direct_cost_rial: number;
    quantity_available: number;
    expires_at: string;
    notes: string;
  }) {
    return apiRequest<AdminSourcingOffer>("/admin/sourcing-offers/", {
      method: "POST",
      body: input,
    });
  },
  suppliers(params?: Params) {
    return apiRequest<Paginated<Supplier>>("/admin/suppliers/", {
      query: { page_size: 100, ...params },
    });
  },
  createSupplier(input: {
    name: string;
    contact_name: string;
    phone: string;
    email: string;
    notes: string;
    is_active: boolean;
  }) {
    return apiRequest<Supplier>("/admin/suppliers/", {
      method: "POST",
      body: input,
    });
  },
  settings() {
    return apiRequest<AdminSettings>("/admin/settings/");
  },
  updateSetting(key: string, value: unknown, reason: string) {
    return apiRequest<{ key: string; value: unknown; updated_at: string }>(
      `/admin/settings/${key}/`,
      { method: "PATCH", body: { value, reason } },
    );
  },
  auditLogs(params?: Params) {
    return apiRequest<Paginated<AuditLog>>("/admin/audit-logs/", {
      query: { page_size: 50, ...params },
    });
  },
  users(params?: Params) {
    return apiRequest<Paginated<AdminUser>>("/admin/users/", {
      query: { page_size: 50, ...params },
    });
  },
  setUserStatus(id: number, action: "SUSPEND" | "REACTIVATE", reason: string) {
    return apiRequest<AdminUser>(`/admin/users/${id}/status/`, {
      method: "POST",
      body: { action, reason },
    });
  },
  listings(params?: Params) {
    return apiRequest<Paginated<AdminListing>>("/admin/listings/", {
      query: { page_size: 50, ...params },
    });
  },
  moderateListing(id: number, action: "REMOVE" | "RESTORE", note: string) {
    return apiRequest<AdminListing>(`/admin/listings/${id}/moderate/`, {
      method: "POST",
      body: { action, note },
    });
  },
  listingReports(params?: Params) {
    return apiRequest<Paginated<AdminListingReport>>("/admin/listing-reports/", {
      query: { page_size: 50, ...params },
    });
  },
  reviewListingReport(id: number, action: "REMOVE" | "DISMISS", note: string) {
    return apiRequest<AdminListingReport>(`/admin/listing-reports/${id}/review/`, {
      method: "POST",
      body: { action, note },
    });
  },
  disputes(params?: Params) {
    return apiRequest<Paginated<Dispute>>("/admin/disputes/", {
      query: { page_size: 50, ...params },
    });
  },
  resolveDispute(
    id: string,
    input: {
      decision: "BUYER" | "SELLER" | "REJECT" | "CLOSE";
      note: string;
      issue_full_refund?: boolean;
    },
  ) {
    return apiRequest<Dispute>(`/admin/disputes/${id}/resolve/`, {
      method: "POST",
      body: input,
    });
  },
};

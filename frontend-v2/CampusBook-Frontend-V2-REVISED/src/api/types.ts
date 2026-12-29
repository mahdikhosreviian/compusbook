/** API contracts mirrored from the existing Django/DRF serializers. */

export type Paginated<T> = {
  count: number;
  next: string | null;
  previous: string | null;
  results: T[];
};

export type University = {
  id: number;
  name: string;
  slug: string;
  city: string;
  is_active: boolean;
};

export type Category = {
  id: number;
  name: string;
  slug: string;
  parent: number | null;
  is_active: boolean;
  sort_order: number;
};

export type BookEdition = {
  id: number;
  book: number;
  book_title: string;
  publisher: string;
  edition_number: string;
  print_year: number | null;
  language: string;
  page_count: number | null;
  isbn: string;
  cover_type: string;
  is_active: boolean;
};

export type Book = {
  id: number;
  title: string;
  author: string;
  isbn: string | null;
  category: number | null;
  category_name?: string;
  description: string;
  language: string;
  is_active: boolean;
  editions: BookEdition[];
  created_at: string;
};

export type PublicUser = {
  id: number;
  display_name: string;
  is_verified_student: boolean;
};

export type StudentVerificationStatus =
  | "UNVERIFIED"
  | "PENDING"
  | "VERIFIED"
  | "REJECTED"
  | "SUSPENDED";

export type User = {
  id: number;
  phone: string;
  full_name: string;
  email: string;
  is_phone_verified: boolean;
  is_staff: boolean;
  profile_status: StudentVerificationStatus | null;
  university: { id: number; name: string } | null;
  date_joined: string;
};

export type StudentProfile = {
  id: number;
  phone: string;
  full_name: string;
  student_number: string;
  university: { id: number; name: string; city: string };
  verification_status: StudentVerificationStatus;
  verified_at: string | null;
  rejection_reason: string;
  created_at: string;
  updated_at: string;
};

export type ListingImage = {
  id: number;
  image: string;
  is_primary: boolean;
  sort_order: number;
  created_at: string;
};

export type ListingStatus =
  | "DRAFT"
  | "ACTIVE"
  | "RESERVED"
  | "SOLD"
  | "UNAVAILABLE"
  | "REMOVED";

export type ListingCondition = "NEW" | "LIKE_NEW" | "GOOD" | "FAIR" | "POOR";

export type Listing = {
  id: number;
  seller: PublicUser;
  book_edition: BookEdition;
  book_title: string;
  author: string;
  condition: ListingCondition;
  description: string;
  defects_description: string;
  price_rial: number;
  status: ListingStatus;
  images: ListingImage[];
  published_at: string | null;
  sold_at: string | null;
  created_at: string;
  updated_at: string;
};

export type OrderKind = "C2C" | "SUPPLIED";

export type OrderStatus =
  | "PENDING"
  | "ACCEPTED"
  | "AWAITING_PAYMENT"
  | "PAID"
  | "READY_FOR_HANDOVER"
  | "COMPLETED"
  | "CANCELLATION_REVIEW"
  | "CANCELLED"
  | "DISPUTED"
  | "REFUND_PENDING"
  | "REFUNDED"
  | "EXPIRED";

export type PaymentStatus =
  | "INITIATED"
  | "INITIATION_UNKNOWN"
  | "PENDING"
  | "VERIFIED"
  | "FAILED"
  | "LATE_SUCCESS"
  | "REFUNDED"
  | "PARTIALLY_REFUNDED";

export type OrderItem = {
  source_type: string;
  listing_id: number | null;
  sourcing_offer_id: number | null;
  title_snapshot: string;
  unit_price_rial: number;
  quantity: number;
};

export type Commission = {
  kind: string;
  rate_bps: number;
  base_rial: number;
  minimum_fee_rial: number | null;
  amount_rial: number;
  rounding_policy: string;
  policy_note: string;
};

export type Order = {
  id: string;
  kind: OrderKind;
  status: OrderStatus;
  buyer: PublicUser;
  seller: PublicUser | null;
  buyer_phone: string | null;
  seller_phone: string | null;
  item: OrderItem;
  commission: Commission | null;
  item_price_rial: number;
  shipping_fee_rial: number;
  total_amount_rial: number;
  delivery_method: "IN_PERSON";
  payment_status: PaymentStatus | null;
  reserved_at: string | null;
  reservation_expires_at: string | null;
  quote_expires_at: string | null;
  paid_at: string | null;
  ready_for_handover_at: string | null;
  completed_at: string | null;
  cancelled_at: string | null;
  expired_at: string | null;
  refunded_at: string | null;
  created_at: string;
  updated_at: string;
};

export type Payment = {
  id: string;
  order_id: string;
  provider: string;
  provider_reference: string;
  amount_rial: number;
  currency: string;
  status: PaymentStatus;
  checkout_url: string;
  failure_reason: string;
  refunded_amount_rial: number;
  remaining_refundable_rial: number;
  verified_at: string | null;
  failed_at: string | null;
  late_success_at: string | null;
  created_at: string;
  updated_at: string;
};

export type NotificationType =
  | "ORDER"
  | "PAYMENT"
  | "REFUND"
  | "DISPUTE"
  | "SETTLEMENT"
  | "VERIFICATION"
  | "SECURITY";

export type Notification = {
  id: number;
  type: NotificationType;
  title: string;
  body: string;
  metadata: Record<string, unknown>;
  read_at: string | null;
  created_at: string;
};

export type BookRequestStatus =
  | "OPEN"
  | "QUOTED"
  | "ACCEPTED"
  | "FULFILLED"
  | "CANCELLED"
  | "EXPIRED";

export type BookRequest = {
  id: number;
  requester: number;
  title: string;
  author: string;
  isbn: string;
  edition_notes: string;
  max_budget_rial: number | null;
  status: BookRequestStatus;
  admin_note: string;
  created_at: string;
  updated_at: string;
};

export type SourcingOfferStatus = "ACTIVE" | "ACCEPTED" | "EXPIRED" | "CANCELLED";

export type SourcingOffer = {
  id: number;
  book_request: number;
  book_edition: number | null;
  book_edition_title: string | null;
  title_snapshot: string;
  sale_price_rial: number;
  quantity_available: number;
  expires_at: string;
  status: SourcingOfferStatus;
  notes: string;
  created_at: string;
};

export type VerificationRequest = {
  id: number;
  status: "PENDING" | "APPROVED" | "REJECTED";
  status_display: string;
  note: string;
  admin_note: string;
  document: {
    id: number;
    original_name: string;
    content_type: string;
    size: number;
    created_at: string;
  } | null;
  submitted_at: string;
  reviewed_at: string | null;
};

export type VerificationOverview = {
  verification_status: StudentVerificationStatus;
  latest_request: VerificationRequest | null;
};

export type LoginResponse = {
  access: string;
  refresh: string;
  user: User;
};

export type OtpChallenge = {
  detail?: string;
  debug_code?: string;
  expires_in?: number;
  phone_masked?: string;
  warning?: string;
};

export type AuthRegisterResponse = {
  user: User;
  profile: StudentProfile;
  detail: string;
};

export type AuthRegisterCompleteResponse = LoginResponse & {
  profile: StudentProfile;
  detail: string;
};

export type AdminVerification = {
  id: number;
  user_id: number;
  phone: string;
  full_name: string;
  university: string;
  student_number: string;
  status: "PENDING" | "APPROVED" | "REJECTED";
  note: string;
  admin_note: string;
  document: VerificationRequest["document"];
  document_url: string | null;
  submitted_at: string;
  reviewed_at: string | null;
};

export type AdminCancellation = {
  id: number;
  order_id: string;
  requested_by: PublicUser;
  reason: string;
  status: "PENDING" | "APPROVED" | "REJECTED";
  previous_order_status: OrderStatus;
  decision_reason: string;
  decided_at: string | null;
  created_at: string;
};

export type AdminAnalytics = {
  generated_at: string;
  users: {
    total: number;
    active: number;
    staff: number;
    verified_students: number;
  };
  catalog: {
    books: number;
    active_books: number;
    editions: number;
    active_editions: number;
  };
  listings: {
    total: number;
    active: number;
    reserved: number;
    sold: number;
    removed: number;
    open_reports: number;
  };
  orders: {
    total: number;
    paid: number;
    completed: number;
    cancelled: number;
    disputed: number;
    refund_pending: number;
    refunded: number;
    gmv_rial: number;
    commission_rial: number;
    refunds_completed_rial: number;
    net_paid_rial: number;
  };
  queues: {
    pending_verifications: number;
    pending_cancellations: number;
    open_disputes: number;
    open_listing_reports: number;
    pending_refunds: number;
  };
};

export type AdminListing = {
  id: number;
  seller: PublicUser;
  seller_phone: string;
  book_title: string;
  author: string;
  price_rial: number;
  condition: ListingCondition;
  status: ListingStatus;
  open_reports_count: number;
  published_at: string | null;
  sold_at: string | null;
  removed_at: string | null;
  admin_note: string;
  created_at: string;
};

export type AdminListingReport = {
  id: number;
  listing: AdminListing;
  reporter: PublicUser;
  reason: "WRONG_INFO" | "FRAUD" | "PROHIBITED" | "OTHER";
  description: string;
  status: "OPEN" | "REVIEWED" | "DISMISSED";
  admin_note: string;
  reviewed_at: string | null;
  created_at: string;
};

export type AdminUser = {
  id: number;
  phone: string;
  full_name: string;
  email: string;
  is_active: boolean;
  is_staff: boolean;
  is_superuser: boolean;
  is_phone_verified: boolean;
  profile_status: StudentVerificationStatus | null;
  university: string | null;
  student_number: string | null;
  listings_count: number;
  orders_count: number;
  date_joined: string;
};

export type PaymentEvent = {
  id: number;
  provider: string;
  provider_event_id: string;
  event_type: string;
  signature_verified: boolean;
  accepted: boolean;
  rejection_reason: string;
  payment_status_after: PaymentStatus;
  payload: Record<string, unknown>;
  created_at: string;
};

export type AdminPayment = Payment & {
  buyer_id: number;
  order_status: OrderStatus;
  events: PaymentEvent[];
};

export type AdminSettings = {
  settings: Array<{
    key: string;
    value: unknown;
    default: unknown;
    description: string;
    is_sensitive: boolean;
    updated_at: string | null;
  }>;
};

export type AuditLog = {
  id: number;
  actor: PublicUser | null;
  actor_phone: string | null;
  action: string;
  entity_type: string;
  entity_id: string;
  metadata: Record<string, unknown>;
  ip_address: string | null;
  created_at: string;
};

export type Supplier = {
  id: number;
  name: string;
  contact_name: string;
  phone: string;
  email: string;
  notes: string;
  is_active: boolean;
  created_at: string;
};

export type AdminSourcingOffer = {
  id: number;
  book_request: number;
  supplier: number;
  supplier_name: string;
  book_edition: number | null;
  title_snapshot: string;
  sale_price_rial: number;
  supply_cost_rial: number;
  direct_cost_rial: number;
  expected_margin_rial: number;
  quantity_available: number;
  expires_at: string;
  status: SourcingOfferStatus;
  notes: string;
  created_by: number | null;
  created_at: string;
  updated_at: string;
};

export type SellerPayout = {
  id: string;
  order_id: string;
  batch: string | null;
  amount_rial: number;
  commission_rial: number;
  bank_account_holder_snapshot: string;
  iban_masked_snapshot: string;
  bank_name_snapshot: string;
  status: string;
  status_display: string;
  provider_reference: string;
  paid_at: string | null;
  failure_reason: string;
  hold_reason: string;
  created_at: string;
  updated_at: string;
};

export type BankAccount = {
  id: string;
  iban_masked: string;
  account_holder_name: string;
  bank_name: string;
  status: string;
  status_display: string;
  is_default: boolean;
  verified_at: string | null;
  rejection_reason: string;
  provider_success_at: string | null;
  last_checked_at: string | null;
  created_at: string;
};

export type Refund = {
  id: string;
  order_id: string;
  payment_id: string;
  origin: string;
  amount_rial: number;
  reason: string;
  method: string;
  method_display: string;
  status: string;
  status_display: string;
  decision_note: string;
  provider_refund_id: string;
  failure_reason: string;
  processed_at: string | null;
  created_at: string;
  updated_at: string;
};

export type Dispute = {
  id: string;
  order_id: string;
  opened_by: PublicUser;
  reason: "FRAUD" | "HIDDEN_DEFECT" | "NON_DELIVERY" | "BREACH" | "OTHER";
  description: string;
  status: string;
  status_display: string;
  resolution_note: string;
  resolved_at: string | null;
  created_at: string;
  updated_at: string;
};

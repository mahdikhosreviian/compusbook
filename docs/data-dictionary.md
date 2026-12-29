# Data dictionary

Auto-checked against the Django models in this repository.

## accounts.OTPCode

| Field | Type | Null | Blank | Notes |
| --- | --- | --- | --- | --- |
| id | BigAutoField | no | yes | PK; unique |
| created_at | DateTimeField | no | yes | indexed |
| updated_at | DateTimeField | no | yes |  |
| user | ForeignKey -> accounts.User | yes | yes | indexed |
| phone | CharField | no | no |  |
| purpose | CharField | no | no | default=LOGIN; choices=LOGIN, PHONE_VERIFICATION |
| code_hash | CharField | no | no |  |
| expires_at | DateTimeField | no | no |  |
| attempts | PositiveSmallIntegerField | no | no | default=0 |
| max_attempts | PositiveSmallIntegerField | no | no | default=5 |
| consumed_at | DateTimeField | yes | yes |  |
| requester_ip | GenericIPAddressField | yes | yes |  |

Constraints: `otp_attempts_non_negative`

## accounts.StudentDocument

| Field | Type | Null | Blank | Notes |
| --- | --- | --- | --- | --- |
| id | BigAutoField | no | yes | PK; unique |
| created_at | DateTimeField | no | yes | indexed |
| updated_at | DateTimeField | no | yes |  |
| profile | ForeignKey -> accounts.StudentProfile | no | no | indexed |
| file | FileField | no | no |  |
| original_name | CharField | no | no |  |
| content_type | CharField | no | no |  |
| size | PositiveIntegerField | no | no |  |
| is_active | BooleanField | no | no | default=True |

## accounts.StudentProfile

| Field | Type | Null | Blank | Notes |
| --- | --- | --- | --- | --- |
| id | BigAutoField | no | yes | PK; unique |
| created_at | DateTimeField | no | yes | indexed |
| updated_at | DateTimeField | no | yes |  |
| user | OneToOneField -> accounts.User | no | no | unique; indexed |
| university | ForeignKey -> universities.University | no | no | indexed |
| student_number | CharField | no | yes |  |
| full_name | CharField | no | yes |  |
| verification_status | CharField | no | no | default=UNVERIFIED; choices=UNVERIFIED, PENDING, VERIFIED, REJECTED, SUSPENDED |
| verified_at | DateTimeField | yes | yes |  |
| verified_by | ForeignKey -> accounts.User | yes | yes | indexed |
| rejection_reason | TextField | no | yes |  |

Constraints: `uniq_student_number_per_university`

## accounts.StudentVerificationRequest

| Field | Type | Null | Blank | Notes |
| --- | --- | --- | --- | --- |
| id | BigAutoField | no | yes | PK; unique |
| created_at | DateTimeField | no | yes | indexed |
| updated_at | DateTimeField | no | yes |  |
| profile | ForeignKey -> accounts.StudentProfile | no | no | indexed |
| document | ForeignKey -> accounts.StudentDocument | yes | yes | indexed |
| status | CharField | no | no | default=PENDING; choices=PENDING, APPROVED, REJECTED |
| note | TextField | no | yes |  |
| admin_note | TextField | no | yes |  |
| submitted_at | DateTimeField | no | no | default=now |
| reviewed_at | DateTimeField | yes | yes |  |
| reviewed_by | ForeignKey -> accounts.User | yes | yes | indexed |

Constraints: `uniq_pending_verification_per_profile`

## accounts.User

| Field | Type | Null | Blank | Notes |
| --- | --- | --- | --- | --- |
| id | BigAutoField | no | yes | PK; unique |
| password | CharField | no | no |  |
| last_login | DateTimeField | yes | yes |  |
| is_superuser | BooleanField | no | no | default=False |
| phone | CharField | no | no | unique |
| full_name | CharField | no | yes |  |
| email | CharField | no | yes |  |
| is_active | BooleanField | no | no | default=True |
| is_staff | BooleanField | no | no | default=False |
| is_phone_verified | BooleanField | no | no | default=False |
| phone_verified_at | DateTimeField | yes | yes |  |
| date_joined | DateTimeField | no | no | default=now |
| updated_at | DateTimeField | no | yes |  |

## admin.LogEntry

| Field | Type | Null | Blank | Notes |
| --- | --- | --- | --- | --- |
| id | AutoField | no | yes | PK; unique |
| action_time | DateTimeField | no | no | default=now |
| user | ForeignKey -> accounts.User | no | no | indexed |
| content_type | ForeignKey -> contenttypes.ContentType | yes | yes | indexed |
| object_id | TextField | yes | yes |  |
| object_repr | CharField | no | no |  |
| action_flag | PositiveSmallIntegerField | no | no | choices=1, 2, 3 |
| change_message | TextField | no | yes |  |

## administration.SettingChangeLog

| Field | Type | Null | Blank | Notes |
| --- | --- | --- | --- | --- |
| id | BigAutoField | no | yes | PK; unique |
| setting_key | CharField | no | no | indexed |
| old_value | JSONField | yes | no |  |
| new_value | JSONField | yes | no |  |
| reason | CharField | no | yes |  |
| changed_by | ForeignKey -> accounts.User | yes | yes | indexed |
| changed_at | DateTimeField | no | yes | indexed |

## administration.SystemSetting

| Field | Type | Null | Blank | Notes |
| --- | --- | --- | --- | --- |
| id | BigAutoField | no | yes | PK; unique |
| created_at | DateTimeField | no | yes | indexed |
| updated_at | DateTimeField | no | yes |  |
| key | CharField | no | no | unique |
| value | JSONField | yes | no |  |
| description | CharField | no | yes |  |
| is_sensitive | BooleanField | no | no | default=False |
| updated_by | ForeignKey -> accounts.User | yes | yes | indexed |

## audit.AuditLog

| Field | Type | Null | Blank | Notes |
| --- | --- | --- | --- | --- |
| id | BigAutoField | no | yes | PK; unique |
| actor | ForeignKey -> accounts.User | yes | yes | indexed |
| action | CharField | no | no | indexed |
| entity_type | CharField | no | no | indexed |
| entity_id | CharField | no | yes |  |
| metadata | JSONField | no | yes | default=dict |
| ip_address | GenericIPAddressField | yes | yes |  |
| created_at | DateTimeField | no | yes | indexed |

## auth.Group

| Field | Type | Null | Blank | Notes |
| --- | --- | --- | --- | --- |
| id | AutoField | no | yes | PK; unique |
| name | CharField | no | no | unique |

## auth.Permission

| Field | Type | Null | Blank | Notes |
| --- | --- | --- | --- | --- |
| id | AutoField | no | yes | PK; unique |
| name | CharField | no | no |  |
| content_type | ForeignKey -> contenttypes.ContentType | no | no | indexed |
| codename | CharField | no | no |  |

## bank_accounts.BankVerificationAttempt

| Field | Type | Null | Blank | Notes |
| --- | --- | --- | --- | --- |
| id | UUIDField | no | no | PK; unique; default=uuid4 |
| account | ForeignKey -> bank_accounts.SellerPayoutAccount | no | no | indexed |
| provider | CharField | no | no |  |
| status | CharField | no | no | default=STARTED; choices=STARTED, SUCCESS, FAILED, TIMEOUT, ERROR, DISABLED |
| provider_reference | CharField | no | yes |  |
| message | CharField | no | yes |  |
| response_summary | JSONField | no | yes | default=dict |
| requested_by | ForeignKey -> accounts.User | yes | yes | indexed |
| created_at | DateTimeField | no | yes | indexed |

## bank_accounts.PayoutVerificationEvent

| Field | Type | Null | Blank | Notes |
| --- | --- | --- | --- | --- |
| id | UUIDField | no | no | PK; unique; default=uuid4 |
| account | ForeignKey -> bank_accounts.SellerPayoutAccount | no | no | indexed |
| event_type | CharField | no | no | choices=CREATED, VERIFICATION_REQUESTED, PROVIDER_SUCCESS, PROVIDER_FAILURE, ADMIN_APPROVED, ADMIN_REJECTED, SUSPENDED, DEFAULT_SET, REPLACEMENT_REQUESTED |
| actor | ForeignKey -> accounts.User | yes | yes | indexed |
| note | TextField | no | yes |  |
| metadata | JSONField | no | yes | default=dict |
| created_at | DateTimeField | no | yes | indexed |

## bank_accounts.SellerPayoutAccount

| Field | Type | Null | Blank | Notes |
| --- | --- | --- | --- | --- |
| created_at | DateTimeField | no | yes | indexed |
| updated_at | DateTimeField | no | yes |  |
| id | UUIDField | no | no | PK; unique; default=uuid4 |
| user | ForeignKey -> accounts.User | no | no | indexed |
| iban | CharField | no | no | encrypted ciphertext (`enc:v1:`), max 512 |
| iban_fingerprint | CharField | no | yes | keyed HMAC-SHA256 lookup fingerprint; indexed |
| iban_masked_snapshot | CharField | no | no |  |
| account_holder_name | CharField | no | no |  |
| bank_name | CharField | no | yes |  |
| status | CharField | no | no | default=PENDING; choices=PENDING, VERIFIED, REJECTED, SUSPENDED, REPLACEMENT_PENDING |
| is_default | BooleanField | no | no | default=False |
| verified_at | DateTimeField | yes | yes |  |
| verified_by | ForeignKey -> accounts.User | yes | yes | indexed |
| rejection_reason | CharField | no | yes |  |
| provider_success_at | DateTimeField | yes | yes |  |
| last_checked_at | DateTimeField | yes | yes |  |

Constraints: `uniq_user_iban_fingerprint`, `uniq_default_payout_account_per_user`, `default_payout_account_must_be_verified`

## catalog.Book

| Field | Type | Null | Blank | Notes |
| --- | --- | --- | --- | --- |
| id | BigAutoField | no | yes | PK; unique |
| created_at | DateTimeField | no | yes | indexed |
| updated_at | DateTimeField | no | yes |  |
| title | CharField | no | no | indexed |
| author | CharField | no | no | indexed |
| isbn | CharField | yes | yes | unique |
| category | ForeignKey -> catalog.Category | yes | yes | indexed |
| description | TextField | no | yes |  |
| language | CharField | no | no | default=fa |
| is_active | BooleanField | no | no | indexed; default=True |

## catalog.BookEdition

| Field | Type | Null | Blank | Notes |
| --- | --- | --- | --- | --- |
| id | BigAutoField | no | yes | PK; unique |
| created_at | DateTimeField | no | yes | indexed |
| updated_at | DateTimeField | no | yes |  |
| book | ForeignKey -> catalog.Book | no | no | indexed |
| publisher | CharField | no | yes |  |
| edition_number | CharField | no | yes |  |
| print_year | PositiveSmallIntegerField | yes | yes |  |
| language | CharField | no | no | default=fa |
| page_count | PositiveIntegerField | yes | yes |  |
| isbn | CharField | no | yes |  |
| cover_type | CharField | no | yes |  |
| is_active | BooleanField | no | no | indexed; default=True |

Constraints: `edition_print_year_reasonable`

## catalog.Category

| Field | Type | Null | Blank | Notes |
| --- | --- | --- | --- | --- |
| id | BigAutoField | no | yes | PK; unique |
| created_at | DateTimeField | no | yes | indexed |
| updated_at | DateTimeField | no | yes |  |
| name | CharField | no | no |  |
| slug | SlugField | no | no | unique; indexed |
| parent | ForeignKey -> catalog.Category | yes | yes | indexed |
| is_active | BooleanField | no | no | indexed; default=True |
| sort_order | PositiveIntegerField | no | no | default=0 |

## commissions.CommissionSnapshot

| Field | Type | Null | Blank | Notes |
| --- | --- | --- | --- | --- |
| id | BigAutoField | no | yes | PK; unique |
| order | OneToOneField -> orders.Order | no | no | unique; indexed |
| kind | CharField | no | no | choices=C2C, SUPPLIED |
| rate_bps | PositiveIntegerField | no | no |  |
| base_rial | PositiveBigIntegerField | no | no |  |
| minimum_fee_rial | PositiveBigIntegerField | yes | yes |  |
| amount_rial | PositiveBigIntegerField | no | no |  |
| rounding_policy | CharField | no | no | default=FLOOR_INTEGER |
| policy_note | CharField | no | yes |  |
| created_at | DateTimeField | no | yes |  |

Constraints: `commission_rate_max_10000`

## contenttypes.ContentType

| Field | Type | Null | Blank | Notes |
| --- | --- | --- | --- | --- |
| id | AutoField | no | yes | PK; unique |
| app_label | CharField | no | no |  |
| model | CharField | no | no |  |

## deliveries.DeliveryConfirmation

| Field | Type | Null | Blank | Notes |
| --- | --- | --- | --- | --- |
| id | BigAutoField | no | yes | PK; unique |
| created_at | DateTimeField | no | yes | indexed |
| updated_at | DateTimeField | no | yes |  |
| order | OneToOneField -> orders.Order | no | no | unique; indexed |
| method | CharField | no | no | default=IN_PERSON; choices=IN_PERSON, POSTAL |
| confirmed_by | ForeignKey -> accounts.User | no | no | indexed |
| confirmed_at | DateTimeField | no | no |  |
| note | TextField | no | yes |  |
| ip_address | GenericIPAddressField | yes | yes |  |

## disputes.Dispute

| Field | Type | Null | Blank | Notes |
| --- | --- | --- | --- | --- |
| created_at | DateTimeField | no | yes | indexed |
| updated_at | DateTimeField | no | yes |  |
| id | UUIDField | no | no | PK; unique; default=uuid4 |
| order | ForeignKey -> orders.Order | no | no | indexed |
| opened_by | ForeignKey -> accounts.User | no | no | indexed |
| reason | CharField | no | no | choices=FRAUD, HIDDEN_DEFECT, NON_DELIVERY, BREACH, OTHER |
| description | TextField | no | no |  |
| status | CharField | no | no | default=OPEN; choices=OPEN, UNDER_REVIEW, RESOLVED_BUYER, RESOLVED_SELLER, REJECTED, CLOSED |
| resolution_note | TextField | no | yes |  |
| resolved_by | ForeignKey -> accounts.User | yes | yes | indexed |
| resolved_at | DateTimeField | yes | yes |  |
| settlement_hold | BooleanField | no | no | default=True |
| refund | ForeignKey -> refunds.Refund | yes | yes | indexed |

Constraints: `uniq_open_dispute_per_order`

## disputes.DisputeAction

| Field | Type | Null | Blank | Notes |
| --- | --- | --- | --- | --- |
| id | UUIDField | no | no | PK; unique; default=uuid4 |
| dispute | ForeignKey -> disputes.Dispute | no | no | indexed |
| actor | ForeignKey -> accounts.User | yes | yes | indexed |
| action | CharField | no | no | choices=OPENED, COMMENT, EVIDENCE, UNDER_REVIEW, RESOLVED_BUYER, RESOLVED_SELLER, REJECTED, CLOSED, HOLD_RELEASED |
| note | TextField | no | yes |  |
| metadata | JSONField | no | yes | default=dict |
| created_at | DateTimeField | no | yes | indexed |

## ledger.JournalEntry

| Field | Type | Null | Blank | Notes |
| --- | --- | --- | --- | --- |
| id | UUIDField | no | no | PK; unique; default=uuid4 |
| entry_type | CharField | no | no | indexed |
| reference_type | CharField | no | no |  |
| reference_id | CharField | no | no |  |
| description | CharField | no | yes |  |
| metadata | JSONField | no | yes | default=dict |
| created_by | ForeignKey -> accounts.User | yes | yes | indexed |
| created_at | DateTimeField | no | yes | indexed |

Constraints: `uniq_journal_entry_reference`

## ledger.LedgerAccount

| Field | Type | Null | Blank | Notes |
| --- | --- | --- | --- | --- |
| id | BigAutoField | no | yes | PK; unique |
| code | CharField | no | no | unique |
| name | CharField | no | no |  |
| type | CharField | no | no | choices=ASSET, LIABILITY, EQUITY, REVENUE, EXPENSE |
| is_active | BooleanField | no | no | default=True |

## ledger.LedgerLine

| Field | Type | Null | Blank | Notes |
| --- | --- | --- | --- | --- |
| id | BigAutoField | no | yes | PK; unique |
| entry | ForeignKey -> ledger.JournalEntry | no | no | indexed |
| account | ForeignKey -> ledger.LedgerAccount | no | no | indexed |
| debit_rial | PositiveBigIntegerField | no | no | default=0 |
| credit_rial | PositiveBigIntegerField | no | no | default=0 |
| memo | CharField | no | yes |  |
| created_at | DateTimeField | no | yes |  |

Constraints: `ledger_line_exactly_one_side_positive`

## listings.Listing

| Field | Type | Null | Blank | Notes |
| --- | --- | --- | --- | --- |
| id | BigAutoField | no | yes | PK; unique |
| created_at | DateTimeField | no | yes | indexed |
| updated_at | DateTimeField | no | yes |  |
| seller | ForeignKey -> accounts.User | no | no | indexed |
| book_edition | ForeignKey -> catalog.BookEdition | no | no | indexed |
| condition | CharField | no | no | choices=NEW, LIKE_NEW, GOOD, FAIR, POOR |
| description | TextField | no | yes |  |
| defects_description | TextField | no | yes |  |
| price_rial | PositiveBigIntegerField | no | no |  |
| status | CharField | no | no | default=DRAFT; choices=DRAFT, ACTIVE, RESERVED, SOLD, UNAVAILABLE, REMOVED |
| published_at | DateTimeField | yes | yes |  |
| sold_at | DateTimeField | yes | yes |  |
| removed_at | DateTimeField | yes | yes |  |
| admin_note | TextField | no | yes |  |

Constraints: `listing_price_positive`

## listings.ListingImage

| Field | Type | Null | Blank | Notes |
| --- | --- | --- | --- | --- |
| id | BigAutoField | no | yes | PK; unique |
| created_at | DateTimeField | no | yes | indexed |
| updated_at | DateTimeField | no | yes |  |
| listing | ForeignKey -> listings.Listing | no | no | indexed |
| image | FileField | no | no |  |
| is_primary | BooleanField | no | no | default=False |
| is_active | BooleanField | no | no | default=True |
| sort_order | PositiveSmallIntegerField | no | no | default=0 |

Constraints: `uniq_primary_active_image_per_listing`

## listings.ListingReport

| Field | Type | Null | Blank | Notes |
| --- | --- | --- | --- | --- |
| id | BigAutoField | no | yes | PK; unique |
| created_at | DateTimeField | no | yes | indexed |
| updated_at | DateTimeField | no | yes |  |
| listing | ForeignKey -> listings.Listing | no | no | indexed |
| reporter | ForeignKey -> accounts.User | no | no | indexed |
| reason | CharField | no | no | choices=WRONG_INFO, FRAUD, PROHIBITED, OTHER |
| description | TextField | no | yes |  |
| status | CharField | no | no | default=OPEN; choices=OPEN, REVIEWED, DISMISSED |
| admin_note | TextField | no | yes |  |
| reviewed_at | DateTimeField | yes | yes |  |
| reviewed_by | ForeignKey -> accounts.User | yes | yes | indexed |

Constraints: `uniq_open_report_per_user_listing`

## notifications.Notification

| Field | Type | Null | Blank | Notes |
| --- | --- | --- | --- | --- |
| id | BigAutoField | no | yes | PK; unique |
| created_at | DateTimeField | no | yes | indexed |
| updated_at | DateTimeField | no | yes |  |
| user | ForeignKey -> accounts.User | no | no | indexed |
| type | CharField | no | no | default=ORDER; choices=ORDER, PAYMENT, REFUND, DISPUTE, SETTLEMENT, VERIFICATION, SECURITY |
| title | CharField | no | no |  |
| body | TextField | no | yes |  |
| metadata | JSONField | no | yes | default=dict |
| read_at | DateTimeField | yes | yes |  |

## orders.CancellationRequest

| Field | Type | Null | Blank | Notes |
| --- | --- | --- | --- | --- |
| id | BigAutoField | no | yes | PK; unique |
| created_at | DateTimeField | no | yes | indexed |
| updated_at | DateTimeField | no | yes |  |
| order | ForeignKey -> orders.Order | no | no | indexed |
| requested_by | ForeignKey -> accounts.User | no | no | indexed |
| reason | TextField | no | no |  |
| status | CharField | no | no | default=PENDING; choices=PENDING, APPROVED, REJECTED, WITHDRAWN |
| previous_order_status | CharField | no | no |  |
| decided_by | ForeignKey -> accounts.User | yes | yes | indexed |
| decided_at | DateTimeField | yes | yes |  |
| decision_reason | TextField | no | yes |  |

Constraints: `uniq_pending_cancellation_per_order`

## orders.Order

| Field | Type | Null | Blank | Notes |
| --- | --- | --- | --- | --- |
| created_at | DateTimeField | no | yes | indexed |
| updated_at | DateTimeField | no | yes |  |
| id | UUIDField | no | no | PK; unique; default=uuid4 |
| buyer | ForeignKey -> accounts.User | no | no | indexed |
| seller | ForeignKey -> accounts.User | yes | yes | indexed |
| kind | CharField | no | no | choices=C2C, SUPPLIED |
| status | CharField | no | no | default=AWAITING_PAYMENT; choices=PENDING, ACCEPTED, AWAITING_PAYMENT, PAID, READY_FOR_HANDOVER, COMPLETED, CANCELLATION_REVIEW, CANCELLED, DISPUTED, REFUND_PENDING, REFUNDED, EXPIRED |
| listing | ForeignKey -> listings.Listing | yes | yes | indexed |
| sourcing_offer | ForeignKey -> sourcing.SourcingOffer | yes | yes | indexed |
| item_price_rial | PositiveBigIntegerField | no | no |  |
| shipping_fee_rial | PositiveBigIntegerField | no | no | default=0 |
| total_amount_rial | PositiveBigIntegerField | no | no |  |
| delivery_method | CharField | no | no | default=IN_PERSON; choices=IN_PERSON, POSTAL |
| reserved_at | DateTimeField | yes | yes |  |
| reservation_expires_at | DateTimeField | yes | yes | indexed |
| quote_expires_at | DateTimeField | yes | yes |  |
| paid_at | DateTimeField | yes | yes |  |
| ready_for_handover_at | DateTimeField | yes | yes |  |
| completed_at | DateTimeField | yes | yes |  |
| cancelled_at | DateTimeField | yes | yes |  |
| expired_at | DateTimeField | yes | yes |  |
| refunded_at | DateTimeField | yes | yes |  |
| notes | TextField | no | yes |  |

Constraints: `order_total_matches_prices`, `order_item_price_positive`, `order_source_matches_kind`

## orders.OrderItem

| Field | Type | Null | Blank | Notes |
| --- | --- | --- | --- | --- |
| id | BigAutoField | no | yes | PK; unique |
| created_at | DateTimeField | no | yes | indexed |
| updated_at | DateTimeField | no | yes |  |
| order | OneToOneField -> orders.Order | no | no | unique; indexed |
| source_type | CharField | no | no | choices=C2C, SUPPLIED |
| listing | ForeignKey -> listings.Listing | yes | yes | indexed |
| sourcing_offer | ForeignKey -> sourcing.SourcingOffer | yes | yes | indexed |
| title_snapshot | CharField | no | no |  |
| unit_price_rial | PositiveBigIntegerField | no | no |  |
| quantity | PositiveSmallIntegerField | no | no | default=1 |

Constraints: `mvp_single_item_quantity`, `order_item_source_consistency`

## orders.OrderStatusEvent

| Field | Type | Null | Blank | Notes |
| --- | --- | --- | --- | --- |
| id | BigAutoField | no | yes | PK; unique |
| order | ForeignKey -> orders.Order | no | no | indexed |
| from_status | CharField | no | yes |  |
| to_status | CharField | no | no |  |
| actor | ForeignKey -> accounts.User | yes | yes | indexed |
| reason | CharField | no | yes |  |
| metadata | JSONField | no | yes | default=dict |
| created_at | DateTimeField | no | yes | indexed |

## payments.Payment

| Field | Type | Null | Blank | Notes |
| --- | --- | --- | --- | --- |
| created_at | DateTimeField | no | yes | indexed |
| updated_at | DateTimeField | no | yes |  |
| id | UUIDField | no | no | PK; unique; default=uuid4 |
| order | ForeignKey -> orders.Order | no | no | indexed |
| provider | CharField | no | no |  |
| provider_reference | CharField | no | no | indexed |
| provider_transaction_id | CharField | no | yes |  |
| amount_rial | PositiveBigIntegerField | no | no |  |
| currency | CharField | no | no | default=IRR |
| status | CharField | no | no | default=INITIATED; choices=INITIATED, INITIATION_UNKNOWN, PENDING, VERIFIED, FAILED, CANCELLED, LATE_SUCCESS, REFUND_PENDING, PARTIALLY_REFUNDED, REFUNDED |
| idempotency_key | CharField | no | no | unique |
| checkout_url | CharField | no | yes |  |
| failure_reason | CharField | no | yes |  |
| initiated_by | ForeignKey -> accounts.User | no | no | indexed |
| verified_at | DateTimeField | yes | yes |  |
| failed_at | DateTimeField | yes | yes |  |
| late_success_at | DateTimeField | yes | yes |  |
| refunded_amount_rial | PositiveBigIntegerField | no | no | default=0 |

Constraints: `uniq_provider_transaction_id`, `uniq_active_payment_per_order`, `payment_amount_positive`, `payment_refunded_lte_amount`

## payments.PaymentEvent

| Field | Type | Null | Blank | Notes |
| --- | --- | --- | --- | --- |
| id | UUIDField | no | no | PK; unique; default=uuid4 |
| payment | ForeignKey -> payments.Payment | no | no | indexed |
| provider | CharField | no | no |  |
| provider_event_id | CharField | no | yes |  |
| event_type | CharField | no | no | choices=INITIATED, WEBHOOK, VERIFY, STATE_CHANGE, REFUND |
| signature_verified | BooleanField | no | no | default=False |
| accepted | BooleanField | no | no | default=True |
| rejection_reason | CharField | no | yes |  |
| payment_status_after | CharField | no | yes |  |
| payload | JSONField | no | yes | default=dict |
| created_at | DateTimeField | no | yes | indexed |

Constraints: `uniq_provider_webhook_event`

## reconciliation.DiscrepancyAction

| Field | Type | Null | Blank | Notes |
| --- | --- | --- | --- | --- |
| id | UUIDField | no | no | PK; unique; default=uuid4 |
| discrepancy | ForeignKey -> reconciliation.FinancialDiscrepancy | no | no | indexed |
| actor | ForeignKey -> accounts.User | yes | yes | indexed |
| action | CharField | no | no | choices=CREATED, INVESTIGATING, WAITING_PROVIDER, RESOLVED, CONFIRMED_LOSS, CLOSED, HOLD_CREATED, HOLD_RELEASED, NOTE |
| note | TextField | no | yes |  |
| metadata | JSONField | no | yes | default=dict |
| created_at | DateTimeField | no | yes | indexed |

## reconciliation.ExternalTransaction

| Field | Type | Null | Blank | Notes |
| --- | --- | --- | --- | --- |
| id | UUIDField | no | no | PK; unique; default=uuid4 |
| batch | ForeignKey -> reconciliation.ReconciliationBatch | no | no | indexed |
| provider | CharField | no | no |  |
| external_reference | CharField | no | no |  |
| transaction_type | CharField | no | no | choices=PAYMENT, REFUND, PAYOUT |
| amount_rial | BigIntegerField | no | no |  |
| currency | CharField | no | no | default=IRR |
| occurred_at | DateTimeField | no | no |  |
| description | CharField | no | yes |  |
| raw_data | JSONField | no | yes | default=dict |
| created_at | DateTimeField | no | yes | indexed |

Constraints: `uniq_external_txn_reference`, `external_txn_amount_positive`

## reconciliation.FinancialDiscrepancy

| Field | Type | Null | Blank | Notes |
| --- | --- | --- | --- | --- |
| created_at | DateTimeField | no | yes | indexed |
| updated_at | DateTimeField | no | yes |  |
| id | UUIDField | no | no | PK; unique; default=uuid4 |
| batch | ForeignKey -> reconciliation.ReconciliationBatch | no | no | indexed |
| type | CharField | no | no | choices=MISSING_PAYMENT, DUPLICATE_PAYMENT, AMOUNT_MISMATCH, UNMATCHED_TRANSACTION, PAYOUT_MISSING, PAYOUT_AMOUNT_MISMATCH, REFUND_MISMATCH |
| status | CharField | no | no | default=OPEN; choices=OPEN, INVESTIGATING, WAITING_PROVIDER, RESOLVED, CONFIRMED_LOSS, CLOSED |
| external_transaction | ForeignKey -> reconciliation.ExternalTransaction | yes | yes | indexed |
| order | ForeignKey -> orders.Order | yes | yes | indexed |
| payment | ForeignKey -> payments.Payment | yes | yes | indexed |
| refund | ForeignKey -> refunds.Refund | yes | yes | indexed |
| payout | ForeignKey -> settlements.SellerPayout | yes | yes | indexed |
| expected_amount_rial | BigIntegerField | yes | yes |  |
| actual_amount_rial | BigIntegerField | yes | yes |  |
| description | TextField | no | no |  |
| settlement_hold | ForeignKey -> settlements.SettlementHold | yes | yes | indexed |
| resolved_by | ForeignKey -> accounts.User | yes | yes | indexed |
| resolved_at | DateTimeField | yes | yes |  |
| resolution_note | TextField | no | yes |  |

Constraints: `discrepancy_expected_nonnegative`, `discrepancy_actual_nonnegative`

## reconciliation.ReconciliationBatch

| Field | Type | Null | Blank | Notes |
| --- | --- | --- | --- | --- |
| created_at | DateTimeField | no | yes | indexed |
| updated_at | DateTimeField | no | yes |  |
| id | UUIDField | no | no | PK; unique; default=uuid4 |
| provider | CharField | no | no |  |
| batch_date | DateField | no | no |  |
| status | CharField | no | no | default=OPEN; choices=OPEN, RUNNING, COMPLETED, FAILED |
| source | CharField | no | no | default=API_IMPORT |
| source_file_name | CharField | no | yes |  |
| imported_count | PositiveIntegerField | no | no | default=0 |
| matched_count | PositiveIntegerField | no | no | default=0 |
| discrepancy_count | PositiveIntegerField | no | no | default=0 |
| external_total_rial | BigIntegerField | no | no | default=0 |
| created_by | ForeignKey -> accounts.User | yes | yes | indexed |
| run_at | DateTimeField | yes | yes |  |
| notes | TextField | no | yes |  |

Constraints: `uniq_recon_batch_provider_day`

## reconciliation.ReconciliationItem

| Field | Type | Null | Blank | Notes |
| --- | --- | --- | --- | --- |
| id | BigAutoField | no | yes | PK; unique |
| created_at | DateTimeField | no | yes | indexed |
| updated_at | DateTimeField | no | yes |  |
| batch | ForeignKey -> reconciliation.ReconciliationBatch | no | no | indexed |
| external_transaction | ForeignKey -> reconciliation.ExternalTransaction | yes | yes | indexed |
| internal_type | CharField | no | no | default=NONE; choices=PAYMENT, REFUND, PAYOUT, NONE |
| internal_id | CharField | no | yes |  |
| match_status | CharField | no | no | choices=MATCHED, MISMATCH, UNMATCHED, MISSING, DUPLICATE |
| note | CharField | no | yes |  |

## refunds.Refund

| Field | Type | Null | Blank | Notes |
| --- | --- | --- | --- | --- |
| created_at | DateTimeField | no | yes | indexed |
| updated_at | DateTimeField | no | yes |  |
| id | UUIDField | no | no | PK; unique; default=uuid4 |
| payment | ForeignKey -> payments.Payment | no | no | indexed |
| order | ForeignKey -> orders.Order | no | no | indexed |
| requested_by | ForeignKey -> accounts.User | yes | yes | indexed |
| origin | CharField | no | no | default=BUYER_REQUEST; choices=BUYER_REQUEST, CANCELLATION, DISPUTE, SUPPLY_FAILURE, ADMIN |
| amount_rial | PositiveBigIntegerField | no | no |  |
| reason | TextField | no | no |  |
| method | CharField | no | no | default=ORIGINAL_PAYMENT; choices=ORIGINAL_PAYMENT, STORE_CREDIT |
| status | CharField | no | no | default=REQUESTED; choices=REQUESTED, ADMIN_APPROVED, ADMIN_REJECTED, PROCESSING, COMPLETED, FAILED, CANCELLED |
| idempotency_key | CharField | no | no | unique |
| decided_by | ForeignKey -> accounts.User | yes | yes | indexed |
| decided_at | DateTimeField | yes | yes |  |
| decision_note | TextField | no | yes |  |
| provider_refund_id | CharField | no | yes |  |
| processed_at | DateTimeField | yes | yes |  |
| failed_at | DateTimeField | yes | yes |  |
| failure_reason | CharField | no | yes |  |
| ledger_entry | ForeignKey -> ledger.JournalEntry | yes | yes | indexed |
| metadata | JSONField | no | yes | default=dict |

Constraints: `refund_amount_positive`, `refund_store_credit_inactive_mvp`

## reservations.ListingReservation

| Field | Type | Null | Blank | Notes |
| --- | --- | --- | --- | --- |
| id | BigAutoField | no | yes | PK; unique |
| created_at | DateTimeField | no | yes | indexed |
| updated_at | DateTimeField | no | yes |  |
| listing | ForeignKey -> listings.Listing | no | no | indexed |
| order | OneToOneField -> orders.Order | no | no | unique; indexed |
| buyer | ForeignKey -> accounts.User | no | no | indexed |
| status | CharField | no | no | default=ACTIVE; choices=ACTIVE, EXPIRED, CONSUMED, CANCELLED |
| reserved_at | DateTimeField | no | no | default=now |
| reservation_expires_at | DateTimeField | no | no |  |
| ended_at | DateTimeField | yes | yes |  |

Constraints: `uniq_active_reservation_per_listing`, `reservation_expiry_after_start`

## sessions.Session

| Field | Type | Null | Blank | Notes |
| --- | --- | --- | --- | --- |
| session_key | CharField | no | no | PK; unique |
| session_data | TextField | no | no |  |
| expire_date | DateTimeField | no | no | indexed |

## settlements.PayoutEvent

| Field | Type | Null | Blank | Notes |
| --- | --- | --- | --- | --- |
| id | UUIDField | no | no | PK; unique; default=uuid4 |
| payout | ForeignKey -> settlements.SellerPayout | no | no | indexed |
| event_type | CharField | no | no | choices=BATCHED, PROCESSING, PAID, FAILED, HOLD, HOLD_RELEASED, REVERSED |
| actor | ForeignKey -> accounts.User | yes | yes | indexed |
| note | TextField | no | yes |  |
| metadata | JSONField | no | yes | default=dict |
| created_at | DateTimeField | no | yes | indexed |

## settlements.SellerPayout

| Field | Type | Null | Blank | Notes |
| --- | --- | --- | --- | --- |
| created_at | DateTimeField | no | yes | indexed |
| updated_at | DateTimeField | no | yes |  |
| id | UUIDField | no | no | PK; unique; default=uuid4 |
| batch | ForeignKey -> settlements.SettlementBatch | no | no | indexed |
| seller | ForeignKey -> accounts.User | no | no | indexed |
| order | OneToOneField -> orders.Order | no | no | unique; indexed |
| amount_rial | PositiveBigIntegerField | no | no |  |
| commission_rial | PositiveBigIntegerField | no | no |  |
| bank_account | ForeignKey -> bank_accounts.SellerPayoutAccount | no | no | indexed |
| bank_account_holder_snapshot | CharField | no | no |  |
| iban_masked_snapshot | CharField | no | no |  |
| bank_name_snapshot | CharField | no | yes |  |
| status | CharField | no | no | default=BATCHED; choices=NOT_ELIGIBLE, ELIGIBLE, ON_HOLD, BATCHED, PROCESSING, PAID, FAILED, REVERSED |
| idempotency_key | CharField | no | no | unique |
| provider | CharField | no | yes |  |
| provider_reference | CharField | no | yes |  |
| paid_at | DateTimeField | yes | yes |  |
| failed_at | DateTimeField | yes | yes |  |
| failure_reason | CharField | no | yes |  |
| hold_reason | CharField | no | yes |  |
| ledger_entry | ForeignKey -> ledger.JournalEntry | yes | yes | indexed |

Constraints: `payout_amount_nonnegative`, `uniq_payout_per_order`

## settlements.SettlementBatch

| Field | Type | Null | Blank | Notes |
| --- | --- | --- | --- | --- |
| created_at | DateTimeField | no | yes | indexed |
| updated_at | DateTimeField | no | yes |  |
| id | UUIDField | no | no | PK; unique; default=uuid4 |
| batch_date | DateField | no | no | unique |
| status | CharField | no | no | default=DRAFT; choices=DRAFT, PROCESSING, COMPLETED, FAILED |
| total_amount_rial | PositiveBigIntegerField | no | no | default=0 |
| payout_count | PositiveIntegerField | no | no | default=0 |
| created_by | ForeignKey -> accounts.User | yes | yes | indexed |
| run_at | DateTimeField | yes | yes |  |
| completed_at | DateTimeField | yes | yes |  |
| notes | TextField | no | yes |  |

## settlements.SettlementHold

| Field | Type | Null | Blank | Notes |
| --- | --- | --- | --- | --- |
| id | BigAutoField | no | yes | PK; unique |
| created_at | DateTimeField | no | yes | indexed |
| updated_at | DateTimeField | no | yes |  |
| order | ForeignKey -> orders.Order | yes | yes | indexed |
| seller | ForeignKey -> accounts.User | yes | yes | indexed |
| source_type | CharField | no | no |  |
| source_id | CharField | no | no |  |
| reason | CharField | no | no |  |
| is_active | BooleanField | no | no | indexed; default=True |
| created_by | ForeignKey -> accounts.User | yes | yes | indexed |
| released_at | DateTimeField | yes | yes |  |
| released_by | ForeignKey -> accounts.User | yes | yes | indexed |
| release_note | TextField | no | yes |  |

Constraints: `uniq_active_hold_per_source`

## sourcing.BookRequest

| Field | Type | Null | Blank | Notes |
| --- | --- | --- | --- | --- |
| id | BigAutoField | no | yes | PK; unique |
| created_at | DateTimeField | no | yes | indexed |
| updated_at | DateTimeField | no | yes |  |
| requester | ForeignKey -> accounts.User | no | no | indexed |
| title | CharField | no | no |  |
| author | CharField | no | yes |  |
| isbn | CharField | no | yes |  |
| edition_notes | TextField | no | yes |  |
| max_budget_rial | PositiveBigIntegerField | yes | yes |  |
| status | CharField | no | no | default=OPEN; choices=OPEN, QUOTED, ACCEPTED, FULFILLED, CANCELLED, EXPIRED |
| admin_note | TextField | no | yes |  |

## sourcing.InventoryItem

| Field | Type | Null | Blank | Notes |
| --- | --- | --- | --- | --- |
| id | BigAutoField | no | yes | PK; unique |
| created_at | DateTimeField | no | yes | indexed |
| updated_at | DateTimeField | no | yes |  |
| book_edition | ForeignKey -> catalog.BookEdition | no | no | indexed; status/edition reporting index |
| purchase | ForeignKey -> sourcing.SupplierPurchase | yes | yes | one row per physical copy; unique with `copy_number`; null for legacy standalone stock |
| allocated_order | ForeignKey -> orders.Order | yes | yes | indexed with status; current reservation/sale owner |
| copy_number | PositiveSmallIntegerField | no | no | default=1; 1-based copy number within the purchase |
| condition | CharField | no | no | default=GOOD |
| cost_rial | PositiveBigIntegerField | no | no | per-copy landed cost (unit + direct) |
| status | CharField | no | no | default=AVAILABLE; choices=AVAILABLE, RESERVED, SOLD, DAMAGED |
| cost_recognized_at_receipt | BooleanField | no | no | default=False; true only for the single copy allocated to a live order whose unit cost was expensed to `SUPPLIED_COGS` at supplier receipt; such a copy never posts sale COGS again |
| notes | TextField | no | yes | release/damage/reservation audit notes |

## sourcing.SourcingOffer

| Field | Type | Null | Blank | Notes |
| --- | --- | --- | --- | --- |
| id | BigAutoField | no | yes | PK; unique |
| created_at | DateTimeField | no | yes | indexed |
| updated_at | DateTimeField | no | yes |  |
| book_request | ForeignKey -> sourcing.BookRequest | no | no | indexed |
| supplier | ForeignKey -> sourcing.Supplier | no | no | indexed |
| book_edition | ForeignKey -> catalog.BookEdition | yes | yes | indexed |
| title_snapshot | CharField | no | no |  |
| sale_price_rial | PositiveBigIntegerField | no | no |  |
| supply_cost_rial | PositiveBigIntegerField | no | no |  |
| direct_cost_rial | PositiveBigIntegerField | no | no | default=0 |
| quantity_available | PositiveSmallIntegerField | no | no | default=1 |
| expires_at | DateTimeField | no | no | indexed |
| status | CharField | no | no | default=ACTIVE; choices=ACTIVE, ACCEPTED, EXPIRED, CANCELLED |
| notes | TextField | no | yes |  |
| created_by | ForeignKey -> accounts.User | yes | yes | indexed |

Constraints: `offer_sale_price_positive`

## sourcing.Supplier

| Field | Type | Null | Blank | Notes |
| --- | --- | --- | --- | --- |
| id | BigAutoField | no | yes | PK; unique |
| created_at | DateTimeField | no | yes | indexed |
| updated_at | DateTimeField | no | yes |  |
| name | CharField | no | no | unique |
| contact_name | CharField | no | yes |  |
| phone | CharField | no | yes |  |
| email | CharField | no | yes |  |
| notes | TextField | no | yes |  |
| is_active | BooleanField | no | no | indexed; default=True |

## sourcing.SupplierPurchase

| Field | Type | Null | Blank | Notes |
| --- | --- | --- | --- | --- |
| id | BigAutoField | no | yes | PK; unique |
| created_at | DateTimeField | no | yes | indexed |
| updated_at | DateTimeField | no | yes |  |
| order | OneToOneField -> orders.Order | yes | yes | unique; indexed; one fulfillment purchase per paid order |
| offer | ForeignKey -> sourcing.SourcingOffer | no | no | indexed |
| supplier | ForeignKey -> sourcing.Supplier | no | no | indexed |
| quantity | PositiveSmallIntegerField | no | no | default=1 |
| unit_cost_rial | PositiveBigIntegerField | no | no |  |
| direct_cost_rial | PositiveBigIntegerField | no | no | default=0 |
| status | CharField | no | no | default=DRAFT; choices=DRAFT, ORDERED, RECEIVED, CANCELLED, FAILED_SUPPLY |
| invoice_reference | CharField | no | yes |  |
| purchased_at | DateTimeField | yes | yes |  |
| received_at | DateTimeField | yes | yes |  |
| notes | TextField | no | yes |  |

Constraints: `purchase_quantity_positive`
Indexes: `purchase_status_idx`, `purchase_offer_status_idx`

## token_blacklist.BlacklistedToken

| Field | Type | Null | Blank | Notes |
| --- | --- | --- | --- | --- |
| id | BigAutoField | no | yes | PK; unique |
| token | OneToOneField -> token_blacklist.OutstandingToken | no | no | unique; indexed |
| blacklisted_at | DateTimeField | no | yes |  |

## token_blacklist.OutstandingToken

| Field | Type | Null | Blank | Notes |
| --- | --- | --- | --- | --- |
| id | BigAutoField | no | yes | PK; unique |
| user | ForeignKey -> accounts.User | yes | yes | indexed |
| jti | CharField | no | no | unique |
| token | TextField | no | no |  |
| created_at | DateTimeField | yes | yes |  |
| expires_at | DateTimeField | no | no |  |

## universities.University

| Field | Type | Null | Blank | Notes |
| --- | --- | --- | --- | --- |
| id | BigAutoField | no | yes | PK; unique |
| created_at | DateTimeField | no | yes | indexed |
| updated_at | DateTimeField | no | yes |  |
| name | CharField | no | no | unique |
| slug | SlugField | no | no | unique; indexed |
| city | CharField | no | yes |  |
| is_active | BooleanField | no | no | indexed; default=True |

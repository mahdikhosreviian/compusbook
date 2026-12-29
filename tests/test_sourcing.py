"""Sourcing requests, quotes, supplied orders, purchases and inventory tests."""

from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from importlib import import_module
from threading import Barrier

import pytest
from django.apps import apps as django_apps
from django.db import connection, connections, transaction
from django.test import override_settings
from django.utils import timezone

from apps.audit.models import AuditLog
from apps.commissions.models import CommissionSnapshot
from apps.deliveries.models import DeliveryConfirmation
from apps.deliveries.services import confirm_in_person_delivery
from apps.ledger.models import JournalEntry, LedgerAccount
from apps.ledger.services import account_balance_rial
from apps.orders.models import Order
from apps.orders.services import (
    cancel_unpaid_order,
    create_cancellation_request,
    create_supplied_order_from_offer,
    decide_cancellation_request,
)
from apps.payments.models import Payment
from apps.refunds.models import Refund
from apps.refunds.services import process_approved_refund
from apps.settlements.services import settlement_block_reason
from apps.sourcing.models import (
    BookRequest,
    InventoryItem,
    SourcingOffer,
    Supplier,
    SupplierPurchase,
)
from apps.sourcing.services import (
    accept_sourcing_offer,
    cancel_book_request,
    create_book_request,
    create_manual_purchase,
    create_purchase_for_paid_order,
    create_sourcing_offer,
    deliverable_inventory_item_for_order,
    expire_due_offers,
    fail_supply,
    mark_purchase_received,
    require_deliverable_inventory_item_for_order,
    reserve_inventory_for_order,
    update_inventory_status,
    update_purchase_costs,
)
from common.exceptions import BusinessError, ConflictError

pytestmark = pytest.mark.django_db


@pytest.fixture
def supplier(db):
    return Supplier.objects.create(name="Campus Book Distributor", phone="02100000000")


@pytest.fixture
def book_request(student):
    return create_book_request(
        requester=student,
        title="Introduction to Algorithms",
        author="Cormen",
        max_budget_rial=2_000_000,
    )


@pytest.fixture
def offer(book_request, supplier, book_edition, admin_user):
    return create_sourcing_offer(
        actor=admin_user,
        book_request=book_request,
        supplier=supplier,
        book_edition=book_edition,
        sale_price_rial=1_200_000,
        supply_cost_rial=800_000,
        direct_cost_rial=50_000,
        quantity_available=2,
        expires_at=timezone.now() + timedelta(hours=48),
    )


def test_only_verified_students_can_request_books(make_user):
    unverified = make_user(full_name="Unverified Requester", verified=False)
    with pytest.raises(BusinessError) as exc:
        create_book_request(requester=unverified, title="Some Book")
    assert exc.value.default_code == "student_not_verified"


def test_offer_creation_marks_request_quoted(book_request, supplier, book_edition, admin_user):
    offer = create_sourcing_offer(
        actor=admin_user,
        book_request=book_request,
        supplier=supplier,
        book_edition=book_edition,
        sale_price_rial=1_200_000,
        supply_cost_rial=800_000,
        expires_at=timezone.now() + timedelta(hours=24),
    )
    book_request.refresh_from_db()
    assert offer.status == SourcingOffer.Status.ACTIVE
    assert offer.title_snapshot == book_request.title
    assert book_request.status == BookRequest.Status.QUOTED


def test_offer_creation_validates_amounts_and_expiry(
    book_request, supplier, book_edition, admin_user
):
    with pytest.raises(BusinessError) as exc:
        create_sourcing_offer(
            actor=admin_user,
            book_request=book_request,
            supplier=supplier,
            book_edition=book_edition,
            sale_price_rial=0,
            supply_cost_rial=100_000,
            expires_at=timezone.now() + timedelta(hours=1),
        )
    assert exc.value.default_code == "invalid_offer_amount"
    with pytest.raises(BusinessError) as exc:
        create_sourcing_offer(
            actor=admin_user,
            book_request=book_request,
            supplier=supplier,
            sale_price_rial=1_000_000,
            supply_cost_rial=100_000,
            expires_at=timezone.now() - timedelta(minutes=1),
        )
    assert exc.value.default_code == "offer_already_expired"


def test_accept_offer_only_by_requester(offer, other_student):
    with pytest.raises(BusinessError) as exc:
        accept_sourcing_offer(offer=offer, buyer=other_student)
    assert exc.value.default_code == "not_offer_owner"


def test_accept_offer_creates_supplied_order_with_zero_commission(offer, student):
    order = accept_sourcing_offer(offer=offer, buyer=student)
    assert order.kind == Order.Kind.SUPPLIED
    assert order.seller_id is None
    assert order.status == Order.Status.AWAITING_PAYMENT
    assert order.item_price_rial == 1_200_000
    assert order.total_amount_rial == 1_200_000
    assert order.shipping_fee_rial == 0
    assert order.quote_expires_at == offer.expires_at
    assert order.sourcing_offer_id == offer.pk
    item = order.item
    assert item.source_type == "SUPPLIED"
    assert item.title_snapshot == offer.title_snapshot
    commission = order.commission
    assert commission.kind == CommissionSnapshot.Kind.SUPPLIED
    assert commission.rate_bps == 0
    assert commission.amount_rial == 0
    assert commission.base_rial == 1_200_000
    assert commission.minimum_fee_rial is None

    offer.refresh_from_db()
    assert offer.quantity_available == 1
    assert offer.status == SourcingOffer.Status.ACTIVE
    offer.book_request.refresh_from_db()
    assert offer.book_request.status == BookRequest.Status.ACCEPTED


def test_accept_last_unit_marks_offer_accepted(offer, student):
    accept_sourcing_offer(offer=offer, buyer=student)
    offer.refresh_from_db()
    assert offer.quantity_available == 1
    accept_sourcing_offer(offer=offer, buyer=student)
    offer.refresh_from_db()
    assert offer.quantity_available == 0
    assert offer.status == SourcingOffer.Status.ACCEPTED
    with pytest.raises(ConflictError) as exc:
        accept_sourcing_offer(offer=offer, buyer=student)
    assert exc.value.default_code == "offer_not_active"


def test_expired_offer_cannot_be_accepted(offer, student):
    offer.expires_at = timezone.now() - timedelta(minutes=1)
    offer.save(update_fields=["expires_at", "updated_at"])
    with pytest.raises(ConflictError) as exc:
        accept_sourcing_offer(offer=offer, buyer=student)
    assert exc.value.default_code == "offer_expired"
    offer.refresh_from_db()
    assert offer.status == SourcingOffer.Status.EXPIRED


def test_expiry_job_expires_due_offers(offer, admin_user):
    offer.expires_at = timezone.now() - timedelta(minutes=5)
    offer.save(update_fields=["expires_at", "updated_at"])
    assert expire_due_offers() == 1
    offer.refresh_from_db()
    assert offer.status == SourcingOffer.Status.EXPIRED


def test_cancelled_request_cancels_active_offers(offer, student):
    cancelled = cancel_book_request(book_request=offer.book_request, actor=student, reason="Found it.")
    assert cancelled.status == BookRequest.Status.CANCELLED
    offer.refresh_from_db()
    assert offer.status == SourcingOffer.Status.CANCELLED


def test_paid_supplied_order_creates_supplier_purchase(offer, student, pay_order, admin_user):
    order = accept_sourcing_offer(offer=offer, buyer=student)
    pay_order(order, student, f"supplied-{order.pk}")
    order.refresh_from_db()
    # Payment creates the purchase but ORDERED is not physical receipt, so the
    # order stays PAID rather than claiming it is ready for handover.
    assert order.status == Order.Status.PAID
    purchase = SupplierPurchase.objects.get(offer=offer)
    assert purchase.status == SupplierPurchase.Status.ORDERED
    assert purchase.quantity == 1
    assert purchase.unit_cost_rial == 800_000
    assert purchase.direct_cost_rial == 50_000
    assert purchase.total_cost_rial == 850_000
    assert not InventoryItem.objects.filter(allocated_order=order).exists()

    # Paying twice or recreating the purchase is idempotent at the order level.
    assert create_purchase_for_paid_order(order=order).pk == purchase.pk
    assert SupplierPurchase.objects.filter(offer=offer).count() == 1

    # Explicit receipt creates the physical copy and only then makes the order
    # ready for the buyer's in-person confirmation.
    mark_purchase_received(purchase=purchase, admin=admin_user)
    order.refresh_from_db()
    assert order.status == Order.Status.READY_FOR_HANDOVER
    item = InventoryItem.objects.get(allocated_order=order)
    assert item.status == InventoryItem.Status.RESERVED
    assert item.purchase_id == purchase.pk


def test_cancelled_request_rejects_new_offers_and_acceptance(
    book_request, supplier, book_edition, admin_user, student
):
    cancel_book_request(book_request=book_request, actor=student, reason="No longer needed.")
    with pytest.raises(ConflictError) as exc:
        create_sourcing_offer(
            actor=admin_user,
            book_request=book_request,
            supplier=supplier,
            book_edition=book_edition,
            sale_price_rial=1_000_000,
            supply_cost_rial=500_000,
            expires_at=timezone.now() + timedelta(hours=24),
        )
    assert exc.value.default_code == "invalid_book_request_state"


def test_multi_quantity_offer_gets_one_purchase_per_order(
    offer, student, pay_order, admin_user
):
    order_one = accept_sourcing_offer(offer=offer, buyer=student)
    order_two = accept_sourcing_offer(offer=offer, buyer=student)
    assert order_one.pk != order_two.pk

    pay_order(order_one, student, f"multi-one-{order_one.pk}")
    pay_order(order_two, student, f"multi-two-{order_two.pk}")
    order_one.refresh_from_db()
    order_two.refresh_from_db()
    assert order_one.status == Order.Status.PAID
    assert order_two.status == Order.Status.PAID

    purchases = list(SupplierPurchase.objects.filter(offer=offer))
    assert len(purchases) == 2
    assert {purchase.order_id for purchase in purchases} == {order_one.pk, order_two.pk}
    purchase_one = SupplierPurchase.objects.get(order=order_one)
    purchase_two = SupplierPurchase.objects.get(order=order_two)

    purchase_one = mark_purchase_received(purchase=purchase_one, admin=admin_user)
    purchase_two = mark_purchase_received(purchase=purchase_two, admin=admin_user)
    order_one.refresh_from_db()
    order_two.refresh_from_db()
    assert order_one.status == Order.Status.READY_FOR_HANDOVER
    assert order_two.status == Order.Status.READY_FOR_HANDOVER
    inventory_one = InventoryItem.objects.get(purchase=purchase_one)
    inventory_two = InventoryItem.objects.get(purchase=purchase_two)
    assert inventory_one.status == InventoryItem.Status.RESERVED
    assert inventory_two.status == InventoryItem.Status.RESERVED

    purchase_one = fail_supply(
        purchase=purchase_one,
        admin=admin_user,
        reason="Only one copy was actually available.",
    )
    order_one.refresh_from_db()
    order_two.refresh_from_db()
    purchase_two.refresh_from_db()
    inventory_one.refresh_from_db()
    inventory_two.refresh_from_db()
    assert order_one.status == Order.Status.REFUNDED
    assert order_two.status == Order.Status.READY_FOR_HANDOVER
    assert purchase_one.status == SupplierPurchase.Status.FAILED_SUPPLY
    assert purchase_two.status == SupplierPurchase.Status.RECEIVED
    assert inventory_one.status == InventoryItem.Status.DAMAGED
    assert inventory_two.status == InventoryItem.Status.RESERVED

    # The failed order's purchase reversal leaves exactly the live purchase in
    # the ledger: one COGS, one direct cost and one supplier payable.
    assert account_balance_rial(LedgerAccount.objects.get(code="SUPPLIED_COGS")) == 800_000
    assert (
        account_balance_rial(LedgerAccount.objects.get(code="SUPPLIED_DIRECT_COSTS"))
        == 50_000
    )
    assert (
        account_balance_rial(LedgerAccount.objects.get(code="SUPPLIER_PAYABLE"))
        == 850_000
    )

    confirm_in_person_delivery(order=order_two, actor=student)
    inventory_two.refresh_from_db()
    assert inventory_two.status == InventoryItem.Status.SOLD


def test_supplied_order_cannot_be_paid_after_quote_expiry(offer, student):
    from apps.payments.services import initiate_payment, verify_payment_server_side

    order = accept_sourcing_offer(offer=offer, buyer=student)
    payment = initiate_payment(
        order=order, actor=student, idempotency_key=f"supplied-late-{order.pk}"
    )
    past = timezone.now() - timedelta(minutes=1)
    Order.objects.filter(pk=order.pk).update(quote_expires_at=past)
    payment = verify_payment_server_side(payment=Payment.objects.get(pk=payment.pk), actor=student)
    order.refresh_from_db()
    payment.refresh_from_db()
    assert payment.status == Payment.Status.LATE_SUCCESS
    assert order.status == Order.Status.AWAITING_PAYMENT
    assert not SupplierPurchase.objects.filter(offer=offer).exists()


def test_manual_purchase_and_receipt_creates_inventory(offer, admin_user):
    purchase = create_manual_purchase(
        offer=offer,
        actor=admin_user,
        quantity=2,
        unit_cost_rial=780_000,
        direct_cost_rial=20_000,
        invoice_reference="INV-100",
    )
    assert purchase.total_cost_rial == 1_600_000
    with pytest.raises(ConflictError) as exc:
        create_manual_purchase(
            offer=offer, actor=admin_user, quantity=1, unit_cost_rial=1
        )
    assert exc.value.default_code == "purchase_exists"

    purchase = mark_purchase_received(
        purchase=purchase, admin=admin_user, invoice_reference="INV-100-R"
    )
    assert purchase.status == SupplierPurchase.Status.RECEIVED
    assert purchase.received_at is not None
    inventory_items = list(
        InventoryItem.objects.filter(purchase=purchase).order_by("copy_number")
    )
    assert len(inventory_items) == 2
    assert [item.copy_number for item in inventory_items] == [1, 2]
    assert {item.book_edition_id for item in inventory_items} == {offer.book_edition_id}
    assert {item.status for item in inventory_items} == {InventoryItem.Status.AVAILABLE}
    assert {item.cost_rial for item in inventory_items} == {800_000}

    assert account_balance_rial(LedgerAccount.objects.get(code="INVENTORY")) == 1_560_000
    assert (
        account_balance_rial(LedgerAccount.objects.get(code="SUPPLIED_DIRECT_COSTS"))
        == 40_000
    )
    assert (
        account_balance_rial(LedgerAccount.objects.get(code="SUPPLIER_PAYABLE"))
        == 1_600_000
    )

    with pytest.raises(ConflictError):
        mark_purchase_received(purchase=purchase, admin=admin_user)
    with pytest.raises(ConflictError) as exc:
        update_purchase_costs(purchase=purchase, actor=admin_user, unit_cost_rial=1)
    assert exc.value.default_code == "purchase_financials_frozen"


def test_inventory_status_update_validates_choices(offer, admin_user):
    purchase = create_manual_purchase(
        offer=offer, actor=admin_user, quantity=1, unit_cost_rial=700_000
    )
    purchase = mark_purchase_received(purchase=purchase, admin=admin_user)
    item = InventoryItem.objects.get(purchase=purchase)
    with pytest.raises(BusinessError):
        update_inventory_status(item=item, actor=admin_user, status="NOT_A_STATUS")
    item = update_inventory_status(
        item=item, actor=admin_user, status=InventoryItem.Status.DAMAGED, notes="Water damage."
    )
    assert item.status == InventoryItem.Status.DAMAGED
    assert "Water damage." in item.notes


def test_failed_supply_refunds_paid_supplied_order(offer, student, pay_order, admin_user):
    order = accept_sourcing_offer(offer=offer, buyer=student)
    pay_order(order, student, f"fail-supply-{order.pk}")
    order.refresh_from_db()
    purchase = SupplierPurchase.objects.get(offer=offer)
    with pytest.raises(BusinessError):
        fail_supply(purchase=purchase, admin=admin_user, reason=" ")
    purchase = fail_supply(
        purchase=purchase,
        admin=admin_user,
        reason="Supplier title is out of print.",
    )
    purchase.refresh_from_db()
    order.refresh_from_db()
    refund = Refund.objects.get(order=order)
    assert purchase.status == SupplierPurchase.Status.FAILED_SUPPLY
    assert order.status == Order.Status.REFUNDED
    assert refund.status == Refund.Status.COMPLETED
    assert refund.amount_rial == order.total_amount_rial


# CB-08: manual purchases must never reach an order they are not linked to.


def test_manual_purchase_failure_does_not_refund_unrelated_paid_order(
    offer, student, pay_order, admin_user
):
    order = accept_sourcing_offer(offer=offer, buyer=student)
    pay_order(order, student, f"cb08-manual-{order.pk}")
    order.refresh_from_db()
    linked_purchase = SupplierPurchase.objects.get(order=order)

    manual_purchase = create_manual_purchase(
        offer=offer,
        actor=admin_user,
        quantity=2,
        unit_cost_rial=100_000,
        direct_cost_rial=10_000,
    )
    manual_purchase = mark_purchase_received(
        purchase=manual_purchase, admin=admin_user
    )
    original_entry = JournalEntry.objects.get(
        entry_type="SUPPLIER_PURCHASE", reference_id=str(manual_purchase.pk)
    )

    fail_supply(
        purchase=manual_purchase,
        admin=admin_user,
        reason="Manual stock order arrived damaged.",
    )

    order.refresh_from_db()
    linked_purchase.refresh_from_db()
    manual_purchase.refresh_from_db()
    items = InventoryItem.objects.filter(purchase=manual_purchase)
    assert order.status == Order.Status.PAID
    assert not Refund.objects.filter(order=order).exists()
    assert linked_purchase.status == SupplierPurchase.Status.ORDERED
    assert manual_purchase.status == SupplierPurchase.Status.FAILED_SUPPLY
    assert items.count() == 2
    assert {item.status for item in items} == {InventoryItem.Status.DAMAGED}
    assert (
        JournalEntry.objects.filter(
            entry_type="REVERSAL", reference_id=str(original_entry.pk)
        ).count()
        == 1
    )
    assert account_balance_rial(LedgerAccount.objects.get(code="INVENTORY")) == 0
    assert (
        account_balance_rial(LedgerAccount.objects.get(code="SUPPLIED_DIRECT_COSTS"))
        == 0
    )
    assert (
        account_balance_rial(LedgerAccount.objects.get(code="SUPPLIER_PAYABLE")) == 0
    )

    # Failing the explicitly linked purchase later still refunds its own order
    # and leaves the already-failed manual purchase untouched.
    fail_supply(
        purchase=linked_purchase,
        admin=admin_user,
        reason="Supplier cannot supply this title.",
    )
    order.refresh_from_db()
    manual_purchase.refresh_from_db()
    assert order.status == Order.Status.REFUNDED
    assert Refund.objects.filter(order=order).count() == 1
    assert manual_purchase.status == SupplierPurchase.Status.FAILED_SUPPLY


def test_repeated_fail_supply_is_idempotent(offer, admin_user):
    purchase = create_manual_purchase(
        offer=offer, actor=admin_user, quantity=1, unit_cost_rial=100_000
    )
    purchase = mark_purchase_received(purchase=purchase, admin=admin_user)
    entry = JournalEntry.objects.get(
        entry_type="SUPPLIER_PURCHASE", reference_id=str(purchase.pk)
    )

    first = fail_supply(
        purchase=purchase, admin=admin_user, reason="Supplier ran out."
    )
    second = fail_supply(
        purchase=first, admin=admin_user, reason="Supplier ran out."
    )

    assert second.pk == first.pk
    assert second.status == SupplierPurchase.Status.FAILED_SUPPLY
    assert second.notes.count("Supplier ran out.") == 1
    assert (
        JournalEntry.objects.filter(
            entry_type="REVERSAL", reference_id=str(entry.pk)
        ).count()
        == 1
    )
    assert not Refund.objects.exists()
    assert InventoryItem.objects.filter(
        purchase=second, status=InventoryItem.Status.DAMAGED
    ).count() == 1


def test_fail_supply_on_linked_unpaid_order_does_not_refund(offer, student, admin_user):
    order = accept_sourcing_offer(offer=offer, buyer=student)
    purchase = SupplierPurchase.objects.create(
        order=order,
        offer=offer,
        supplier=offer.supplier,
        quantity=1,
        unit_cost_rial=offer.supply_cost_rial,
        direct_cost_rial=offer.direct_cost_rial,
        purchased_at=timezone.now(),
        status=SupplierPurchase.Status.ORDERED,
    )

    fail_supply(
        purchase=purchase, admin=admin_user, reason="Supplier could not confirm."
    )

    order.refresh_from_db()
    purchase.refresh_from_db()
    assert order.status == Order.Status.AWAITING_PAYMENT
    assert not Refund.objects.filter(order=order).exists()
    assert purchase.status == SupplierPurchase.Status.FAILED_SUPPLY


# CB-09: per-copy stock, allocation, release and COGS.


def test_three_copy_purchase_creates_three_traceable_items(offer, admin_user):
    purchase = create_manual_purchase(
        offer=offer,
        actor=admin_user,
        quantity=3,
        unit_cost_rial=780_000,
        direct_cost_rial=20_000,
    )
    purchase = mark_purchase_received(purchase=purchase, admin=admin_user)
    items = list(
        InventoryItem.objects.filter(purchase=purchase).order_by("copy_number")
    )

    assert purchase.total_cost_rial == 2_400_000
    assert len(items) == 3
    assert [item.copy_number for item in items] == [1, 2, 3]
    assert {item.cost_rial for item in items} == {800_000}
    assert {item.status for item in items} == {InventoryItem.Status.AVAILABLE}
    assert {item.purchase_id for item in items} == {purchase.pk}
    assert all(item.is_stock_inventory for item in items)

    assert account_balance_rial(LedgerAccount.objects.get(code="INVENTORY")) == 2_340_000
    assert (
        account_balance_rial(LedgerAccount.objects.get(code="SUPPLIED_DIRECT_COSTS"))
        == 60_000
    )
    assert (
        account_balance_rial(LedgerAccount.objects.get(code="SUPPLIER_PAYABLE"))
        == 2_400_000
    )


def test_selling_one_copy_leaves_two_available_and_posts_cogs(
    offer, student, pay_order, admin_user
):
    purchase = create_manual_purchase(
        offer=offer,
        actor=admin_user,
        quantity=3,
        unit_cost_rial=780_000,
        direct_cost_rial=20_000,
    )
    purchase = mark_purchase_received(purchase=purchase, admin=admin_user)

    order = accept_sourcing_offer(offer=offer, buyer=student)
    allocated = InventoryItem.objects.get(allocated_order=order)
    assert allocated.status == InventoryItem.Status.RESERVED
    pay_order(order, student, f"cb09-stock-{order.pk}")
    order.refresh_from_db()

    assert order.status == Order.Status.READY_FOR_HANDOVER
    assert not SupplierPurchase.objects.filter(order=order).exists()
    assert SupplierPurchase.objects.filter(offer=offer).count() == 1
    assert (
        InventoryItem.objects.filter(
            book_edition=offer.book_edition,
            status=InventoryItem.Status.AVAILABLE,
        ).count()
        == 2
    )

    confirm_in_person_delivery(order=order, actor=student)
    allocated.refresh_from_db()
    assert allocated.status == InventoryItem.Status.SOLD
    assert allocated.allocated_order_id == order.pk
    assert (
        InventoryItem.objects.filter(
            book_edition=offer.book_edition,
            status=InventoryItem.Status.AVAILABLE,
        ).count()
        == 2
    )

    assert account_balance_rial(LedgerAccount.objects.get(code="INVENTORY")) == 1_560_000
    assert account_balance_rial(LedgerAccount.objects.get(code="SUPPLIED_COGS")) == 780_000
    assert (
        account_balance_rial(LedgerAccount.objects.get(code="SUPPLIED_DIRECT_COSTS"))
        == 60_000
    )
    assert (
        account_balance_rial(LedgerAccount.objects.get(code="SUPPLIER_PAYABLE"))
        == 2_400_000
    )
    assert (
        JournalEntry.objects.filter(
            entry_type="INVENTORY_COGS",
            reference_type="INVENTORY_ITEM",
            reference_id=str(allocated.pk),
        ).count()
        == 1
    )

    # Repeating the completion is idempotent and never posts COGS twice.
    confirm_in_person_delivery(order=order, actor=student)
    assert (
        JournalEntry.objects.filter(
            entry_type="INVENTORY_COGS", reference_id=str(allocated.pk)
        ).count()
        == 1
    )

    # The sold copy is not handed to a later order; the next copy is.
    second_order = accept_sourcing_offer(offer=offer, buyer=student)
    second_item = InventoryItem.objects.get(allocated_order=second_order)
    assert second_item.pk != allocated.pk
    assert second_item.status == InventoryItem.Status.RESERVED


def test_same_copy_cannot_be_allocated_to_two_orders(offer, student, pay_order, admin_user):
    purchase = create_manual_purchase(
        offer=offer, actor=admin_user, quantity=1, unit_cost_rial=700_000
    )
    mark_purchase_received(purchase=purchase, admin=admin_user)

    first_order = accept_sourcing_offer(offer=offer, buyer=student)
    second_order = accept_sourcing_offer(offer=offer, buyer=student)
    first_item = InventoryItem.objects.get(allocated_order=first_order)
    assert first_item.status == InventoryItem.Status.RESERVED
    assert not InventoryItem.objects.filter(allocated_order=second_order).exists()

    pay_order(first_order, student, f"cb09-first-{first_order.pk}")
    pay_order(second_order, student, f"cb09-second-{second_order.pk}")
    first_item.refresh_from_db()

    assert first_item.allocated_order_id == first_order.pk
    assert not SupplierPurchase.objects.filter(order=first_order).exists()
    assert SupplierPurchase.objects.filter(order=second_order).exists()
    assert (
        InventoryItem.objects.filter(
            book_edition=offer.book_edition,
            status=InventoryItem.Status.RESERVED,
        ).count()
        == 1
    )


def test_cancelling_unpaid_order_releases_reserved_copy(offer, student, admin_user):
    purchase = create_manual_purchase(
        offer=offer, actor=admin_user, quantity=1, unit_cost_rial=700_000
    )
    mark_purchase_received(purchase=purchase, admin=admin_user)

    order = accept_sourcing_offer(offer=offer, buyer=student)
    item = InventoryItem.objects.get(allocated_order=order)
    assert item.status == InventoryItem.Status.RESERVED

    cancel_unpaid_order(order=order, actor=student, reason="Changed my mind.")
    item.refresh_from_db()
    assert item.status == InventoryItem.Status.AVAILABLE
    assert item.allocated_order_id is None

    next_order = accept_sourcing_offer(offer=offer, buyer=student)
    item.refresh_from_db()
    assert item.status == InventoryItem.Status.RESERVED
    assert item.allocated_order_id == next_order.pk


def test_manual_purchase_reserved_to_order_cannot_be_failed(
    offer, student, admin_user
):
    purchase = create_manual_purchase(
        offer=offer, actor=admin_user, quantity=1, unit_cost_rial=700_000
    )
    purchase = mark_purchase_received(purchase=purchase, admin=admin_user)
    order = accept_sourcing_offer(offer=offer, buyer=student)
    item = InventoryItem.objects.get(allocated_order=order)

    with pytest.raises(ConflictError) as exc:
        fail_supply(purchase=purchase, admin=admin_user, reason="Stock rejected.")
    assert exc.value.default_code == "purchase_inventory_reserved"
    order.refresh_from_db()
    item.refresh_from_db()
    purchase.refresh_from_db()
    assert order.status == Order.Status.AWAITING_PAYMENT
    assert item.status == InventoryItem.Status.RESERVED
    assert purchase.status == SupplierPurchase.Status.RECEIVED
    assert not Refund.objects.exists()

    # Once the order releases the copy, the allowed manual failure damages only
    # this purchase's stock and reverses its own acquisition entry.
    cancel_unpaid_order(order=order, actor=student, reason="No longer needed.")
    purchase = fail_supply(
        purchase=purchase, admin=admin_user, reason="Stock rejected after release."
    )
    item.refresh_from_db()
    assert purchase.status == SupplierPurchase.Status.FAILED_SUPPLY
    assert item.status == InventoryItem.Status.DAMAGED
    assert account_balance_rial(LedgerAccount.objects.get(code="INVENTORY")) == 0


def test_damaged_inventory_cannot_be_sold(offer, student, pay_order, admin_user):
    purchase = create_manual_purchase(
        offer=offer, actor=admin_user, quantity=1, unit_cost_rial=700_000
    )
    mark_purchase_received(purchase=purchase, admin=admin_user)

    order = accept_sourcing_offer(offer=offer, buyer=student)
    item = InventoryItem.objects.get(allocated_order=order)
    pay_order(order, student, f"cb09-damaged-{order.pk}")
    order.refresh_from_db()
    assert order.status == Order.Status.READY_FOR_HANDOVER

    item = update_inventory_status(
        item=item, actor=admin_user, status=InventoryItem.Status.DAMAGED
    )
    with pytest.raises(BusinessError) as exc:
        update_inventory_status(
            item=item, actor=admin_user, status=InventoryItem.Status.AVAILABLE
        )
    assert exc.value.default_code == "invalid_inventory_transition"

    with pytest.raises(ConflictError) as exc:
        confirm_in_person_delivery(order=order, actor=student)
    assert exc.value.default_code == "inventory_damaged"
    item.refresh_from_db()
    order.refresh_from_db()
    assert item.status == InventoryItem.Status.DAMAGED
    assert order.status == Order.Status.READY_FOR_HANDOVER


def test_fail_supply_cannot_reverse_sold_inventory(
    offer, student, pay_order, admin_user
):
    purchase = create_manual_purchase(
        offer=offer, actor=admin_user, quantity=1, unit_cost_rial=700_000
    )
    purchase = mark_purchase_received(purchase=purchase, admin=admin_user)
    order = accept_sourcing_offer(offer=offer, buyer=student)
    pay_order(order, student, f"cb09-sold-fail-{order.pk}")
    confirm_in_person_delivery(order=order, actor=student)
    item = InventoryItem.objects.get(purchase=purchase)

    with pytest.raises(ConflictError) as exc:
        fail_supply(
            purchase=purchase, admin=admin_user, reason="Post-sale supply failure."
        )
    assert exc.value.default_code == "purchase_inventory_sold"
    purchase.refresh_from_db()
    item.refresh_from_db()
    assert purchase.status == SupplierPurchase.Status.RECEIVED
    assert item.status == InventoryItem.Status.SOLD


def test_manual_purchase_failure_reverses_only_its_own_inventory(
    offer, student, pay_order, admin_user
):
    order = accept_sourcing_offer(offer=offer, buyer=student)
    pay_order(order, student, f"cb09-independent-{order.pk}")
    order.refresh_from_db()
    linked = SupplierPurchase.objects.get(order=order)

    manual = create_manual_purchase(
        offer=offer, actor=admin_user, quantity=2, unit_cost_rial=500_000
    )
    manual = mark_purchase_received(purchase=manual, admin=admin_user)
    fail_supply(purchase=manual, admin=admin_user, reason="Manual stock rejected.")
    manual_items = list(InventoryItem.objects.filter(purchase=manual))

    order.refresh_from_db()
    linked.refresh_from_db()
    # The linked purchase is still only ORDERED, so payment alone leaves the
    # order PAID rather than claiming it is ready for handover.
    assert order.status == Order.Status.PAID
    assert linked.status == SupplierPurchase.Status.ORDERED
    assert not Refund.objects.filter(order=order).exists()
    assert {item.status for item in manual_items} == {InventoryItem.Status.DAMAGED}
    assert account_balance_rial(LedgerAccount.objects.get(code="INVENTORY")) == 0


# ---------------------------------------------------------------------------
# CB-10: SUPPLIED delivery must use a physically received allocated copy.
# ---------------------------------------------------------------------------


def _paid_supplied_order(*, offer, buyer, pay_order, key):
    order = accept_sourcing_offer(offer=offer, buyer=buyer)
    pay_order(order, buyer, f"{key}-{order.pk}")
    order.refresh_from_db()
    return order, SupplierPurchase.objects.get(order=order)


def _received_supplied_order(*, offer, buyer, pay_order, admin_user, key):
    order, purchase = _paid_supplied_order(
        offer=offer, buyer=buyer, pay_order=pay_order, key=key
    )
    mark_purchase_received(purchase=purchase, admin=admin_user)
    order.refresh_from_db()
    item = InventoryItem.objects.get(allocated_order=order)
    return order, purchase, item


def test_supplied_delivery_without_inventory_fails_closed(
    offer, student, pay_order, admin_user
):
    order = accept_sourcing_offer(offer=offer, buyer=student)
    # Construct the exact forbidden legacy state: READY with no paid purchase
    # and no inventory copy at all.
    Order.objects.filter(pk=order.pk).update(status=Order.Status.READY_FOR_HANDOVER)
    order.refresh_from_db()
    entries_before = JournalEntry.objects.count()

    with pytest.raises(ConflictError) as exc:
        confirm_in_person_delivery(order=order, actor=student)
    assert exc.value.default_code == "inventory_unavailable"

    order.refresh_from_db()
    assert order.status == Order.Status.READY_FOR_HANDOVER
    assert not DeliveryConfirmation.objects.filter(order=order).exists()
    assert JournalEntry.objects.count() == entries_before
    assert settlement_block_reason(order) is not None


def test_ordered_purchase_alone_is_not_deliverable(
    offer, student, pay_order, admin_user
):
    order, purchase = _paid_supplied_order(
        offer=offer, buyer=student, pay_order=pay_order, key="cb10-ordered"
    )
    assert order.status == Order.Status.PAID
    assert purchase.status == SupplierPurchase.Status.ORDERED
    with pytest.raises(ConflictError) as exc:
        confirm_in_person_delivery(order=order, actor=student)
    assert exc.value.default_code == "order_not_ready"

    # Even a forced READY state must not treat ORDERED as physical receipt.
    Order.objects.filter(pk=order.pk).update(status=Order.Status.READY_FOR_HANDOVER)
    order.refresh_from_db()
    entries_before = JournalEntry.objects.count()
    with pytest.raises(ConflictError) as exc:
        confirm_in_person_delivery(order=order, actor=student)
    assert exc.value.default_code == "purchase_not_received"

    order.refresh_from_db()
    purchase.refresh_from_db()
    assert order.status == Order.Status.READY_FOR_HANDOVER
    assert purchase.status == SupplierPurchase.Status.ORDERED
    assert not InventoryItem.objects.filter(allocated_order=order).exists()
    assert not DeliveryConfirmation.objects.filter(order=order).exists()
    assert JournalEntry.objects.count() == entries_before
    assert settlement_block_reason(order) is not None


def test_unreceived_purchase_cannot_create_deliverable_inventory(
    offer, student, pay_order, admin_user
):
    order, purchase = _paid_supplied_order(
        offer=offer, buyer=student, pay_order=pay_order, key="cb10-unreceived"
    )
    assert purchase.status == SupplierPurchase.Status.ORDERED
    assert deliverable_inventory_item_for_order(order=order) is None
    with pytest.raises(ConflictError) as exc:
        require_deliverable_inventory_item_for_order(order=order)
    assert exc.value.default_code == "purchase_not_received"

    # Reservation must not fall back to an unrelated sellable copy while the
    # order-linked purchase is still merely ORDERED.
    assert reserve_inventory_for_order(order=order) is None
    assert not InventoryItem.objects.filter(allocated_order=order).exists()
    assert not InventoryItem.objects.filter(purchase=purchase).exists()


def test_receipt_creates_allocated_reserved_inventory(
    offer, student, pay_order, admin_user
):
    order, purchase = _paid_supplied_order(
        offer=offer, buyer=student, pay_order=pay_order, key="cb10-receipt"
    )
    assert order.status == Order.Status.PAID

    mark_purchase_received(purchase=purchase, admin=admin_user)
    purchase.refresh_from_db()
    order.refresh_from_db()
    item = InventoryItem.objects.get(allocated_order=order)

    assert purchase.status == SupplierPurchase.Status.RECEIVED
    assert purchase.received_at is not None
    assert order.status == Order.Status.READY_FOR_HANDOVER
    assert item.status == InventoryItem.Status.RESERVED
    assert item.purchase_id == purchase.pk
    assert item.copy_number == 1
    assert item.book_edition_id == offer.book_edition_id
    assert item.cost_rial == purchase.total_cost_rial
    assert InventoryItem.objects.filter(purchase=purchase).count() == 1
    assert JournalEntry.objects.filter(
        entry_type="SUPPLIER_PURCHASE", reference_id=str(purchase.pk)
    ).exists()


def test_receipt_allocates_each_order_its_own_copy(
    offer, student, pay_order, admin_user
):
    first_order, first_purchase = _paid_supplied_order(
        offer=offer, buyer=student, pay_order=pay_order, key="cb10-first"
    )
    second_order, second_purchase = _paid_supplied_order(
        offer=offer, buyer=student, pay_order=pay_order, key="cb10-second"
    )
    mark_purchase_received(purchase=first_purchase, admin=admin_user)
    mark_purchase_received(purchase=second_purchase, admin=admin_user)

    first_item = InventoryItem.objects.get(allocated_order=first_order)
    second_item = InventoryItem.objects.get(allocated_order=second_order)
    assert first_item.purchase_id == first_purchase.pk
    assert second_item.purchase_id == second_purchase.pk
    assert first_item.pk != second_item.pk
    assert {first_item.status, second_item.status} == {InventoryItem.Status.RESERVED}

    confirm_in_person_delivery(order=first_order, actor=student)
    first_item.refresh_from_db()
    second_item.refresh_from_db()
    second_order.refresh_from_db()
    assert first_item.status == InventoryItem.Status.SOLD
    assert second_item.status == InventoryItem.Status.RESERVED
    assert second_item.allocated_order_id == second_order.pk
    assert second_order.status == Order.Status.READY_FOR_HANDOVER


def test_supplied_order_delivery_after_readiness_completes(
    offer, student, pay_order, admin_user
):
    order, purchase, item = _received_supplied_order(
        offer=offer,
        buyer=student,
        pay_order=pay_order,
        admin_user=admin_user,
        key="cb10-delivery",
    )
    assert order.status == Order.Status.READY_FOR_HANDOVER

    delivery, created = confirm_in_person_delivery(order=order, actor=student)
    order.refresh_from_db()
    item.refresh_from_db()

    assert created is True
    assert delivery.order_id == order.pk
    assert order.status == Order.Status.COMPLETED
    assert order.completed_at is not None
    assert item.status == InventoryItem.Status.SOLD
    assert DeliveryConfirmation.objects.filter(order=order).count() == 1
    assert order.status_events.filter(to_status=Order.Status.COMPLETED).count() == 1
    assert JournalEntry.objects.filter(
        entry_type="SUPPLIER_PURCHASE", reference_id=str(purchase.pk)
    ).count() == 1
    # Order-linked cost was already expensed at receipt; delivery must not post
    # a second COGS entry.
    assert not JournalEntry.objects.filter(
        entry_type="INVENTORY_COGS", reference_id=str(item.pk)
    ).exists()
    assert settlement_block_reason(order) == "SUPPLIED orders do not have a seller payout."


def test_buyer_confirmation_uses_the_allocated_copy(
    offer, student, pay_order, admin_user
):
    order, purchase, item = _received_supplied_order(
        offer=offer,
        buyer=student,
        pay_order=pay_order,
        admin_user=admin_user,
        key="cb10-same-copy",
    )
    item_id = item.pk

    delivery, created = confirm_in_person_delivery(order=order, actor=student)
    item.refresh_from_db()
    audit = AuditLog.objects.get(
        action="delivery.confirmed", entity_id=str(delivery.pk)
    )

    assert created is True
    assert item.pk == item_id
    assert item.status == InventoryItem.Status.SOLD
    assert item.purchase_id == purchase.pk
    assert InventoryItem.objects.filter(purchase=purchase).count() == 1
    assert InventoryItem.objects.filter(allocated_order=order).count() == 1
    assert audit.metadata["inventory_item_id"] == str(item_id)
    assert audit.metadata["order_id"] == str(order.pk)


def test_supplied_delivery_rejects_damaged_copy(
    offer, student, pay_order, admin_user
):
    order, purchase, item = _received_supplied_order(
        offer=offer,
        buyer=student,
        pay_order=pay_order,
        admin_user=admin_user,
        key="cb10-damaged",
    )
    update_inventory_status(
        item=item, actor=admin_user, status=InventoryItem.Status.DAMAGED
    )
    entries_before = JournalEntry.objects.count()

    with pytest.raises(ConflictError) as exc:
        confirm_in_person_delivery(order=order, actor=student)
    assert exc.value.default_code == "inventory_damaged"

    order.refresh_from_db()
    item.refresh_from_db()
    assert order.status == Order.Status.READY_FOR_HANDOVER
    assert item.status == InventoryItem.Status.DAMAGED
    assert not DeliveryConfirmation.objects.filter(order=order).exists()
    assert JournalEntry.objects.count() == entries_before


def test_supplied_delivery_rejects_sold_copy(
    offer, student, pay_order, admin_user
):
    order, purchase, item = _received_supplied_order(
        offer=offer,
        buyer=student,
        pay_order=pay_order,
        admin_user=admin_user,
        key="cb10-sold",
    )
    InventoryItem.objects.filter(pk=item.pk).update(status=InventoryItem.Status.SOLD)
    entries_before = JournalEntry.objects.count()

    with pytest.raises(ConflictError) as exc:
        confirm_in_person_delivery(order=order, actor=student)
    assert exc.value.default_code == "inventory_sold"

    order.refresh_from_db()
    item.refresh_from_db()
    assert order.status == Order.Status.READY_FOR_HANDOVER
    assert item.status == InventoryItem.Status.SOLD
    assert not DeliveryConfirmation.objects.filter(order=order).exists()
    assert JournalEntry.objects.count() == entries_before


def test_supplied_delivery_rejects_another_orders_copy(
    offer, student, pay_order, admin_user
):
    first_order, first_purchase = _paid_supplied_order(
        offer=offer, buyer=student, pay_order=pay_order, key="cb10-other-a"
    )
    second_order, second_purchase = _paid_supplied_order(
        offer=offer, buyer=student, pay_order=pay_order, key="cb10-other-b"
    )
    # Only the second order's purchase was physically received. Its reserved
    # copy must never be borrowed to fulfil the first order.
    mark_purchase_received(purchase=second_purchase, admin=admin_user)
    second_item = InventoryItem.objects.get(allocated_order=second_order)
    Order.objects.filter(pk=first_order.pk).update(
        status=Order.Status.READY_FOR_HANDOVER
    )

    with pytest.raises(ConflictError) as exc:
        confirm_in_person_delivery(order=first_order, actor=student)
    assert exc.value.default_code == "purchase_not_received"

    first_order.refresh_from_db()
    second_order.refresh_from_db()
    second_item.refresh_from_db()
    assert first_order.status == Order.Status.READY_FOR_HANDOVER
    assert second_order.status == Order.Status.READY_FOR_HANDOVER
    assert second_item.status == InventoryItem.Status.RESERVED
    assert second_item.allocated_order_id == second_order.pk
    assert not InventoryItem.objects.filter(allocated_order=first_order).exists()
    assert not DeliveryConfirmation.objects.filter(order=first_order).exists()


def test_repeated_supplied_confirmation_has_no_duplicate_financial_entries(
    offer, student, pay_order, admin_user
):
    order, purchase, item = _received_supplied_order(
        offer=offer,
        buyer=student,
        pay_order=pay_order,
        admin_user=admin_user,
        key="cb10-repeat",
    )
    delivery, created = confirm_in_person_delivery(order=order, actor=student)
    entries_after_first = JournalEntry.objects.count()

    delivery_again, created_again = confirm_in_person_delivery(
        order=order, actor=student
    )
    order.refresh_from_db()
    item.refresh_from_db()

    assert created is True
    assert created_again is False
    assert delivery_again.pk == delivery.pk
    assert DeliveryConfirmation.objects.filter(order=order).count() == 1
    assert order.status == Order.Status.COMPLETED
    assert order.status_events.filter(to_status=Order.Status.COMPLETED).count() == 1
    assert item.status == InventoryItem.Status.SOLD
    assert JournalEntry.objects.count() == entries_after_first
    assert JournalEntry.objects.filter(
        entry_type="SUPPLIER_PURCHASE", reference_id=str(purchase.pk)
    ).count() == 1
    assert not JournalEntry.objects.filter(
        entry_type="INVENTORY_COGS", reference_id=str(item.pk)
    ).exists()


def test_c2c_delivery_regression_needs_no_inventory(
    paid_c2c_order, student
):
    assert not InventoryItem.objects.filter(
        allocated_order=paid_c2c_order
    ).exists()

    delivery, created = confirm_in_person_delivery(
        order=paid_c2c_order, actor=student
    )
    paid_c2c_order.refresh_from_db()

    assert created is True
    assert delivery.order_id == paid_c2c_order.pk
    assert paid_c2c_order.status == Order.Status.COMPLETED
    assert paid_c2c_order.completed_at is not None
    assert "not COMPLETED" not in (settlement_block_reason(paid_c2c_order) or "")


def test_receipt_failure_leaves_order_paid_and_not_completed(
    offer, student, pay_order, admin_user
):
    order, purchase = _paid_supplied_order(
        offer=offer, buyer=student, pay_order=pay_order, key="cb10-bad-receipt"
    )
    # Simulate a legacy purchase whose offer lost its edition. Receipt must not
    # mark RECEIVED, post cost or claim the order is deliverable.
    SourcingOffer.objects.filter(pk=offer.pk).update(book_edition=None)
    entries_before = JournalEntry.objects.count()

    with pytest.raises(BusinessError) as exc:
        mark_purchase_received(purchase=purchase, admin=admin_user)
    assert exc.value.default_code == "purchase_edition_missing"

    order.refresh_from_db()
    purchase.refresh_from_db()
    assert order.status == Order.Status.PAID
    assert purchase.status == SupplierPurchase.Status.ORDERED
    assert purchase.received_at is None
    assert not InventoryItem.objects.filter(purchase=purchase).exists()
    assert not JournalEntry.objects.filter(
        entry_type="SUPPLIER_PURCHASE", reference_id=str(purchase.pk)
    ).exists()
    assert JournalEntry.objects.count() == entries_before
    assert not DeliveryConfirmation.objects.filter(order=order).exists()
    with pytest.raises(ConflictError) as exc:
        confirm_in_person_delivery(order=order, actor=student)
    assert exc.value.default_code == "order_not_ready"


def test_cancellation_after_receipt_releases_allocated_copy(
    offer, student, pay_order, admin_user
):
    order, purchase, item = _received_supplied_order(
        offer=offer,
        buyer=student,
        pay_order=pay_order,
        admin_user=admin_user,
        key="cb10-cancel",
    )
    order, cancellation = create_cancellation_request(
        order=order, actor=student, reason="No longer needed after receipt."
    )
    assert cancellation is not None

    decide_cancellation_request(
        cancellation=cancellation,
        admin=admin_user,
        approve=True,
        note="Cancellation approved after physical receipt.",
    )

    order.refresh_from_db()
    item.refresh_from_db()
    purchase.refresh_from_db()
    cancellation.refresh_from_db()
    assert cancellation.status == "APPROVED"
    assert order.status == Order.Status.REFUNDED
    assert item.status == InventoryItem.Status.AVAILABLE
    assert item.allocated_order_id is None
    assert purchase.status == SupplierPurchase.Status.RECEIVED
    assert not DeliveryConfirmation.objects.filter(order=order).exists()
    with pytest.raises(ConflictError) as exc:
        confirm_in_person_delivery(order=order, actor=student)
    assert exc.value.default_code == "order_not_ready"


def test_inventory_migration_expands_legacy_multi_copy_purchase_idempotently(
    offer, admin_user
):
    migration = import_module(
        "apps.sourcing.migrations.0003_inventoryitem_allocated_order_and_more"
    )
    purchase = SupplierPurchase.objects.create(
        offer=offer,
        supplier=offer.supplier,
        quantity=3,
        unit_cost_rial=780_000,
        direct_cost_rial=20_000,
        status=SupplierPurchase.Status.RECEIVED,
        purchased_at=timezone.now(),
        received_at=timezone.now(),
    )
    legacy = InventoryItem.objects.create(
        purchase=purchase,
        copy_number=1,
        book_edition=offer.book_edition,
        condition="GOOD",
        cost_rial=purchase.total_cost_rial,
        status=InventoryItem.Status.AVAILABLE,
    )

    migration.split_purchase_inventory(django_apps, None)
    items = list(
        InventoryItem.objects.filter(purchase=purchase).order_by("copy_number")
    )
    assert len(items) == 3
    assert [item.copy_number for item in items] == [1, 2, 3]
    assert {item.cost_rial for item in items} == {800_000}
    assert legacy.pk in {item.pk for item in items}
    assert {item.status for item in items} == {InventoryItem.Status.AVAILABLE}

    # Re-running the data function must not duplicate physical copies.
    migration.split_purchase_inventory(django_apps, None)
    assert InventoryItem.objects.filter(purchase=purchase).count() == 3


def test_inventory_migration_backfills_order_allocation(offer, student):
    migration = import_module(
        "apps.sourcing.migrations.0003_inventoryitem_allocated_order_and_more"
    )
    order = accept_sourcing_offer(offer=offer, buyer=student)
    purchase = SupplierPurchase.objects.create(
        order=order,
        offer=offer,
        supplier=offer.supplier,
        quantity=1,
        unit_cost_rial=800_000,
        direct_cost_rial=50_000,
        status=SupplierPurchase.Status.RECEIVED,
        purchased_at=timezone.now(),
        received_at=timezone.now(),
    )
    legacy = InventoryItem.objects.create(
        purchase=purchase,
        copy_number=1,
        book_edition=offer.book_edition,
        condition="GOOD",
        cost_rial=purchase.total_cost_rial,
        status=InventoryItem.Status.AVAILABLE,
    )

    migration.split_purchase_inventory(django_apps, None)
    legacy.refresh_from_db()
    assert legacy.cost_rial == 850_000
    assert legacy.status == InventoryItem.Status.RESERVED
    assert legacy.allocated_order_id == order.pk


@pytest.mark.django_db(transaction=True)
@pytest.mark.concurrency
@pytest.mark.skipif(
    connection.vendor != "postgresql",
    reason="True row-lock concurrency requires a real PostgreSQL database.",
)
def test_two_concurrent_orders_cannot_allocate_same_copy(offer, student, admin_user):
    purchase = create_manual_purchase(
        offer=offer, actor=admin_user, quantity=1, unit_cost_rial=700_000
    )
    mark_purchase_received(purchase=purchase, admin=admin_user)

    first_order = create_supplied_order_from_offer(offer=offer, buyer=student)
    second_order = create_supplied_order_from_offer(offer=offer, buyer=student)
    barrier = Barrier(2)

    def _reserve(order_id):
        try:
            barrier.wait(timeout=10)
            with transaction.atomic():
                threaded_order = Order.objects.get(pk=order_id)
                item = reserve_inventory_for_order(order=threaded_order)
                return str(item.pk) if item is not None else None
        finally:
            connections.close_all()

    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(_reserve, [first_order.pk, second_order.pk]))

    assert sum(result is not None for result in results) == 1
    assert (
        InventoryItem.objects.filter(
            book_edition=offer.book_edition,
            status=InventoryItem.Status.RESERVED,
        ).count()
        == 1
    )


# ---------------------------------------------------------------------------
# CB-11: late physical receipt must not allocate stock to inactive orders.
# ---------------------------------------------------------------------------


def _supplier_receipt_entry(purchase):
    return JournalEntry.objects.get(
        entry_type="SUPPLIER_PURCHASE",
        reference_type="SUPPLIER_PURCHASE",
        reference_id=str(purchase.pk),
    )


def _assert_inactive_receipt_created_free_stock(order, purchase):
    """Receipt for an inactive order must become unallocated inventory stock."""

    order.refresh_from_db()
    purchase.refresh_from_db()
    item = InventoryItem.objects.get(purchase=purchase)
    assert purchase.status == SupplierPurchase.Status.RECEIVED
    assert purchase.received_at is not None
    assert item.status == InventoryItem.Status.AVAILABLE
    assert item.allocated_order_id is None
    assert not InventoryItem.objects.filter(allocated_order=order).exists()
    assert deliverable_inventory_item_for_order(order=order) is None

    entry = _supplier_receipt_entry(purchase)
    inventory_line = entry.lines.get(account__code="INVENTORY")
    assert inventory_line.debit_rial == purchase.unit_cost_rial * purchase.quantity
    assert not entry.lines.filter(account__code="SUPPLIED_COGS").exists()
    payable = entry.lines.get(account__code="SUPPLIER_PAYABLE")
    assert payable.credit_rial == purchase.total_cost_rial
    return item


def test_late_receipt_for_refunded_order_creates_unallocated_stock(
    offer, student, pay_order, admin_user
):
    order, purchase = _paid_supplied_order(
        offer=offer, buyer=student, pay_order=pay_order, key="cb11-refunded"
    )
    _, cancellation = create_cancellation_request(
        order=order,
        actor=student,
        reason="Refund completed before the supplier shipped.",
    )
    decide_cancellation_request(
        cancellation=cancellation,
        admin=admin_user,
        approve=True,
        note="Approve the pre-shipment cancellation.",
    )
    order.refresh_from_db()
    assert order.status == Order.Status.REFUNDED
    assert purchase.status == SupplierPurchase.Status.ORDERED

    mark_purchase_received(purchase=purchase, admin=admin_user)

    item = _assert_inactive_receipt_created_free_stock(order, purchase)
    assert item.copy_number == 1
    assert order.status == Order.Status.REFUNDED


def test_late_receipt_for_cancelled_order_creates_unallocated_stock(
    offer, student, pay_order, admin_user
):
    order, purchase = _paid_supplied_order(
        offer=offer, buyer=student, pay_order=pay_order, key="cb11-cancelled"
    )
    # A cancelled order with a paid purchase can exist through legacy/imported
    # data or a payment/order reconciliation gap. The receipt policy must still
    # refuse to allocate to the inactive order.
    Order.objects.filter(pk=order.pk).update(status=Order.Status.CANCELLED)
    order.refresh_from_db()
    assert order.status == Order.Status.CANCELLED

    mark_purchase_received(purchase=purchase, admin=admin_user)

    _assert_inactive_receipt_created_free_stock(order, purchase)
    assert order.status == Order.Status.CANCELLED


def test_receipt_during_refund_pending_reserves_until_refund_completes(
    offer, student, pay_order, admin_user
):
    order, purchase = _paid_supplied_order(
        offer=offer, buyer=student, pay_order=pay_order, key="cb11-refund-pending"
    )
    _, cancellation = create_cancellation_request(
        order=order,
        actor=student,
        reason="Refund approved but the provider is unavailable.",
    )
    with override_settings(PAYMENT_PROVIDER_MODE="disabled"):
        decide_cancellation_request(
            cancellation=cancellation,
            admin=admin_user,
            approve=True,
            note="Refund approved; provider processing is pending.",
        )
    order.refresh_from_db()
    assert order.status == Order.Status.REFUND_PENDING
    refund = order.refunds.get(status=Refund.Status.ADMIN_APPROVED)

    mark_purchase_received(purchase=purchase, admin=admin_user)

    order.refresh_from_db()
    item = InventoryItem.objects.get(purchase=purchase)
    assert order.status == Order.Status.REFUND_PENDING
    assert item.status == InventoryItem.Status.RESERVED
    assert item.allocated_order_id == order.pk
    entry = _supplier_receipt_entry(purchase)
    assert entry.lines.get(account__code="SUPPLIED_COGS").debit_rial == (
        purchase.unit_cost_rial
    )
    assert not entry.lines.filter(account__code="INVENTORY").exists()

    # Once the refund provider completes, the copy is released back to stock.
    process_approved_refund(refund=refund, admin=admin_user)
    refund.refresh_from_db()
    order.refresh_from_db()
    item.refresh_from_db()
    assert refund.status == Refund.Status.COMPLETED
    assert order.status == Order.Status.REFUNDED
    assert item.status == InventoryItem.Status.AVAILABLE
    assert item.allocated_order_id is None


def test_repeated_late_receipt_for_refunded_order_has_no_duplicate_side_effects(
    offer, student, pay_order, admin_user
):
    order, purchase = _paid_supplied_order(
        offer=offer, buyer=student, pay_order=pay_order, key="cb11-repeat"
    )
    _, cancellation = create_cancellation_request(
        order=order, actor=student, reason="Refund the order before receipt."
    )
    decide_cancellation_request(
        cancellation=cancellation,
        admin=admin_user,
        approve=True,
        note="Cancellation approved.",
    )
    mark_purchase_received(purchase=purchase, admin=admin_user)

    item = _assert_inactive_receipt_created_free_stock(order, purchase)
    item_count = InventoryItem.objects.filter(purchase=purchase).count()
    entry_count = JournalEntry.objects.filter(
        entry_type="SUPPLIER_PURCHASE", reference_id=str(purchase.pk)
    ).count()

    with pytest.raises(ConflictError) as exc:
        mark_purchase_received(purchase=purchase, admin=admin_user)
    assert exc.value.default_code == "invalid_purchase_state"

    assert InventoryItem.objects.filter(purchase=purchase).count() == item_count
    assert (
        JournalEntry.objects.filter(
            entry_type="SUPPLIER_PURCHASE", reference_id=str(purchase.pk)
        ).count()
        == entry_count
    )
    item.refresh_from_db()
    assert item.status == InventoryItem.Status.AVAILABLE
    assert item.allocated_order_id is None


def test_late_receipt_stock_is_usable_only_through_normal_reservation(
    offer, student, pay_order, admin_user
):
    """Released stock must stay free until a valid order reserves it, then post COGS."""

    first_order, purchase = _paid_supplied_order(
        offer=offer, buyer=student, pay_order=pay_order, key="cb11-reuse-first"
    )
    _, cancellation = create_cancellation_request(
        order=first_order, actor=student, reason="Release the late copy."
    )
    decide_cancellation_request(
        cancellation=cancellation,
        admin=admin_user,
        approve=True,
        note="Cancellation approved before receipt.",
    )
    mark_purchase_received(purchase=purchase, admin=admin_user)
    item = _assert_inactive_receipt_created_free_stock(first_order, purchase)

    # The free copy is not silently assigned to the refunded order.
    assert not InventoryItem.objects.filter(allocated_order=first_order).exists()

    second_order = accept_sourcing_offer(offer=offer, buyer=student)
    item.refresh_from_db()
    assert item.status == InventoryItem.Status.RESERVED
    assert item.allocated_order_id == second_order.pk
    assert not SupplierPurchase.objects.filter(order=second_order).exists()

    pay_order(second_order, student, f"cb11-reuse-second-{second_order.pk}")
    second_order.refresh_from_db()
    assert second_order.status == Order.Status.READY_FOR_HANDOVER

    confirm_in_person_delivery(order=second_order, actor=student)
    second_order.refresh_from_db()
    item.refresh_from_db()
    assert second_order.status == Order.Status.COMPLETED
    assert item.status == InventoryItem.Status.SOLD

    cogs = JournalEntry.objects.get(
        entry_type="INVENTORY_COGS",
        reference_type="INVENTORY_ITEM",
        reference_id=str(item.pk),
    )
    assert cogs.lines.get(account__code="SUPPLIED_COGS").debit_rial == (
        purchase.unit_cost_rial
    )
    assert cogs.lines.get(account__code="INVENTORY").credit_rial == (
        purchase.unit_cost_rial
    )


def test_receipt_during_cancellation_review_then_rejection_restores_readiness(
    offer, student, pay_order, admin_user
):
    order, purchase = _paid_supplied_order(
        offer=offer, buyer=student, pay_order=pay_order, key="cb11-review-reject"
    )
    order, cancellation = create_cancellation_request(
        order=order, actor=student, reason="Please cancel before receipt."
    )
    order.refresh_from_db()
    assert order.status == Order.Status.CANCELLATION_REVIEW

    mark_purchase_received(purchase=purchase, admin=admin_user)
    item = InventoryItem.objects.get(purchase=purchase)
    order.refresh_from_db()
    assert order.status == Order.Status.CANCELLATION_REVIEW
    assert item.status == InventoryItem.Status.RESERVED
    assert item.allocated_order_id == order.pk

    decide_cancellation_request(
        cancellation=cancellation,
        admin=admin_user,
        approve=False,
        note="The supplier already received the copy; continue fulfilment.",
    )
    order.refresh_from_db()
    assert order.status == Order.Status.READY_FOR_HANDOVER
    assert deliverable_inventory_item_for_order(order=order) is not None

    confirm_in_person_delivery(order=order, actor=student)
    order.refresh_from_db()
    item.refresh_from_db()
    assert order.status == Order.Status.COMPLETED
    assert item.status == InventoryItem.Status.SOLD


def test_failure_cannot_damage_copy_reserved_for_another_order(
    offer, student, pay_order, admin_user
):
    first_order, purchase = _paid_supplied_order(
        offer=offer, buyer=student, pay_order=pay_order, key="cb11-fail-other"
    )
    # A legacy/order-linked multi-copy purchase is explicitly supported: copy 1
    # fulfils the linked order and the extra copy is stock.
    SupplierPurchase.objects.filter(pk=purchase.pk).update(quantity=2)
    purchase.refresh_from_db()
    mark_purchase_received(purchase=purchase, admin=admin_user)
    extra = InventoryItem.objects.get(purchase=purchase, copy_number=2)
    receipt_entry = _supplier_receipt_entry(purchase)
    assert receipt_entry.lines.get(account__code="SUPPLIED_COGS").debit_rial == (
        purchase.unit_cost_rial
    )
    assert receipt_entry.lines.get(account__code="INVENTORY").debit_rial == (
        purchase.unit_cost_rial
    )
    second_order = accept_sourcing_offer(offer=offer, buyer=student)
    extra.refresh_from_db()
    assert extra.status == InventoryItem.Status.RESERVED
    assert extra.allocated_order_id == second_order.pk

    with pytest.raises(ConflictError) as exc:
        fail_supply(
            purchase=purchase,
            admin=admin_user,
            reason="Supplier cannot fulfil the linked order.",
        )
    assert exc.value.default_code == "purchase_inventory_reserved"

    purchase.refresh_from_db()
    extra.refresh_from_db()
    first_order.refresh_from_db()
    assert purchase.status == SupplierPurchase.Status.RECEIVED
    assert extra.status == InventoryItem.Status.RESERVED
    assert extra.allocated_order_id == second_order.pk
    assert first_order.status == Order.Status.READY_FOR_HANDOVER
    assert not JournalEntry.objects.filter(
        entry_type="REVERSAL", reference_type="SUPPLIER_PURCHASE"
    ).exists()
    assert not first_order.refunds.exists()


@pytest.mark.django_db(transaction=True)
@pytest.mark.concurrency
@pytest.mark.skipif(
    connection.vendor != "postgresql",
    reason="True row-lock concurrency requires a real PostgreSQL database.",
)
def test_concurrent_cancellation_and_late_receipt_never_allocate_to_inactive_order(
    offer, student, pay_order, admin_user
):
    order, purchase = _paid_supplied_order(
        offer=offer, buyer=student, pay_order=pay_order, key="cb11-concurrent-cancel"
    )
    order, cancellation = create_cancellation_request(
        order=order, actor=student, reason="Concurrent cancellation and receipt."
    )
    barrier = Barrier(2)

    def _cancel():
        try:
            barrier.wait(timeout=10)
            decision = type(cancellation).objects.get(pk=cancellation.pk)
            decide_cancellation_request(
                cancellation=decision,
                admin=admin_user,
                approve=True,
                note="Concurrent cancellation approval.",
            )
            return "cancelled"
        finally:
            connections.close_all()

    def _receive():
        try:
            barrier.wait(timeout=10)
            mark_purchase_received(purchase=purchase, admin=admin_user)
            return "received"
        finally:
            connections.close_all()

    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(lambda fn: fn(), [_cancel, _receive]))

    assert sorted(results) == ["cancelled", "received"]
    order.refresh_from_db()
    purchase.refresh_from_db()
    assert order.status == Order.Status.REFUNDED
    assert purchase.status == SupplierPurchase.Status.RECEIVED
    assert not InventoryItem.objects.filter(
        allocated_order=order, status=InventoryItem.Status.RESERVED
    ).exists()
    items = list(InventoryItem.objects.filter(purchase=purchase))
    assert len(items) == 1
    assert items[0].status == InventoryItem.Status.AVAILABLE
    assert items[0].allocated_order_id is None


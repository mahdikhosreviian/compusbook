"""Balanced journal posting and reversal. Entries and lines are append-only."""

from __future__ import annotations

from django.db import IntegrityError, transaction
from django.db.models import Sum

from apps.audit.services import record_audit
from common.exceptions import BusinessError

from .models import JournalEntry, LedgerAccount, LedgerLine

ACCOUNT_CODES = {
    "PROVIDER_CLEARING": ("Provider clearing", LedgerAccount.Type.ASSET),
    "BANK_CASH": ("Bank cash", LedgerAccount.Type.ASSET),
    "INVENTORY": ("Inventory", LedgerAccount.Type.ASSET),
    "SELLER_PAYABLE": ("Seller payable", LedgerAccount.Type.LIABILITY),
    "SUPPLIER_PAYABLE": ("Supplier payable", LedgerAccount.Type.LIABILITY),
    "CUSTOMER_REFUND_PAYABLE": ("Customer refund payable", LedgerAccount.Type.LIABILITY),
    "COMMISSION_REVENUE": ("C2C commission revenue", LedgerAccount.Type.REVENUE),
    "SUPPLIED_SALES_REVENUE": ("Supplied sales revenue", LedgerAccount.Type.REVENUE),
    "SUPPLIED_COGS": ("Supplied cost of goods", LedgerAccount.Type.EXPENSE),
    "SUPPLIED_DIRECT_COSTS": ("Supplied direct costs", LedgerAccount.Type.EXPENSE),
    "REFUND_ADJUSTMENT": ("Refund adjustment", LedgerAccount.Type.EXPENSE),
    "RETAINED_EARNINGS": ("Retained earnings", LedgerAccount.Type.EQUITY),
}


def _account(code: str) -> LedgerAccount:
    account = LedgerAccount.objects.filter(code=code, is_active=True).first()
    if account is None:
        raise BusinessError(f"Ledger account {code} is not configured.", code="ledger_account_missing")
    return account


def post_journal_entry(
    *,
    entry_type: str,
    reference_type: str,
    reference_id: str | int,
    lines: list[dict],
    description: str = "",
    metadata: dict | None = None,
    actor=None,
    request=None,
) -> JournalEntry:
    """Create a balanced immutable journal entry.

    Each line: {"account": "CODE", "debit": int, "credit": int, "memo": str}
    Posting the same entry_type/reference twice returns the existing entry.
    """
    reference_id = str(reference_id)
    description = description[:300]
    metadata = metadata or {}

    if not lines or len(lines) < 2:
        raise BusinessError("A journal entry requires at least two lines.", code="unbalanced_journal")
    total_debit = 0
    total_credit = 0
    prepared = []
    for line in lines:
        debit = int(line.get("debit", 0) or 0)
        credit = int(line.get("credit", 0) or 0)
        if debit < 0 or credit < 0 or (debit > 0 and credit > 0) or (debit == 0 and credit == 0):
            raise BusinessError(
                "Each ledger line must have exactly one positive side.",
                code="invalid_ledger_line",
            )
        account = _account(line["account"])
        prepared.append(
            {
                "account": account,
                "debit_rial": debit,
                "credit_rial": credit,
                "memo": (line.get("memo") or "")[:200],
            }
        )
        total_debit += debit
        total_credit += credit
    if total_debit != total_credit:
        raise BusinessError("Journal entry is not balanced.", code="unbalanced_journal")
    if total_debit == 0:
        raise BusinessError("Journal entry has zero value.", code="empty_journal")

    lookup = {
        "entry_type": entry_type,
        "reference_type": reference_type,
        "reference_id": reference_id,
    }

    def _payload(entry: JournalEntry) -> tuple:
        lines_payload = sorted(
            (
                line.account.code,
                line.debit_rial,
                line.credit_rial,
                line.memo,
            )
            for line in entry.lines.select_related("account")
        )
        return (entry.description, entry.metadata, tuple(lines_payload))

    expected_payload = (
        description,
        metadata,
        tuple(
            sorted(
                (
                    line["account"].code,
                    line["debit_rial"],
                    line["credit_rial"],
                    line["memo"],
                )
                for line in prepared
            )
        ),
    )

    def _return_existing(entry: JournalEntry) -> JournalEntry:
        if _payload(entry) != expected_payload:
            raise BusinessError(
                "This journal reference already exists with a different payload.",
                code="journal_reference_conflict",
            )
        return entry

    with transaction.atomic():
        existing = JournalEntry.objects.select_for_update().filter(**lookup).first()
        if existing:
            return _return_existing(existing)
        try:
            with transaction.atomic():
                entry = JournalEntry.objects.create(
                    description=description,
                    metadata=metadata,
                    created_by=actor,
                    **lookup,
                )
                for line in prepared:
                    LedgerLine.objects.create(entry=entry, **line)
        except IntegrityError:
            existing = JournalEntry.objects.get(**lookup)
            return _return_existing(existing)
        record_audit(
            actor=actor,
            action="ledger.entry_posted",
            entity=entry,
            metadata={
                "entry_type": entry_type,
                "reference_type": reference_type,
                "reference_id": reference_id,
                "total_rial": total_debit,
            },
            request=request,
        )
        return entry


def reverse_journal_entry(*, entry: JournalEntry, actor=None, reason: str, request=None) -> JournalEntry:
    if not (reason or "").strip():
        raise BusinessError("A reversal reason is required.", code="reversal_reason_required")
    # Reversal is idempotent per original entry. A retry may carry a different
    # operator note; returning the existing reversal avoids a false conflict.
    existing = JournalEntry.objects.filter(
        entry_type="REVERSAL",
        reference_type="JOURNAL_ENTRY",
        reference_id=str(entry.pk),
    ).first()
    if existing:
        return existing
    lines = [
        {
            "account": line.account.code,
            "debit": line.credit_rial,
            "credit": line.debit_rial,
            "memo": f"Reversal: {reason}"[:200],
        }
        for line in entry.lines.select_related("account")
    ]
    return post_journal_entry(
        entry_type="REVERSAL",
        reference_type="JOURNAL_ENTRY",
        reference_id=str(entry.pk),
        lines=lines,
        description=f"Reversal of {entry.entry_type}: {reason}"[:300],
        metadata={"reversed_entry_id": str(entry.pk), "reason": reason},
        actor=actor,
        request=request,
    )


def post_supplier_purchase_entry(
    *, purchase, cogs_quantity: int | None = None, actor=None, request=None
) -> JournalEntry | None:
    """Recognize a received supplier purchase exactly once.

    ``cogs_quantity`` is the number of copies actually allocated to a live
    order at receipt; only those copies are already sold and belong in COGS.
    Unallocated copies (including late receipts for inactive orders) are stock
    and must stay in ``INVENTORY`` until a valid reservation sells them. When
    omitted, the historical order-linked default is retained for direct callers.
    Direct costs are expensed separately; the supplier payable is the single
    liability credit, so no component is double-counted.
    """

    quantity = int(purchase.quantity)
    unit_cost = int(purchase.unit_cost_rial)
    direct_cost = int(purchase.direct_cost_rial)
    if cogs_quantity is None:
        # Backwards-compatible default for callers that predate explicit
        # allocation intent. Production receipt always passes the real count.
        cogs_quantity = 1 if purchase.order_id and quantity > 0 else 0
    cogs_quantity = int(cogs_quantity)
    if cogs_quantity < 0 or cogs_quantity > quantity:
        raise BusinessError(
            "Allocated COGS copies must be between zero and purchase quantity.",
            code="invalid_cogs_quantity",
        )
    # An order can consume exactly one physical copy. Any extra copies on a
    # legacy/order-linked purchase are stock and belong in INVENTORY, not COGS.
    stock_quantity = quantity - cogs_quantity
    cogs_total = unit_cost * cogs_quantity
    inventory_total = unit_cost * stock_quantity
    direct_total = direct_cost * quantity
    total = cogs_total + inventory_total + direct_total
    if total <= 0:
        return None
    reference_id = str(purchase.pk)
    existing = JournalEntry.objects.filter(
        entry_type="SUPPLIER_PURCHASE",
        reference_type="SUPPLIER_PURCHASE",
        reference_id=reference_id,
    ).first()
    if existing:
        return existing
    lines = []
    if cogs_total:
        lines.append(
            {
                "account": "SUPPLIED_COGS",
                "debit": cogs_total,
                "memo": f"Supplier purchase {purchase.pk}",
            }
        )
    if inventory_total:
        lines.append(
            {
                "account": "INVENTORY",
                "debit": inventory_total,
                "memo": (
                    f"Stock copies for purchase {purchase.pk}"
                    if cogs_total
                    else f"Supplier purchase {purchase.pk}"
                ),
            }
        )
    if direct_total:
        lines.append(
            {
                "account": "SUPPLIED_DIRECT_COSTS",
                "debit": direct_total,
                "memo": f"Direct costs for purchase {purchase.pk}",
            }
        )
    lines.append(
        {
            "account": "SUPPLIER_PAYABLE",
            "credit": total,
            "memo": f"Supplier payable for purchase {purchase.pk}",
        }
    )
    return post_journal_entry(
        entry_type="SUPPLIER_PURCHASE",
        reference_type="SUPPLIER_PURCHASE",
        reference_id=reference_id,
        lines=lines,
        description=f"Received supplier purchase {purchase.pk}",
        metadata={
            "purchase_id": str(purchase.pk),
            "order_id": str(purchase.order_id) if purchase.order_id else None,
            "offer_id": purchase.offer_id,
        },
        actor=actor,
        request=request,
    )


def post_inventory_sale_cogs(*, item, order, actor=None, request=None) -> JournalEntry | None:
    """Move one stock copy from INVENTORY to COGS when it is sold.

    Copies whose unit cost was already expensed to ``SUPPLIED_COGS`` at supplier
    receipt must never post a second cost on sale. A copy received for an
    inactive order has no such recognition; it stays an inventory asset until a
    normal reservation sells it, at which point this entry transfers its value.
    The per-item reference makes the entry idempotent.
    """

    purchase = item.purchase
    if item.cost_recognized_at_receipt:
        return None
    amount = int(purchase.unit_cost_rial) if purchase is not None else int(item.cost_rial)
    if amount <= 0:
        return None
    return post_journal_entry(
        entry_type="INVENTORY_COGS",
        reference_type="INVENTORY_ITEM",
        reference_id=str(item.pk),
        lines=[
            {
                "account": "SUPPLIED_COGS",
                "debit": amount,
                "memo": f"Inventory item {item.pk} sold on order {order.pk}",
            },
            {
                "account": "INVENTORY",
                "credit": amount,
                "memo": f"Inventory item {item.pk} consumed by order {order.pk}",
            },
        ],
        description=f"Cost of goods for inventory item {item.pk}",
        metadata={
            "inventory_item_id": str(item.pk),
            "order_id": str(order.pk),
            "purchase_id": str(purchase.pk) if purchase is not None else None,
        },
        actor=actor,
        request=request,
    )


def reverse_supplier_purchase_entry(*, purchase, actor=None, reason: str, request=None):
    entry = JournalEntry.objects.filter(
        entry_type="SUPPLIER_PURCHASE",
        reference_type="SUPPLIER_PURCHASE",
        reference_id=str(purchase.pk),
    ).first()
    if entry is None:
        return None
    return reverse_journal_entry(
        entry=entry, actor=actor, reason=reason, request=request
    )


def account_balance_rial(account: LedgerAccount) -> int:
    totals = account.lines.aggregate(debit=Sum("debit_rial"), credit=Sum("credit_rial"))
    debit = totals["debit"] or 0
    credit = totals["credit"] or 0
    if account.type in {LedgerAccount.Type.ASSET, LedgerAccount.Type.EXPENSE}:
        return debit - credit
    return credit - debit


def trial_balance() -> list[dict]:
    result = []
    for account in LedgerAccount.objects.all():
        balance = account_balance_rial(account)
        result.append(
            {
                "code": account.code,
                "name": account.name,
                "type": account.type,
                "balance_rial": balance,
            }
        )
    return result

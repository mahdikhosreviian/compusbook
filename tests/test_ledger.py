"""Double-entry ledger invariants: balance, idempotency, reversal, trial balance."""

from __future__ import annotations

import pytest
from django.core.exceptions import ValidationError

from apps.ledger.models import JournalEntry, LedgerAccount, LedgerLine
from apps.ledger.services import (
    account_balance_rial,
    post_journal_entry,
    post_supplier_purchase_entry,
    reverse_journal_entry,
    reverse_supplier_purchase_entry,
    trial_balance,
)
from common.exceptions import BusinessError

pytestmark = pytest.mark.django_db

CLEARING = "PROVIDER_CLEARING"
PAYABLE = "SELLER_PAYABLE"
REVENUE = "COMMISSION_REVENUE"


def _post(reference="ledger-test-1", amount=100_000):
    return post_journal_entry(
        entry_type="TEST_ENTRY",
        reference_type="TEST",
        reference_id=reference,
        lines=[
            {"account": CLEARING, "debit": amount, "memo": "In"},
            {"account": PAYABLE, "credit": amount, "memo": "Owed"},
        ],
    )


def test_post_journal_entry_is_balanced_and_persisted():
    entry = _post()
    assert entry.lines.count() == 2
    assert sum(entry.lines.values_list("debit_rial", flat=True)) == 100_000
    assert sum(entry.lines.values_list("credit_rial", flat=True)) == 100_000
    assert account_balance_rial(LedgerAccount.objects.get(code=CLEARING)) == 100_000
    assert account_balance_rial(LedgerAccount.objects.get(code=PAYABLE)) == 100_000


def test_duplicate_reference_with_identical_payload_is_idempotent():
    first = _post(reference="same-ref")
    second = _post(reference="same-ref")
    assert second.pk == first.pk
    assert JournalEntry.objects.filter(reference_id="same-ref").count() == 1
    assert first.lines.count() == second.lines.count() == 2


def test_duplicate_reference_with_different_payload_is_rejected():
    first = _post(reference="same-ref")
    with pytest.raises(BusinessError) as exc:
        _post(reference="same-ref", amount=999_999)
    assert exc.value.default_code == "journal_reference_conflict"
    assert JournalEntry.objects.filter(reference_id="same-ref").count() == 1
    assert first.lines.count() == 2


def test_append_only_blocks_instance_and_queryset_mutation():
    entry = _post(reference="immutable-entry")
    entry.description = "changed"
    with pytest.raises(ValidationError):
        entry.save()

    line = entry.lines.first()
    line.memo = "changed"
    with pytest.raises(ValidationError):
        line.save()

    with pytest.raises(ValidationError):
        JournalEntry.objects.filter(pk=entry.pk).update(description="changed")
    with pytest.raises(ValidationError):
        LedgerLine.objects.filter(pk=line.pk).update(memo="changed")
    with pytest.raises(ValidationError):
        JournalEntry.objects.filter(pk=entry.pk).delete()
    with pytest.raises(ValidationError):
        LedgerLine.objects.filter(pk=line.pk).delete()
    with pytest.raises(ValidationError):
        JournalEntry.objects.bulk_update([entry], ["description"])
    with pytest.raises(ValidationError):
        entry.delete()

    entry.refresh_from_db()
    line.refresh_from_db()
    assert entry.description != "changed"
    assert line.memo != "changed"


def test_supplier_purchase_entry_is_idempotent_balanced_and_reversible():
    from types import SimpleNamespace

    purchase = SimpleNamespace(
        pk=987654,
        quantity=2,
        unit_cost_rial=100_000,
        direct_cost_rial=10_000,
        order_id=None,
        offer_id=7,
    )
    first = post_supplier_purchase_entry(purchase=purchase)
    second = post_supplier_purchase_entry(purchase=purchase)
    assert first is not None
    assert second.pk == first.pk
    assert JournalEntry.objects.filter(
        entry_type="SUPPLIER_PURCHASE", reference_id=str(purchase.pk)
    ).count() == 1
    assert sum(first.lines.values_list("debit_rial", flat=True)) == 220_000
    assert sum(first.lines.values_list("credit_rial", flat=True)) == 220_000
    assert account_balance_rial(LedgerAccount.objects.get(code="INVENTORY")) == 200_000
    assert (
        account_balance_rial(LedgerAccount.objects.get(code="SUPPLIED_DIRECT_COSTS"))
        == 20_000
    )
    assert account_balance_rial(LedgerAccount.objects.get(code="SUPPLIER_PAYABLE")) == 220_000

    reversal = reverse_supplier_purchase_entry(purchase=purchase, reason="Supplier failed.")
    assert reversal is not None
    assert JournalEntry.objects.filter(
        entry_type="REVERSAL", reference_id=str(first.pk)
    ).count() == 1
    assert account_balance_rial(LedgerAccount.objects.get(code="INVENTORY")) == 0
    assert (
        account_balance_rial(LedgerAccount.objects.get(code="SUPPLIED_DIRECT_COSTS")) == 0
    )
    assert account_balance_rial(LedgerAccount.objects.get(code="SUPPLIER_PAYABLE")) == 0


def test_order_linked_multi_copy_purchase_splits_one_cogs_copy_from_stock():
    from types import SimpleNamespace

    purchase = SimpleNamespace(
        pk=987655,
        quantity=3,
        unit_cost_rial=100_000,
        direct_cost_rial=10_000,
        order_id="00000000-0000-0000-0000-000000000001",
        offer_id=8,
    )
    entry = post_supplier_purchase_entry(purchase=purchase)
    assert entry is not None
    assert account_balance_rial(LedgerAccount.objects.get(code="SUPPLIED_COGS")) == 100_000
    assert account_balance_rial(LedgerAccount.objects.get(code="INVENTORY")) == 200_000
    assert (
        account_balance_rial(LedgerAccount.objects.get(code="SUPPLIED_DIRECT_COSTS"))
        == 30_000
    )
    assert account_balance_rial(LedgerAccount.objects.get(code="SUPPLIER_PAYABLE")) == 330_000


def test_inactive_order_receipt_posts_inventory_not_cogs():
    from types import SimpleNamespace

    purchase = SimpleNamespace(
        pk=987656,
        quantity=1,
        unit_cost_rial=100_000,
        direct_cost_rial=10_000,
        order_id="00000000-0000-0000-0000-000000000002",
        offer_id=9,
    )
    entry = post_supplier_purchase_entry(purchase=purchase, cogs_quantity=0)
    assert entry is not None
    assert not entry.lines.filter(account__code="SUPPLIED_COGS").exists()
    assert account_balance_rial(LedgerAccount.objects.get(code="INVENTORY")) == 100_000
    assert (
        account_balance_rial(LedgerAccount.objects.get(code="SUPPLIED_DIRECT_COSTS"))
        == 10_000
    )
    assert account_balance_rial(LedgerAccount.objects.get(code="SUPPLIER_PAYABLE")) == 110_000


def test_entry_requires_at_least_two_lines():
    with pytest.raises(BusinessError) as exc:
        post_journal_entry(
            entry_type="TEST_ENTRY",
            reference_type="TEST",
            reference_id="one-line",
            lines=[{"account": CLEARING, "debit": 100}],
        )
    assert exc.value.default_code == "unbalanced_journal"


def test_unbalanced_entry_is_rejected():
    with pytest.raises(BusinessError) as exc:
        post_journal_entry(
            entry_type="TEST_ENTRY",
            reference_type="TEST",
            reference_id="unbalanced",
            lines=[
                {"account": CLEARING, "debit": 100},
                {"account": PAYABLE, "credit": 99},
            ],
        )
    assert exc.value.default_code == "unbalanced_journal"
    assert not JournalEntry.objects.filter(reference_id="unbalanced").exists()


@pytest.mark.parametrize(
    "line",
    [
        {"account": CLEARING, "debit": 100, "credit": 100},
        {"account": CLEARING, "debit": 0, "credit": 0},
        {"account": CLEARING, "debit": -5},
    ],
)
def test_invalid_ledger_line_is_rejected(line):
    with pytest.raises(BusinessError) as exc:
        post_journal_entry(
            entry_type="TEST_ENTRY",
            reference_type="TEST",
            reference_id="invalid-line",
            lines=[line, {"account": PAYABLE, "credit": 100}],
        )
    assert exc.value.default_code == "invalid_ledger_line"


def test_unknown_account_is_rejected():
    with pytest.raises(BusinessError) as exc:
        post_journal_entry(
            entry_type="TEST_ENTRY",
            reference_type="TEST",
            reference_id="missing-account",
            lines=[
                {"account": "NOT_A_REAL_ACCOUNT", "debit": 100},
                {"account": PAYABLE, "credit": 100},
            ],
        )
    assert exc.value.default_code == "ledger_account_missing"


def test_asset_and_liability_balance_signs():
    _post(reference="signs", amount=250_000)
    clearing = LedgerAccount.objects.get(code=CLEARING)
    payable = LedgerAccount.objects.get(code=PAYABLE)
    assert account_balance_rial(clearing) == 250_000
    assert account_balance_rial(payable) == 250_000
    # Credit-normal liabilities increase with credits; debit-normal assets with debits.
    assert clearing.type == LedgerAccount.Type.ASSET
    assert payable.type == LedgerAccount.Type.LIABILITY


def test_reverse_journal_entry_restores_zero_balances():
    entry = _post(reference="to-reverse", amount=75_000)
    reversal = reverse_journal_entry(
        entry=entry, reason="Test correction", actor=None
    )
    assert reversal.entry_type == "REVERSAL"
    assert reversal.reference_id == str(entry.pk)
    assert reversal.lines.count() == entry.lines.count()
    assert account_balance_rial(LedgerAccount.objects.get(code=CLEARING)) == 0
    assert account_balance_rial(LedgerAccount.objects.get(code=PAYABLE)) == 0
    # Reversing the same entry again returns the same reversal (idempotent).
    again = reverse_journal_entry(entry=entry, reason="Duplicate request")
    assert again.pk == reversal.pk


def test_reversal_requires_reason():
    entry = _post(reference="needs-reason")
    with pytest.raises(BusinessError) as exc:
        reverse_journal_entry(entry=entry, reason="  ")
    assert exc.value.default_code == "reversal_reason_required"


def test_journal_entry_is_immutable():
    entry = _post(reference="immutable")
    entry.description = "Tampered"
    with pytest.raises(ValidationError):
        entry.save()


def test_ledger_line_is_immutable():
    entry = _post(reference="line-immutable")
    line = entry.lines.first()
    line.memo = "Tampered"
    with pytest.raises(ValidationError):
        line.save()


def test_trial_balance_reflects_accounting_identity(paid_payout):
    rows = trial_balance()
    assert {row["code"] for row in rows} >= {CLEARING, PAYABLE, REVENUE}
    totals = {account_type: 0 for account_type in LedgerAccount.Type.values}
    for row in rows:
        totals[row["type"]] += row["balance_rial"]
    # Normal-balance amounts: assets = liabilities + equity + revenue - expenses.
    assert totals[LedgerAccount.Type.ASSET] == (
        totals[LedgerAccount.Type.LIABILITY]
        + totals[LedgerAccount.Type.EQUITY]
        + totals[LedgerAccount.Type.REVENUE]
        - totals[LedgerAccount.Type.EXPENSE]
    )
    by_code = {row["code"]: row for row in rows}
    assert by_code[PAYABLE]["balance_rial"] == 0
    assert by_code[REVENUE]["balance_rial"] == 50_000
    assert by_code[CLEARING]["balance_rial"] == 50_000


def test_journal_entries_are_retained():
    entry = _post(reference="no-delete")
    # The model guards updates; database-level DELETE revocation is a production
    # deployment control documented in the security runbook.
    assert JournalEntry.objects.filter(pk=entry.pk).exists()
    assert LedgerLine.objects.filter(entry=entry).count() == 2

"""Commission calculation.

Policy:
- C2C rate is 500 basis points (5%).
- SUPPLIED orders have zero commission.
- The base is the item/book price only. Shipping is never included.
- Minimum fee is applied only when explicitly configured. Until the business
  decision is made, ``minimum_fee_rial`` is NULL and no minimum is inferred.
- Integer arithmetic with deterministic floor division; no floats.
"""

from __future__ import annotations

from common.exceptions import BusinessError

from .models import CommissionSnapshot


def calculate_commission_amount(*, base_rial: int, rate_bps: int, minimum_fee_rial: int | None) -> int:
    if base_rial < 0 or rate_bps < 0 or rate_bps > 10000:
        raise BusinessError("Invalid commission inputs.", code="invalid_commission_input")
    if minimum_fee_rial is not None and minimum_fee_rial < 0:
        raise BusinessError("Minimum fee cannot be negative.", code="invalid_minimum_fee")
    amount = (int(base_rial) * int(rate_bps)) // 10000
    if minimum_fee_rial is not None:
        amount = max(amount, int(minimum_fee_rial))
    return int(amount)


def snapshot_commission(
    *,
    order,
    kind: str,
    base_rial: int,
    rate_bps: int,
    minimum_fee_rial: int | None,
) -> CommissionSnapshot:
    if kind == CommissionSnapshot.Kind.SUPPLIED:
        rate_bps = 0
        minimum_fee_rial = None
        amount = 0
        note = "SUPPLIED orders carry zero marketplace commission."
    else:
        amount = calculate_commission_amount(
            base_rial=base_rial, rate_bps=rate_bps, minimum_fee_rial=minimum_fee_rial
        )
        minimum_note = (
            f"{minimum_fee_rial} rial" if minimum_fee_rial is not None else "unset (no minimum)"
        )
        note = (
            f"C2C: {rate_bps} bps, floor integer rounding, base={base_rial} rial, "
            f"minimum={minimum_note}, shipping excluded."
        )
    return CommissionSnapshot.objects.create(
        order=order,
        kind=kind,
        rate_bps=rate_bps,
        base_rial=base_rial,
        minimum_fee_rial=minimum_fee_rial,
        amount_rial=amount,
        policy_note=note[:300],
    )


def seller_payable_rial(*, item_price_rial: int, commission_amount_rial: int) -> int:
    return max(0, int(item_price_rial) - int(commission_amount_rial))

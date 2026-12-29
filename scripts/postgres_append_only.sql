-- Append-only protection for PostgreSQL (run as the schema/table owner).
--
-- The application's runtime role must NOT own these tables and must NOT be a
-- superuser. Ownership bypasses REVOKE; the triggers still reject row changes
-- even for the owner, which is why both controls are installed.
--
-- Usage (from the project root, with a reachable PostgreSQL database):
--   psql -v ON_ERROR_STOP=1 -v app_role=campusbook_app \
--        -d campusbook -f scripts/postgres_append_only.sql
--
-- This script is NOT executed by Django migrations and has NOT been run in the
-- delivery environment (no PostgreSQL server was available). Do not claim
-- PostgreSQL enforcement until it has been executed and verified.

\set ON_ERROR_STOP on

BEGIN;

CREATE OR REPLACE FUNCTION campusbook_reject_immutable_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
    RAISE EXCEPTION
        'append-only table % cannot be modified or truncated (operation %)',
        TG_TABLE_NAME, TG_OP
        USING ERRCODE = '55000';
END;
$$;

DO $$
DECLARE
    target_table text;
BEGIN
    FOREACH target_table IN ARRAY ARRAY[
        'audit_auditlog',
        'orders_orderstatusevent',
        'commissions_commissionsnapshot',
        'payments_paymentevent',
        'disputes_disputeaction',
        'bank_accounts_bankverificationattempt',
        'bank_accounts_payoutverificationevent',
        'settlements_payoutevent',
        'ledger_journalentry',
        'ledger_ledgerline',
        'reconciliation_externaltransaction',
        'reconciliation_discrepancyaction',
        'administration_settingchangelog'
    ]
    LOOP
        EXECUTE format(
            'DROP TRIGGER IF EXISTS campusbook_no_update_delete ON %I',
            target_table
        );
        EXECUTE format(
            'CREATE TRIGGER campusbook_no_update_delete '
            'BEFORE UPDATE OR DELETE ON %I '
            'FOR EACH ROW EXECUTE FUNCTION campusbook_reject_immutable_mutation()',
            target_table
        );

        EXECUTE format(
            'DROP TRIGGER IF EXISTS campusbook_no_truncate ON %I',
            target_table
        );
        EXECUTE format(
            'CREATE TRIGGER campusbook_no_truncate '
            'BEFORE TRUNCATE ON %I '
            'FOR EACH STATEMENT EXECUTE FUNCTION campusbook_reject_immutable_mutation()',
            target_table
        );
    END LOOP;
END;
$$;

-- The runtime role may append and read, never rewrite or remove history.
REVOKE UPDATE, DELETE, TRUNCATE ON TABLE
    audit_auditlog,
    orders_orderstatusevent,
    commissions_commissionsnapshot,
    payments_paymentevent,
    disputes_disputeaction,
    bank_accounts_bankverificationattempt,
    bank_accounts_payoutverificationevent,
    settlements_payoutevent,
    ledger_journalentry,
    ledger_ledgerline,
    reconciliation_externaltransaction,
    reconciliation_discrepancyaction,
    administration_settingchangelog
FROM :"app_role";

GRANT SELECT, INSERT ON TABLE
    audit_auditlog,
    orders_orderstatusevent,
    commissions_commissionsnapshot,
    payments_paymentevent,
    disputes_disputeaction,
    bank_accounts_bankverificationattempt,
    bank_accounts_payoutverificationevent,
    settlements_payoutevent,
    ledger_journalentry,
    ledger_ledgerline,
    reconciliation_externaltransaction,
    reconciliation_discrepancyaction,
    administration_settingchangelog
TO :"app_role";

COMMIT;
